//! Núcleo do VELLUM Launcher. A interface só chama os comandos desta lista; nenhum segredo vai para o WebView.

mod api;
mod device_key;
mod session_key;
mod signing;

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
}

#[derive(Default)]
struct State {
    access: Option<String>,
    session_key: Option<SessionKey>,
    pending_connect: Option<PendingConnect>,
}

/// Endereço do site (compilado no binário). Só páginas desta lista podem ser abertas pelo Launcher.
fn site_url() -> &'static str {
    option_env!("VELLUM_SITE_URL").filter(|s| !s.is_empty()).unwrap_or("http://localhost:3000").trim_end_matches('/')
}
const SITE_PAGES: &[&str] = &["/painel", "/painel/seguranca", "/painel/dispositivos", "/precos", "/cadastro", "/download"];

/// Abre no navegador padrão só endereços do próprio site (nunca uma URL qualquer vinda de fora).
fn open_on_site(url: &str) -> Result<(), ApiError> {
    let site = site_url();
    let ok = url == site || url.starts_with(&format!("{site}/"));
    if !ok {
        return Err(ApiError::local("url_nao_permitida"));
    }
    open::that_detached(url).map_err(|_| ApiError::local("navegador"))
}

struct App {
    api: Api,
    state: Mutex<State>,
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
        store_refresh(refresh)?;
        let mut st = self.state.lock().await;
        st.access = Some(access.to_string());
        st.session_key = Some(key);
        Ok(())
    }

    async fn clear(&self) {
        clear_refresh();
        *self.state.lock().await = State::default();
    }

    async fn refresh(&self) -> CmdResult<()> {
        let refresh = refresh_entry()?.get_password().map_err(|_| ApiError::local("sem_sessao"))?;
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
            let result = {
                let st = self.state.lock().await;
                match (&st.access, &st.session_key) {
                    (Some(access), Some(key)) => self.api.call(method, path, body.as_ref(), Signer::Session { access, key }).await,
                    _ => Err(ApiError { status: 401, code: "sessao_expirada".into() }),
                }
            };
            match result {
                Err(e) if attempt == 0 && e.status == 401 && e.code == "sessao_expirada" => self.refresh().await?,
                Err(e) if e.status == 401 && e.code == "sessao_invalida" => {
                    self.clear().await;
                    return Err(e);
                }
                other => return other,
            }
        }
        Err(ApiError::local("sessao_invalida"))
    }

    /// Pede a conexão à API (assinado pela chave do dispositivo) e abre o navegador na página de aprovação.
    async fn connect_start_once(&self) -> CmdResult<Value> {
        let dev = device()?;
        let body = json!({
            "deviceName": device_name(),
            "tpm": dev.tpm_backed(),
            "devicePublicKey": dev.public_b64u().map_err(|_| ApiError::local("chave_dispositivo"))?,
        });
        let res = self.api.call("POST", "/v1/connect/start", Some(&body), Signer::Device(dev.as_ref())).await?;
        let field = |k: &str| res.get(k).and_then(Value::as_str).map(str::to_string).ok_or_else(|| ApiError::local("resposta_invalida"));
        let device_code = field("deviceCode")?;
        let user_code = field("userCode")?;
        let verification_uri = field("verificationUri")?;
        self.state.lock().await.pending_connect =
            Some(PendingConnect { device_code, session_key: SessionKey::generate(), verification_uri: verification_uri.clone() });
        // Se o navegador não abrir, a interface mostra o código e o botão "Abrir de novo".
        let _ = open_on_site(&verification_uri);
        Ok(json!({
            "userCode": user_code,
            "expiresIn": res.get("expiresIn"),
            "interval": res.get("interval"),
        }))
    }
}

#[tauri::command]
async fn session_restore(app: tauri::State<'_, App>) -> CmdResult<bool> {
    Ok(app.refresh().await.is_ok())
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
        json!({
            "deviceCode": p.device_code,
            "devicePublicKey": dev.public_b64u().map_err(|_| ApiError::local("chave_dispositivo"))?,
            "sessionPublicKey": p.session_key.public_b64u(),
        })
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
async fn logout(app: tauri::State<'_, App>) -> CmdResult<()> {
    let _ = app.session_call("POST", "/v1/session/logout", Some(json!({}))).await;
    app.clear().await;
    Ok(())
}

pub fn run() {
    let api = match Api::new() {
        Ok(a) => a,
        Err(e) => panic!("configuração da API inválida: {}", e.code),
    };
    tauri::Builder::default()
        .manage(App { api, state: Mutex::new(State::default()) })
        .invoke_handler(tauri::generate_handler![
            session_restore,
            connect_start,
            connect_poll,
            connect_reopen,
            connect_cancel,
            open_site,
            me,
            devices,
            rename_device,
            revoke_device,
            logout
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o VELLUM Launcher");
}
