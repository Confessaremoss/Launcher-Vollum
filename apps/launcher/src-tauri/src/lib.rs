//! Núcleo do VELLUM Launcher. A interface só chama os comandos desta lista; nenhum segredo vai para o WebView.

mod api;
mod rage;
mod explorer;
mod catalog;
mod cw;
mod export_mark;
mod packs;
mod shield;
mod device_key;
mod guards;
mod loopback;
mod session_key;
mod signing;

use std::sync::atomic::{AtomicU64, Ordering};
use std::time::Duration;

use base64::Engine as _;
use api::{Api, ApiError, Signer};
use serde_json::{json, Value};
use session_key::SessionKey;
use tokio::sync::Mutex;

const KEYRING_SERVICE: &str = "VELLUM Launcher";
const KEYRING_REFRESH: &str = "refresh-token";

/// Pedido de conexão aguardando a aprovação no navegador.
struct PendingConnect {
    device_code: String,
    session_key: SessionKey,
    verification_uri: String,
    /// Confirmação que chega pelo loopback depois da aprovação (sem ela a API não entrega a sessão).
    approval: loopback::Slot,
    _server: ServerGuard,
}

/// Derruba o servidorzinho local quando o pedido some (aprovado, cancelado ou trocado por outro).
struct ServerGuard(tauri::async_runtime::JoinHandle<()>);

impl Drop for ServerGuard {
    fn drop(&mut self) {
        self.0.abort();
    }
}

#[derive(Default)]
struct State {
    access: Option<String>,
    session_key: Option<SessionKey>,
    pending_connect: Option<PendingConnect>,
    /// "Lembrar sessão" desmarcado: o refresh token fica só na memória e some ao fechar o Launcher.
    ephemeral: bool,
    refresh_mem: Option<String>,
}

/// Confere o pacote antes de gravar/cobrar. Só olha entradas sem compressão (é o que o launcher gera).
fn integrity_problem(bytes: &[u8]) -> Option<String> {
    if !export_mark::is_zip(bytes) {
        return None;
    }
    let Some(entries) = export_mark::read_zip(bytes) else {
        return Some("zip corrompido".into());
    };
    if entries.is_empty() {
        return Some("zip sem arquivos".into());
    }
    for e in &entries {
        let n = &e.name;
        if n.starts_with('/') || n.contains('\\') || n.contains(':') || n.split('/').any(|p| p == ".." || p == ".") {
            return Some(format!("{n}: caminho inválido"));
        }
        if e.method != 0 || n.ends_with('/') {
            continue;
        }
        let lower = n.to_ascii_lowercase();
        let game = [".ydr", ".ydd", ".yft", ".ytd", ".ymt"].iter().any(|x| lower.ends_with(x));
        if game && e.data.is_empty() {
            return Some(format!("{n}: arquivo vazio"));
        }
        if game && !e.data.starts_with(b"RSC7") {
            return Some(format!("{n}: corrompido (não é RSC7)"));
        }
    }
    None
}

/// Ações de exportação conhecidas pela API (o custo em tokens é decidido no servidor).
const EXPORT_ACTIONS: &[&str] = &["cloth", "texture", "handling", "tattoo", "vehicle", "vehicle_pro", "weapon", "weapon_pack", "plush_pack", "project", "raw"];


/// Endereço do site (compilado no binário). Só páginas desta lista podem ser abertas pelo Launcher.
/// Sem VELLUM_SITE_URL no build, aponta para o site local e a interface mostra "MODO DE TESTE".
fn site_url() -> &'static str {
    option_env!("VELLUM_SITE_URL").filter(|s| !s.is_empty()).unwrap_or("http://localhost:3000").trim_end_matches('/')
}
const SITE_PAGES: &[&str] = &["/painel", "/painel/seguranca", "/painel/dispositivos", "/painel/licencas", "/precos", "/cadastro", "/download"];

/// Abre no navegador padrão só endereços do próprio site (mesmo esquema, host e porta), nunca uma URL qualquer.
fn open_on_site(url: &str) -> Result<(), ApiError> {
    if !guards::same_site(site_url(), url) {
        return Err(ApiError::local("url_nao_permitida"));
    }
    open::that_detached(url).map_err(|_| ApiError::local("navegador"))
}

struct App {
    api: Api,
    state: Mutex<State>,
    /// Uma renovação por vez; `generation` muda a cada sessão nova (evita mandar o mesmo refresh duas vezes).
    refresh_lock: Mutex<()>,
    /// Exportações em série (sem débito paralelo por clique duplo).
    export_lock: Mutex<()>,
    generation: AtomicU64,
}

type CmdResult<T> = Result<T, ApiError>;

fn refresh_entry() -> Result<keyring::Entry, ApiError> {
    keyring::Entry::new(KEYRING_SERVICE, KEYRING_REFRESH).map_err(|_| ApiError::local("cofre"))
}

/// Refresh token fica no Gerenciador de Credenciais do Windows (protegido pelo DPAPI do usuário).
fn store_refresh(token: &str) -> Result<(), ApiError> {
    refresh_entry()?.set_password(token).map_err(|_| ApiError::local("cofre"))
}

fn clear_refresh() {
    if let Ok(e) = refresh_entry() {
        let _ = e.delete_credential();
    }
}

fn device_name() -> String {
    std::env::var("COMPUTERNAME").ok().filter(|n| !n.is_empty()).map(|n| n.chars().take(40).collect()).unwrap_or_else(|| "Windows".into())
}

fn device() -> CmdResult<Box<dyn device_key::DeviceKey>> {
    device_key::load_or_create().map_err(|_| ApiError::local("chave_dispositivo"))
}

impl App {
    async fn apply_tokens(&self, res: &Value, key: SessionKey) -> CmdResult<()> {
        let access = res.get("accessToken").and_then(Value::as_str).ok_or_else(|| ApiError::local("resposta_invalida"))?;
        let refresh = res.get("refreshToken").and_then(Value::as_str).ok_or_else(|| ApiError::local("resposta_invalida"))?;
        let mut st = self.state.lock().await;
        if st.ephemeral {
            clear_refresh();
            st.refresh_mem = Some(refresh.to_string());
        } else {
            store_refresh(refresh)?;
            st.refresh_mem = None;
        }
        st.access = Some(access.to_string());
        st.session_key = Some(key);
        self.generation.fetch_add(1, Ordering::SeqCst);
        Ok(())
    }

    async fn clear(&self) {
        clear_refresh();
        *self.state.lock().await = State::default();
    }

    /// Renova a sessão. Se outra renovação terminou enquanto esperávamos (`seen` ficou para trás), não repete.
    async fn refresh(&self, seen: Option<u64>) -> CmdResult<()> {
        let _guard = self.refresh_lock.lock().await;
        if let Some(g) = seen {
            if self.generation.load(Ordering::SeqCst) != g && self.state.lock().await.access.is_some() {
                return Ok(());
            }
        }
        let mem = self.state.lock().await.refresh_mem.clone();
        let refresh = match mem {
            Some(r) => r,
            None => refresh_entry()?.get_password().map_err(|_| ApiError::local("sem_sessao"))?,
        };
        let dev = device()?;
        let key = SessionKey::generate();
        let body = json!({
            "refreshToken": refresh,
            "devicePublicKey": dev.public_b64u().map_err(|_| ApiError::local("chave_dispositivo"))?,
            "sessionPublicKey": key.public_b64u(),
        });
        match self.api.call("POST", "/v1/session/refresh", Some(&body), Signer::Device(dev.as_ref())).await {
            Ok(res) => self.apply_tokens(&res, key).await,
            Err(e) => {
                if e.status == 401 || e.status == 403 {
                    self.clear().await;
                }
                Err(e)
            }
        }
    }

    /// Chamada autenticada; renova a sessão uma vez se o token de acesso venceu.
    async fn session_call(&self, method: &str, path: &str, body: Option<Value>) -> CmdResult<Value> {
        for attempt in 0..2 {
            let seen = self.generation.load(Ordering::SeqCst);
            let result = {
                let st = self.state.lock().await;
                match (&st.access, &st.session_key) {
                    (Some(access), Some(key)) => self.api.call(method, path, body.as_ref(), Signer::Session { access, key }).await,
                    _ => Err(ApiError { status: 401, code: "sessao_expirada".into(), detail: None }),
                }
            };
            match result {
                Err(e) if attempt == 0 && e.status == 401 && e.code == "sessao_expirada" => self.refresh(Some(seen)).await?,
                Err(e) if e.status == 401 && e.code == "sessao_invalida" => {
                    self.clear().await;
                    return Err(e);
                }
                other => return other,
            }
        }
        Err(ApiError::local("sessao_invalida"))
    }

    /// Pede a conexão à API (assinado pela chave do dispositivo), abre o servidorzinho local que vai receber
    /// a confirmação e abre o navegador na página de aprovação.
    async fn connect_start_once(&self) -> CmdResult<Value> {
        let dev = device()?;
        let (listener, port) = loopback::bind().await.map_err(|_| ApiError::local("loopback"))?;
        let body = json!({
            "deviceName": device_name(),
            "tpm": dev.tpm_backed(),
            "devicePublicKey": dev.public_b64u().map_err(|_| ApiError::local("chave_dispositivo"))?,
            "loopbackPort": port,
        });
        let res = self.api.call("POST", "/v1/connect/start", Some(&body), Signer::Device(dev.as_ref())).await?;
        let field = |k: &str| res.get(k).and_then(Value::as_str).map(str::to_string).ok_or_else(|| ApiError::local("resposta_invalida"));
        let device_code = field("deviceCode")?;
        let user_code = field("userCode")?;
        let verification_uri = field("verificationUri")?;
        let expires_in = res.get("expiresIn").and_then(Value::as_u64).unwrap_or(600);

        let approval: loopback::Slot = Default::default();
        let server = tauri::async_runtime::spawn(loopback::serve(listener, approval.clone(), Duration::from_secs(expires_in + 180)));
        // Trocar o pendente derruba o servidor do pedido anterior (Drop).
        self.state.lock().await.pending_connect = Some(PendingConnect {
            device_code,
            session_key: SessionKey::generate(),
            verification_uri: verification_uri.clone(),
            approval,
            _server: ServerGuard(server),
        });
        let opened = open_on_site(&verification_uri).is_ok();
        Ok(json!({
            "userCode": user_code,
            "expiresIn": expires_in,
            "interval": res.get("interval"),
            "opened": opened,
            "verificationUri": verification_uri,
        }))
    }
}

#[tauri::command]
async fn session_restore(app: tauri::State<'_, App>) -> CmdResult<bool> {
    if app.state.lock().await.access.is_some() {
        return Ok(true);
    }
    let seen = app.generation.load(Ordering::SeqCst);
    Ok(app.refresh(Some(seen)).await.is_ok() || app.state.lock().await.access.is_some())
}

/// Para a interface mostrar "MODO DE TESTE" quando o build aponta para servidores locais.
#[tauri::command]
fn build_info() -> Value {
    json!({ "siteUrl": site_url(), "testMode": guards::is_local_test(site_url()) || guards::is_local_test(api::base_url()) })
}

#[tauri::command]
async fn connect_start(app: tauri::State<'_, App>) -> CmdResult<Value> {
    app.connect_start_once().await
}

/// Consulta uma vez se o pedido foi aprovado. A interface chama de tempos em tempos ("interval" da API).
/// Respostas: "pending", "denied", "expired", "ok" e "device_reset" (este PC foi revogado: chave nova, recomeçar).
#[tauri::command]
async fn connect_poll(app: tauri::State<'_, App>) -> CmdResult<String> {
    let dev = device()?;
    let body = {
        let st = app.state.lock().await;
        let p = st.pending_connect.as_ref().ok_or_else(|| ApiError::local("sem_conexao_pendente"))?;
        let mut body = json!({
            "deviceCode": p.device_code,
            "devicePublicKey": dev.public_b64u().map_err(|_| ApiError::local("chave_dispositivo"))?,
            "sessionPublicKey": p.session_key.public_b64u(),
        });
        if let Some(token) = p.approval.lock().ok().and_then(|t| t.clone()) {
            body["approvalToken"] = Value::String(token);
        }
        body
    };
    match app.api.call("POST", "/v1/connect/poll", Some(&body), Signer::Device(dev.as_ref())).await {
        Ok(res) => {
            let status = res.get("status").and_then(Value::as_str).unwrap_or("").to_string();
            if status == "ok" {
                let p = app.state.lock().await.pending_connect.take().ok_or_else(|| ApiError::local("sem_conexao_pendente"))?;
                app.apply_tokens(&res, p.session_key).await?;
                return Ok("ok".into());
            }
            if status == "denied" || status == "expired" {
                app.state.lock().await.pending_connect = None;
            }
            Ok(status)
        }
        Err(e) if e.code == "dispositivo_revogado" => {
            // Este PC foi revogado: gera uma chave nova (vira um dispositivo novo) e a pessoa conecta de novo.
            app.state.lock().await.pending_connect = None;
            device_key::reset().map_err(|_| ApiError::local("chave_dispositivo"))?;
            Ok("device_reset".into())
        }
        Err(e) => Err(e),
    }
}

/// Entrar com E-mail + Key (sem senha). Assinado pela chave do dispositivo: a API prende a key a este PC
/// e devolve a sessão. A key não fica guardada no PC; só o refresh token (no cofre do Windows).
#[tauri::command]
async fn key_login(app: tauri::State<'_, App>, email: String, key: String, mode: Option<String>, remember: Option<bool>) -> CmdResult<()> {
    let email = email.trim().to_lowercase();
    let key = key.trim().to_string();
    if email.len() < 3 || email.len() > 254 || !email.contains('@') || key.len() < 10 || key.len() > 40 {
        return Err(ApiError { status: 400, code: "email_ou_key_invalidos".into(), detail: None });
    }
    // Registrar (1º acesso) ou Entrar: quem decide se a key pode é o banco; aqui só passa o modo.
    let mode = match mode.as_deref() {
        None => None,
        Some(m @ ("register" | "login")) => Some(m.to_string()),
        Some(_) => return Err(ApiError { status: 400, code: "modo_invalido".into(), detail: None }),
    };
    let dev = device()?;
    let session = SessionKey::generate();
    let mut body = json!({
        "email": email,
        "key": key,
        "deviceName": device_name(),
        "tpm": dev.tpm_backed(),
        "devicePublicKey": dev.public_b64u().map_err(|_| ApiError::local("chave_dispositivo"))?,
        "sessionPublicKey": session.public_b64u(),
    });
    if let Some(m) = mode {
        body["mode"] = Value::String(m);
    }
    let res = app.api.call("POST", "/v1/key/login", Some(&body), Signer::Device(dev.as_ref())).await?;
    {
        let mut st = app.state.lock().await;
        st.pending_connect = None;
        st.ephemeral = !remember.unwrap_or(true);
    }
    app.apply_tokens(&res, session).await
}

#[tauri::command]
async fn connect_reopen(app: tauri::State<'_, App>) -> CmdResult<()> {
    let uri = app.state.lock().await.pending_connect.as_ref().map(|p| p.verification_uri.clone()).ok_or_else(|| ApiError::local("sem_conexao_pendente"))?;
    open_on_site(&uri)
}

#[tauri::command]
async fn connect_cancel(app: tauri::State<'_, App>) -> CmdResult<()> {
    app.state.lock().await.pending_connect = None;
    Ok(())
}

/// Abre uma página do site (conta, segurança, planos). Só caminhos da lista SITE_PAGES.
#[tauri::command]
fn open_site(page: String) -> CmdResult<()> {
    if !SITE_PAGES.contains(&page.as_str()) {
        return Err(ApiError::local("url_nao_permitida"));
    }
    open_on_site(&format!("{}{}", site_url(), page))
}

#[tauri::command]
async fn me(app: tauri::State<'_, App>) -> CmdResult<Value> {
    app.session_call("GET", "/v1/me", None).await
}

#[tauri::command]
async fn devices(app: tauri::State<'_, App>) -> CmdResult<Value> {
    app.session_call("GET", "/v1/devices", None).await
}

#[tauri::command]
async fn rename_device(app: tauri::State<'_, App>, device_id: String, name: String) -> CmdResult<()> {
    app.session_call("POST", "/v1/devices/rename", Some(json!({ "deviceId": device_id, "name": name }))).await.map(|_| ())
}

#[tauri::command]
async fn revoke_device(app: tauri::State<'_, App>, device_id: String) -> CmdResult<()> {
    app.session_call("POST", "/v1/devices/revoke", Some(json!({ "deviceId": device_id }))).await.map(|_| ())
}

#[tauri::command]
async fn licenses(app: tauri::State<'_, App>) -> CmdResult<Value> {
    app.session_call("GET", "/v1/licenses", None).await
}

#[tauri::command]
async fn activate_license(app: tauri::State<'_, App>, license_id: String) -> CmdResult<()> {
    app.session_call("POST", "/v1/licenses/activate", Some(json!({ "licenseId": license_id }))).await.map(|_| ())
}

#[tauri::command]
async fn redeem_key(app: tauri::State<'_, App>, key: String) -> CmdResult<()> {
    let key: String = key.chars().filter(|c| c.is_ascii_alphanumeric() || *c == '-').take(40).collect();
    app.session_call("POST", "/v1/licenses/redeem", Some(json!({ "key": key }))).await.map(|_| ())
}

/// Abre a pasta de trabalho (Downloads\VELLUM), criando se preciso.
#[tauri::command]
fn open_workspace() -> CmdResult<String> {
    let home = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")).map(std::path::PathBuf::from).ok_or_else(|| ApiError::local("export_pasta"))?;
    let dir = home.join("Downloads").join("VELLUM");
    std::fs::create_dir_all(&dir).map_err(|_| ApiError::local("export_pasta"))?;
    let _ = open::that_detached(&dir);
    Ok(dir.display().to_string())
}

/// Salva a exportação em Downloads\VELLUM e abre a pasta. O corpo vem cru (bytes), sem JSON.
/// Antes de gravar, a API debita os tokens da ação (x-action) e diz se o plano exige marca d'água;
/// no FREE a marca é aplicada aqui (a interface não consegue pular).
#[tauri::command]
async fn save_export(app: tauri::AppHandle, state: tauri::State<'_, App>, request: tauri::ipc::Request<'_>) -> CmdResult<String> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(ApiError::local("export_invalido"));
    };
    if bytes.is_empty() || bytes.len() > 500 * 1024 * 1024 {
        return Err(ApiError::local("export_invalido"));
    }
    let header = |k: &str| request.headers().get(k).and_then(|v| v.to_str().ok()).unwrap_or_default().to_string();
    let action = header("x-action");
    if !EXPORT_ACTIONS.contains(&action.as_str()) {
        return Err(ApiError::local("export_invalido"));
    }
    let raw = header("x-file-name");
    let mut name: String = raw.chars().filter(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-' | '.')).take(80).collect();
    name = name.trim_start_matches('.').to_string();
    let lower = name.to_ascii_lowercase();
    if name.len() < 5 || ![".zip", ".ytd", ".png"].iter().any(|e| lower.ends_with(e)) {
        name = "vellum_export.zip".into();
    }
    // Integridade (fail-closed, mesmo se a interface for burlada): caminho seguro, arquivo do jogo não vazio e RSC7.
    if action != "raw" && action != "project" {
        if let Some(problem) = integrity_problem(bytes) {
            return Err(ApiError { status: 0, code: "export_invalido".into(), detail: Some(problem) });
        }
    }
    // Uma exportação por vez: cliques rápidos não disparam débitos paralelos.
    let _one = state.export_lock.lock().await;
    let mut action = action;
    // Fail-closed: pacote com o script de blindagem finita é recurso PRO, diga o cliente o que disser.
    if action == "vehicle" && export_mark::is_zip(bytes) && export_mark::read_zip(bytes).is_some_and(|e| e.iter().any(|x| x.name.contains("vellum_armor"))) {
        action = "vehicle_pro".into();
    }
    // Fail-closed: resource com armas ou .ytyp de pelúcia é PRO mesmo se vier como ação do FREE.
    action = packs::effective_action(bytes, &action);
    // 1) Confere plano e saldo ANTES de gerar qualquer coisa (o custo vem do servidor).
    let pre = state.session_call("GET", "/v1/tokens", None).await?;
    // Pago = sem marca d'água (PRO/STUDIO/ENTERPRISE). FREE com tokens ∞ não conta saldo, mas segue FREE.
    let paid = !pre.get("watermark").and_then(Value::as_bool).unwrap_or(true);
    let unlimited = paid || pre.get("unlimited").and_then(Value::as_bool).unwrap_or(false);
    let shield = header("x-shield") == "1" && action != "raw" && action != "project";
    if !paid {
        // Pack de armas / pelúcias: PRO aqui no núcleo, mesmo se a API ainda não souber o custo.
        if packs::PRO_ONLY.contains(&action.as_str()) {
            return Err(ApiError { status: 403, code: "recurso_pro".into(), detail: None });
        }
        if shield {
            return Err(ApiError { status: 403, code: "recurso_pro".into(), detail: None });
        }
        let cost = pre.get("costs").and_then(|c| c.get(&action));
        if cost.and_then(Value::as_str) == Some("pro") {
            return Err(ApiError { status: 403, code: "recurso_pro".into(), detail: None });
        }
        let need = cost.and_then(Value::as_i64).unwrap_or(0);
        let have = pre.get("balance").and_then(Value::as_i64).unwrap_or(0);
        if !unlimited && need > have {
            return Err(ApiError { status: 402, code: "sem_tokens".into(), detail: Some(format!("{have}/{need}")) });
        }
    }
    // 2) Gera o arquivo final (FREE: marca d'água; pago + Shield: pacote endurecido).
    let mut data = bytes.clone();
    if !paid && action != "raw" {
        let cache = catalog_cache(&app)?;
        let n = name.clone();
        data = blocking(move || {
            let ytd = |b: &[u8]| cw::ytd_mark(&cache, b).ok();
            Ok(export_mark::mark_export(&n, &data, &ytd))
        })
        .await?;
    }
    if paid && shield && export_mark::is_zip(&data) {
        if let Some((protected, _)) = shield::shield_zip(&data) {
            data = protected;
        }
    }
    let home = std::env::var_os("USERPROFILE")
        .or_else(|| std::env::var_os("HOME"))
        .map(std::path::PathBuf::from)
        .ok_or_else(|| ApiError::local("export_pasta"))?;
    let dir = home.join("Downloads").join("VELLUM");
    std::fs::create_dir_all(&dir).map_err(|_| ApiError::local("export_pasta"))?;
    let path = dir.join(&name);
    let part = dir.join(format!(".{name}.part"));
    std::fs::write(&part, &data).map_err(|_| ApiError::local("export_pasta"))?;
    // 3) Só depois do arquivo pronto o servidor debita (atômico, com Idempotency-Key). Falhou: descarta.
    let mut spent = state.session_call("POST", "/v1/tokens/spend", Some(json!({ "action": action, "idempotencyKey": signing::uuid_v4() }))).await;
    // A API publicada pode ainda não conhecer weapon_pack/plush_pack e responder 400 ("dados inválidos").
    // As duas são PRO como "weapon": pergunta de novo com "weapon", e o servidor continua decidindo o plano
    // (FREE recebe recurso_pro). Nada é liberado aqui no cliente.
    if matches!(&spent, Err(e) if e.code == "requisicao_invalida") && packs::PRO_ONLY.contains(&action.as_str()) {
        spent = state.session_call("POST", "/v1/tokens/spend", Some(json!({ "action": "weapon", "idempotencyKey": signing::uuid_v4() }))).await;
    }
    let grant = match spent {
        Ok(g) => g,
        Err(e) => {
            let _ = std::fs::remove_file(&part);
            return Err(e);
        }
    };
    // O plano mudou no meio (ex.: licença venceu): o arquivo gerado não vale.
    if grant.get("watermark").and_then(Value::as_bool).unwrap_or(true) == paid {
        let _ = std::fs::remove_file(&part);
        return Err(ApiError::local("plano_mudou"));
    }
    // PRO Shield em arquivo solto (.ytd/.png do Texture Studio): hash ao lado, já que não há ZIP.
    if paid && shield && !export_mark::is_zip(&data) {
        let sum = format!("{}  {}\n", signing::sha256_hex(&data), name);
        std::fs::write(dir.join(format!("{name}.sha256")), sum).map_err(|_| ApiError::local("export_pasta"))?;
    }
    std::fs::rename(&part, &path).map_err(|_| ApiError::local("export_pasta"))?;
    let _ = open::that(&dir);
    Ok(path.display().to_string())
}

/// Extrato de tokens (ação, custo, saldo depois, data).
#[tauri::command]
async fn token_history(app: tauri::State<'_, App>) -> CmdResult<Value> {
    app.session_call("GET", "/v1/tokens/history", None).await
}

/// Recurso só de plano pago: confere na API (fail-closed: sem sessão ou erro = recusa).
async fn require_paid(app: &App) -> CmdResult<()> {
    let t = app.session_call("GET", "/v1/tokens", None).await?;
    if t.get("watermark").and_then(Value::as_bool) == Some(false) {
        Ok(())
    } else {
        Err(ApiError { status: 403, code: "recurso_pro".into(), detail: None })
    }
}

/// Plano e saldo de tokens (FREE: saldo do ciclo; pagos: ilimitado).
#[tauri::command]
async fn tokens(app: tauri::State<'_, App>) -> CmdResult<Value> {
    app.session_call("GET", "/v1/tokens", None).await
}

#[tauri::command]
fn ydr_to_glb(request: tauri::ipc::Request<'_>) -> CmdResult<Vec<u8>> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(ApiError::local("rage_invalido"));
    };
    // Formato simples: primeiro 4 bytes = tamanho do ydr, depois ydr, depois ytd (opcional)
    if bytes.len() < 4 {
        return Err(ApiError::local("rage_invalido"));
    }
    let ydr_len = u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]) as usize;
    if ydr_len == 0 || 4 + ydr_len > bytes.len() {
        return Err(ApiError::local("rage_tamanho"));
    }
    let ydr = &bytes[4..4 + ydr_len];
    let ytd = if 4 + ydr_len < bytes.len() { Some(&bytes[4 + ydr_len..]) } else { None };
    rage::ydr_to_glb(ydr, ytd).map_err(Into::into)
}

async fn blocking<T: Send + 'static>(f: impl FnOnce() -> CmdResult<T> + Send + 'static) -> CmdResult<T> {
    tauri::async_runtime::spawn_blocking(f).await.map_err(|_| ApiError::local("explorer_falhou"))?
}

fn keys_cache(app: &tauri::AppHandle) -> CmdResult<std::path::PathBuf> {
    use tauri::Manager as _;
    Ok(app.path().app_local_data_dir().map_err(|_| ApiError::local("explorer_pasta"))?.join("gta5keys.bin"))
}

fn catalog_dir(app: &tauri::AppHandle) -> CmdResult<std::path::PathBuf> {
    use tauri::Manager as _;
    Ok(app.path().app_local_data_dir().map_err(|_| ApiError::local("explorer_pasta"))?.join("catalogo"))
}

#[tauri::command]
async fn explorer_list_dir(path: String) -> CmdResult<Vec<explorer::DirEntry>> {
    blocking(move || explorer::list_dir(&path)).await
}

#[tauri::command]
async fn explorer_read_file(app: tauri::AppHandle, path: String) -> CmdResult<tauri::ipc::Response> {
    // cw://: peça do catálogo, extraída do .rpf pelo sidecar só agora (e guardada no cache).
    let cache = catalog_cache(&app)?;
    blocking(move || {
        let bytes = if path.starts_with("cw://") { catalog::read(&cache, &path) } else { explorer::read_file(&path) };
        bytes.map(tauri::ipc::Response::new)
    })
    .await
}

#[tauri::command]
async fn explorer_load_keys(gta_dir: String) -> CmdResult<bool> {
    // Chaves tiradas do executável do próprio usuário pelo sidecar (CodeWalker), na memória dele.
    blocking(move || cw::request(serde_json::json!({ "cmd": "init", "gta": gta_dir }), &|_| {}).map(|_| true)).await
}

/// CWeaponInfo da arma base (weapons.meta do GTA do usuário). Só lê; nada do jogo sai do PC.
#[tauri::command]
async fn cw_weapon_info(gta_dir: String, name: String) -> CmdResult<Value> {
    if !explorer::is_gta_dir(&gta_dir) {
        return Err(ApiError::detail("rage_invalido", "pasta do GTA V inválida".into()));
    }
    let ok = name.len() <= 47 && name.starts_with("WEAPON_") && name[7..].bytes().all(|b| b.is_ascii_uppercase() || b.is_ascii_digit() || b == b'_');
    if !ok {
        return Err(ApiError::detail("rage_invalido", "arma base inválida".into()));
    }
    blocking(move || cw::request(serde_json::json!({ "cmd": "weaponinfo", "gta": gta_dir, "name": name }), &|_| {})).await
}

#[tauri::command]
async fn pick_folder(title: String) -> CmdResult<Option<String>> {
    blocking(move || Ok(explorer::pick_folder(&title))).await
}

#[tauri::command]
fn gta_check(path: String) -> bool {
    explorer::is_gta_dir(&path)
}

#[tauri::command]
fn explorer_has_keys() -> bool {
    // O sidecar carrega as chaves sozinho quando precisa (scan/extração).
    false
}

#[tauri::command]
async fn explorer_rpf_open(path: String) -> CmdResult<Vec<explorer::RpfItem>> {
    blocking(move || explorer::rpf_open(&path)).await
}

#[tauri::command]
async fn explorer_rpf_read(path: String, inner: String) -> CmdResult<tauri::ipc::Response> {
    blocking(move || explorer::rpf_read(&path, &inner).map(tauri::ipc::Response::new)).await
}

fn catalog_cache(app: &tauri::AppHandle) -> CmdResult<std::path::PathBuf> {
    use tauri::Manager as _;
    Ok(app.path().app_cache_dir().map_err(|_| ApiError::local("explorer_pasta"))?.join("catalogo"))
}

#[tauri::command]
async fn catalog_scan(app: tauri::AppHandle, gta_dir: String) -> CmdResult<catalog::ScanReport> {
    use tauri::Emitter as _;
    let cache = catalog_cache(&app)?;
    blocking(move || {
        let emit = |p: catalog::ScanProgress| {
            let _ = app.emit("scan-progress", p);
        };
        catalog::scan(&gta_dir, &cache, &emit)
    })
    .await
}

#[tauri::command]
async fn catalog_query(app: tauri::AppHandle, gender: String, slot: Option<String>, q: String, offset: usize, limit: usize) -> CmdResult<catalog::CatalogPage> {
    let cache = catalog_cache(&app)?;
    blocking(move || catalog::query(&cache, &gender, slot.as_deref(), &q, offset, limit)).await
}

#[tauri::command]
async fn cw_model(app: tauri::AppHandle, request: tauri::ipc::Request<'_>) -> CmdResult<tauri::ipc::Response> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(ApiError::local("rage_invalido"));
    };
    let ext = request.headers().get("x-ext").and_then(|v| v.to_str().ok()).unwrap_or("ydd");
    let ext = match ext { "ydr" => "ydr", "yft" => "yft", _ => "ydd" }.to_string();
    let bytes = bytes.clone();
    let cache = catalog_cache(&app)?;
    blocking(move || cw::model(&cache, &bytes, &ext).map(tauri::ipc::Response::new)).await
}

#[tauri::command]
async fn cw_vehicle_info(app: tauri::AppHandle, request: tauri::ipc::Request<'_>) -> CmdResult<serde_json::Value> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(ApiError::local("rage_invalido"));
    };
    let bytes = bytes.clone();
    let cache = catalog_cache(&app)?;
    blocking(move || cw::vehicle_info(&cache, &bytes)).await
}

#[tauri::command]
async fn cw_vehicle_edit(app: tauri::AppHandle, state: tauri::State<'_, App>, request: tauri::ipc::Request<'_>) -> CmdResult<tauri::ipc::Response> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(ApiError::local("rage_invalido"));
    };
    let args: serde_json::Value = request
        .headers()
        .get("x-args")
        .and_then(|v| v.to_str().ok())
        .and_then(|s| serde_json::from_str(s).ok())
        .ok_or_else(|| ApiError::local("rage_invalido"))?;
    let remove = args.get("remove").cloned().unwrap_or(serde_json::json!([]));
    let glass = args.get("glass").cloned().unwrap_or(serde_json::json!([]));
    // Blindagem avançada (material 123 = 32–128 tiros / Full) e edição do _hi.yft: só plano pago.
    let advanced = glass.as_array().is_some_and(|g| g.iter().any(|x| x.get("material").and_then(Value::as_i64) == Some(123)));
    if advanced || request.headers().get("x-ref").and_then(|v| v.to_str().ok()) == Some("1") {
        require_paid(&state).await?;
    }
    // Com x-ref = 1 o corpo é [u32 LE tamanho do .yft principal][.yft principal][_hi.yft].
    let (reference, target) = if request.headers().get("x-ref").and_then(|v| v.to_str().ok()) == Some("1") {
        if bytes.len() < 4 {
            return Err(ApiError::local("rage_invalido"));
        }
        let n = u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]) as usize;
        if 4 + n > bytes.len() {
            return Err(ApiError::local("rage_invalido"));
        }
        (Some(bytes[4..4 + n].to_vec()), bytes[4 + n..].to_vec())
    } else {
        (None, bytes.clone())
    };
    let cache = catalog_cache(&app)?;
    blocking(move || cw::vehicle_edit(&cache, &target, reference.as_deref(), remove, glass).map(tauri::ipc::Response::new)).await
}

/// Corpo: [u32 LE tamanho do .ytd][.ytd][RGBA]; cabeçalho x-name = nome da textura.
#[tauri::command]
async fn cw_ytd_replace(app: tauri::AppHandle, request: tauri::ipc::Request<'_>) -> CmdResult<tauri::ipc::Response> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(ApiError::local("rage_invalido"));
    };
    let name = request.headers().get("x-name").and_then(|v| v.to_str().ok()).unwrap_or("").to_string();
    if bytes.len() < 4 || name.is_empty() {
        return Err(ApiError::local("rage_invalido"));
    }
    let n = u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]) as usize;
    if 4 + n > bytes.len() {
        return Err(ApiError::local("rage_invalido"));
    }
    let ytd = bytes[4..4 + n].to_vec();
    let rgba = bytes[4 + n..].to_vec();
    let cache = catalog_cache(&app)?;
    blocking(move || cw::ytd_replace(&cache, &ytd, &name, &rgba).map(tauri::ipc::Response::new)).await
}

#[tauri::command]
async fn cw_textures(app: tauri::AppHandle, request: tauri::ipc::Request<'_>) -> CmdResult<serde_json::Value> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(ApiError::local("rage_invalido"));
    };
    let bytes = bytes.clone();
    let cache = catalog_cache(&app)?;
    blocking(move || cw::textures(&cache, &bytes)).await
}

/// .ytyp de pelúcia (PRO). Corpo = .ydr; x-name = nome do archetype; x-clip = "1" se a pelúcia tem .ycd.
#[tauri::command]
async fn cw_ytyp(app: tauri::AppHandle, state: tauri::State<'_, App>, request: tauri::ipc::Request<'_>) -> CmdResult<tauri::ipc::Response> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(ApiError::local("rage_invalido"));
    };
    let header = |k: &str| request.headers().get(k).and_then(|v| v.to_str().ok()).unwrap_or_default().to_string();
    let name = header("x-name").to_ascii_lowercase();
    let clip = header("x-clip") == "1";
    let tex = match header("x-tex").to_ascii_lowercase() { t if t.is_empty() => name.clone(), t => t };
    let valid = name.len() >= 2 && name.len() <= 63 && name.starts_with(|c: char| c.is_ascii_lowercase()) && name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_');
    if !valid {
        return Err(ApiError::detail("rage_invalido", format!("nome do modelo \"{name}\": minúsculas, números e _, começando por letra")));
    }
    if bytes.len() < 16 || !bytes.starts_with(b"RSC7") || bytes.len() > 200 * 1024 * 1024 {
        return Err(ApiError::detail("rage_invalido", format!("{name}.ydr não é RSC7")));
    }
    if !(tex.len() >= 2 && tex.len() <= 63 && tex.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_')) {
        return Err(ApiError::detail("rage_invalido", format!("dicionário de textura \"{tex}\"")));
    }
    // Fail-closed: o plano vem do servidor, não da interface.
    require_paid(&state).await?;
    let bytes = bytes.clone();
    let cache = catalog_cache(&app)?;
    blocking(move || {
        let dir = cache.join("ytyp");
        std::fs::create_dir_all(&dir).map_err(|_| ApiError::local("explorer_pasta"))?;
        let key = cw::digest(&bytes);
        let src = dir.join(format!("{key}.ydr"));
        std::fs::write(&src, &bytes).map_err(|_| ApiError::local("explorer_pasta"))?;
        let out = dir.join(format!("{key}_{name}_{tex}_{}.ytyp", u8::from(clip)));
        cw::request(serde_json::json!({ "cmd": "ytyp", "file": src, "name": name, "tex": tex, "clip": clip, "out": out }), &|_| {})?;
        std::fs::read(&out).map(tauri::ipc::Response::new).map_err(|_| ApiError::local("explorer_arquivo"))
    })
    .await
}

/// .obj → .ydr de pelúcia (PRO). Corpo = [u32 LE tamanho do JSON][JSON][texto do .obj]; x-name = nome do modelo.
/// JSON = { textures: { material: textura }, skip: [malhas fora], yUp: bool, scale: número } (no corpo: nomes podem ter acento).
#[tauri::command]
async fn cw_obj_ydr(app: tauri::AppHandle, state: tauri::State<'_, App>, request: tauri::ipc::Request<'_>) -> CmdResult<tauri::ipc::Response> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(ApiError::local("rage_invalido"));
    };
    let name = request.headers().get("x-name").and_then(|v| v.to_str().ok()).unwrap_or_default().to_ascii_lowercase();
    let valid = name.len() >= 2 && name.len() <= 63 && name.starts_with(|c: char| c.is_ascii_lowercase()) && name.chars().all(|c| c.is_ascii_lowercase() || c.is_ascii_digit() || c == '_');
    if !valid {
        return Err(ApiError::detail("rage_invalido", format!("nome do modelo \"{name}\": minúsculas, números e _, começando por letra")));
    }
    if bytes.len() < 4 || bytes.len() > 100 * 1024 * 1024 {
        return Err(ApiError::detail("rage_invalido", format!("{name}.obj vazio ou maior que 100 MB")));
    }
    let n = u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]) as usize;
    if 4 + n > bytes.len() {
        return Err(ApiError::local("rage_invalido"));
    }
    let args: serde_json::Value = serde_json::from_slice(&bytes[4..4 + n]).map_err(|_| ApiError::local("rage_invalido"))?;
    let obj = bytes[4 + n..].to_vec();
    require_paid(&state).await?;
    let bytes = obj;
    let cache = catalog_cache(&app)?;
    blocking(move || {
        let dir = cache.join("objydr");
        std::fs::create_dir_all(&dir).map_err(|_| ApiError::local("explorer_pasta"))?;
        let key = cw::digest(&[bytes.as_slice(), args.to_string().as_bytes()].concat());
        let src = dir.join(format!("{key}.obj"));
        std::fs::write(&src, &bytes).map_err(|_| ApiError::local("explorer_pasta"))?;
        let out = dir.join(format!("{key}_{name}.ydr"));
        cw::request(
            serde_json::json!({ "cmd": "objydr", "obj": src, "out": out, "name": name, "textures": args.get("textures"), "skip": args.get("skip"), "yUp": args.get("yUp").and_then(Value::as_bool).unwrap_or(true), "scale": args.get("scale").and_then(Value::as_f64).unwrap_or(1.0), "pivot": args.get("pivot"), "rot": args.get("rot") }),
            &|_| {},
        )?;
        std::fs::read(&out).map(tauri::ipc::Response::new).map_err(|_| ApiError::local("explorer_arquivo"))
    })
    .await
}

/// Partes animadas da arma. Corpo = [u32 LE tamanho do JSON][JSON][.ydr]; JSON = { parts: [{ name, center, size, verts }], keep }.
/// keep = só essas malhas (o .ydr da peça); senão a arma sem elas. O sidecar acha cada malha pelo nome ou pela caixa.
#[tauri::command]
async fn cw_ydr_parts(app: tauri::AppHandle, request: tauri::ipc::Request<'_>) -> CmdResult<tauri::ipc::Response> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(ApiError::local("rage_invalido"));
    };
    if bytes.len() < 20 || bytes.len() > 200 * 1024 * 1024 {
        return Err(ApiError::detail("rage_invalido", "peças animadas: .ydr da arma vazio ou maior que 200 MB".into()));
    }
    let n = u32::from_le_bytes([bytes[0], bytes[1], bytes[2], bytes[3]]) as usize;
    if n == 0 || n > 64 * 1024 || 4 + n > bytes.len() {
        return Err(ApiError::detail("rage_invalido", "peças animadas: dados da peça corrompidos".into()));
    }
    let args: Value = serde_json::from_slice(&bytes[4..4 + n]).map_err(|_| ApiError::detail("rage_invalido", "peças animadas: dados da peça corrompidos".into()))?;
    let parts = args.get("parts").and_then(Value::as_array).cloned().unwrap_or_default();
    if parts.is_empty() || parts.len() > 64 {
        return Err(ApiError::detail("rage_invalido", "peças animadas: nenhuma peça (ou mais de 64)".into()));
    }
    // Valida no backend (fail-closed): nome curto sem controle, números finitos.
    for p in &parts {
        let name = p.get("name").and_then(Value::as_str).unwrap_or_default();
        if name.is_empty() || name.chars().count() > 96 || name.chars().any(char::is_control) {
            return Err(ApiError::detail("rage_invalido", format!("peça \"{}\": nome inválido", name.chars().take(40).collect::<String>())));
        }
        let vec_ok = |k: &str| p.get(k).and_then(Value::as_array).is_some_and(|a| a.len() == 3 && a.iter().all(|x| x.as_f64().is_some_and(|f| f.is_finite() && f.abs() < 1000.0)));
        if !vec_ok("center") || !vec_ok("size") {
            return Err(ApiError::detail("rage_invalido", format!("peça \"{name}\": caixa inválida (abra a arma no editor e exporte de novo)")));
        }
    }
    let keep = args.get("keep").and_then(Value::as_bool).unwrap_or(false);
    let ydr = bytes[4 + n..].to_vec();
    let cache = catalog_cache(&app)?;
    blocking(move || {
        let dir = cache.join("ydrparts");
        std::fs::create_dir_all(&dir).map_err(|_| ApiError::local("explorer_pasta"))?;
        let key = cw::digest(&[ydr.as_slice(), serde_json::to_string(&parts).unwrap_or_default().as_bytes(), &[keep as u8][..]].concat());
        let src = dir.join(format!("{key}.ydr"));
        std::fs::write(&src, &ydr).map_err(|_| ApiError::local("explorer_pasta"))?;
        let out = dir.join(format!("{key}_out.ydr"));
        cw::request(serde_json::json!({ "cmd": "ydrparts", "file": src, "out": out, "parts": parts, "keep": keep }), &|_| {})?;
        std::fs::read(&out).map(tauri::ipc::Response::new).map_err(|_| ApiError::local("explorer_arquivo"))
    })
    .await
}

/// Ossos do .ydr da arma (pré-voo do export: gun_root e os ossos dos anexos).
#[tauri::command]
async fn cw_ydr_bones(app: tauri::AppHandle, request: tauri::ipc::Request<'_>) -> CmdResult<Value> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(ApiError::local("rage_invalido"));
    };
    if bytes.len() < 16 || !bytes.starts_with(b"RSC7") {
        return Err(ApiError::detail("rage_invalido", ".ydr não é RSC7".into()));
    }
    let bytes = bytes.clone();
    let cache = catalog_cache(&app)?;
    blocking(move || {
        let src = cw::stash(&cache, &bytes, "ydr")?;
        cw::request(serde_json::json!({ "cmd": "ydrbones", "file": src }), &|_| {})
    })
    .await
}

#[tauri::command]
async fn cw_ymt(app: tauri::AppHandle, dlc: String, components: serde_json::Value) -> CmdResult<tauri::ipc::Response> {
    let cache = catalog_cache(&app)?;
    blocking(move || {
        let out = cache.join("ymt").join(format!("{}.ymt", cw::digest(format!("{dlc}{components}").as_bytes())));
        cw::request(serde_json::json!({ "cmd": "ymt", "dlc": dlc, "components": components, "out": out }), &|_| {})?;
        std::fs::read(&out).map(tauri::ipc::Response::new).map_err(|_| ApiError::local("explorer_arquivo"))
    })
    .await
}

/// Miniaturas do catálogo em disco (PNG), por chave do arquivo.
fn thumb_file(app: &tauri::AppHandle, key: &str) -> CmdResult<std::path::PathBuf> {
    let clean: String = key.chars().filter(|c| c.is_ascii_alphanumeric()).take(64).collect();
    if clean.is_empty() {
        return Err(ApiError::local("explorer_arquivo"));
    }
    Ok(catalog_cache(app)?.join("thumbs").join(format!("{clean}.png")))
}

#[tauri::command]
fn thumb_get(app: tauri::AppHandle, key: String) -> CmdResult<tauri::ipc::Response> {
    let p = thumb_file(&app, &key)?;
    std::fs::read(p).map(tauri::ipc::Response::new).map_err(|_| ApiError::local("explorer_arquivo"))
}

#[tauri::command]
fn thumb_put(app: tauri::AppHandle, request: tauri::ipc::Request<'_>) -> CmdResult<()> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(ApiError::local("rage_invalido"));
    };
    if bytes.len() > 2 * 1024 * 1024 {
        return Err(ApiError::local("explorer_grande"));
    }
    let key = request.headers().get("x-key").and_then(|v| v.to_str().ok()).unwrap_or_default().to_string();
    let p = thumb_file(&app, &key)?;
    if let Some(dir) = p.parent() {
        let _ = std::fs::create_dir_all(dir);
    }
    std::fs::write(p, bytes).map_err(|_| ApiError::local("explorer_pasta"))
}

#[tauri::command]
async fn catalog_add_dump(app: tauri::AppHandle, path: String) -> CmdResult<u32> {
    let cache = catalog_cache(&app)?;
    blocking(move || catalog::add_dump(&cache, &path)).await
}

#[tauri::command]
fn explorer_catalog_dir(app: tauri::AppHandle) -> CmdResult<String> {
    Ok(catalog_dir(&app)?.display().to_string())
}

/// Live-sync PSD (Ctrl+S): recurso PRO.
#[tauri::command]
async fn edit_texture_open(state: tauri::State<'_, App>, request: tauri::ipc::Request<'_>) -> CmdResult<String> {
    require_paid(&state).await?;
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(ApiError::local("export_invalido"));
    };
    let name = request.headers().get("x-file-name").and_then(|v| v.to_str().ok()).unwrap_or("textura");
    explorer::open_for_edit(name, bytes)
}

#[tauri::command]
fn file_modified(path: String) -> CmdResult<u64> {
    explorer::modified_ms(&path)
}

#[tauri::command]
fn ytd_info(request: tauri::ipc::Request<'_>) -> CmdResult<Vec<explorer::TextureInfo>> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(ApiError::local("rage_invalido"));
    };
    explorer::ytd_info(bytes)
}

#[tauri::command]
fn ytd_texture(request: tauri::ipc::Request<'_>) -> CmdResult<tauri::ipc::Response> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(ApiError::local("rage_invalido"));
    };
    let header = |k: &str| request.headers().get(k).and_then(|v| v.to_str().ok()).unwrap_or_default().to_string();
    let index: usize = header("x-index").parse().unwrap_or(0);
    let dds = header("x-format") == "dds";
    explorer::ytd_texture(bytes, index, dds).map(tauri::ipc::Response::new)
}

#[tauri::command]
fn build_ytd(request: tauri::ipc::Request<'_>) -> CmdResult<Value> {
    let tauri::ipc::InvokeBody::Raw(bytes) = request.body() else {
        return Err(ApiError::local("rage_invalido"));
    };
    let v: Value = serde_json::from_slice(&bytes).map_err(|_| ApiError::local("rage_invalido"))?;
    let arr = v.get("textures").and_then(Value::as_array).ok_or_else(|| ApiError::local("rage_invalido"))?;
    if arr.is_empty() || arr.len() > 32 {
        return Err(ApiError::local("rage_tamanho"));
    }
    let mut inputs: Vec<(String, Vec<u8>)> = Vec::new();
    for item in arr {
        let name = item.get("name").and_then(Value::as_str).unwrap_or("texture");
        let b64 = item.get("png_base64").and_then(Value::as_str).ok_or_else(|| ApiError::local("rage_invalido"))?;
        let png = base64::engine::general_purpose::STANDARD.decode(b64).map_err(|_| ApiError::local("rage_invalido"))?;
        inputs.push((name.to_string(), png));
    }
    let refs: Vec<(&str, &[u8])> = inputs.iter().map(|(n, d)| (n.as_str(), d.as_slice())).collect();
    let ytd = rage::build_ytd_from_pngs(&refs).map_err(Into::<ApiError>::into)?;
    Ok(json!({ "ytd_base64": base64::engine::general_purpose::STANDARD.encode(&ytd) }))
}

#[tauri::command]
async fn logout(app: tauri::State<'_, App>) -> CmdResult<()> {
    let _ = app.session_call("POST", "/v1/session/logout", Some(json!({}))).await;
    app.clear().await;
    Ok(())
}

pub fn run() {
    if !guards::is_allowed_base(site_url()) {
        panic!("VELLUM_SITE_URL precisa ser https (ou http em 127.0.0.1/localhost para teste)");
    }
    let api = match Api::new() {
        Ok(a) => a,
        Err(e) => panic!("configuração da API inválida: {}", e.code),
    };
    tauri::Builder::default()
        .manage(App { api, state: Mutex::new(State::default()), refresh_lock: Mutex::new(()), export_lock: Mutex::new(()), generation: AtomicU64::new(0) })
        .invoke_handler(tauri::generate_handler![
            session_restore,
            build_info,
            connect_start,
            connect_poll,
            key_login,
            connect_reopen,
            connect_cancel,
            open_site,
            me,
            devices,
            rename_device,
            revoke_device,
            licenses,
            activate_license,
            redeem_key,
            save_export,
            tokens,
            token_history,
            ydr_to_glb,
            build_ytd,
            explorer_list_dir,
            explorer_read_file,
            explorer_load_keys,
            explorer_has_keys,
            pick_folder,
            gta_check,
            explorer_rpf_open,
            explorer_rpf_read,
            catalog_scan,
            catalog_query,
            catalog_add_dump,
            cw_model,
            cw_vehicle_info,
            cw_vehicle_edit,
            cw_ytd_replace,
            cw_textures,
            cw_ymt,
            cw_ytyp,
            cw_obj_ydr,
            cw_ydr_bones,
            cw_weapon_info,
            cw_ydr_parts,
            thumb_get,
            open_workspace,
            thumb_put,
            explorer_catalog_dir,
            ytd_info,
            ytd_texture,
            edit_texture_open,
            file_modified,
            logout
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o VELLUM Launcher");
}
