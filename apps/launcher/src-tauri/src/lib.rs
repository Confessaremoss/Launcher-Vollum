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

#[derive(Default)]
struct State {
    access: Option<String>,
    session_key: Option<SessionKey>,
    pending_login: Option<(String, SessionKey)>,
    pending_enroll: Option<String>,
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

    async fn login_once(&self, email: &str, password: &str) -> CmdResult<String> {
        let dev = device()?;
        let key = SessionKey::generate();
        let body = json!({
            "email": email,
            "password": password,
            "deviceName": device_name(),
            "tpm": dev.tpm_backed(),
            "devicePublicKey": dev.public_b64u().map_err(|_| ApiError::local("chave_dispositivo"))?,
            "sessionPublicKey": key.public_b64u(),
        });
        let res = self.api.call("POST", "/v1/auth/login", Some(&body), Signer::Device(dev.as_ref())).await?;
        if res.get("status").and_then(Value::as_str) == Some("mfa_required") {
            let pending = res.get("pendingId").and_then(Value::as_str).ok_or_else(|| ApiError::local("resposta_invalida"))?;
            self.state.lock().await.pending_login = Some((pending.to_string(), key));
            return Ok("mfa_required".into());
        }
        self.apply_tokens(&res, key).await?;
        Ok("ok".into())
    }
}

#[tauri::command]
async fn session_restore(app: tauri::State<'_, App>) -> CmdResult<bool> {
    Ok(app.refresh().await.is_ok())
}

#[tauri::command]
async fn login(app: tauri::State<'_, App>, email: String, password: String) -> CmdResult<String> {
    match app.login_once(&email, &password).await {
        // Este PC foi revogado: gera uma chave nova (vira um dispositivo novo) e tenta de novo.
        Err(e) if e.code == "dispositivo_revogado" => {
            device_key::reset().map_err(|_| ApiError::local("chave_dispositivo"))?;
            app.login_once(&email, &password).await
        }
        other => other,
    }
}

#[tauri::command]
async fn verify_mfa(app: tauri::State<'_, App>, code: String) -> CmdResult<()> {
    let (pending, key) = app.state.lock().await.pending_login.take().ok_or_else(|| ApiError::local("sem_login_pendente"))?;
    let dev = device()?;
    let body = json!({
        "pendingId": pending,
        "code": code,
        "devicePublicKey": dev.public_b64u().map_err(|_| ApiError::local("chave_dispositivo"))?,
        "sessionPublicKey": key.public_b64u(),
    });
    match app.api.call("POST", "/v1/auth/mfa", Some(&body), Signer::Device(dev.as_ref())).await {
        Ok(res) => app.apply_tokens(&res, key).await,
        Err(e) => {
            // Código errado: mantém o pendente para nova tentativa (o servidor limita a 5).
            if e.code == "codigo_invalido" {
                app.state.lock().await.pending_login = Some((pending, key));
            }
            Err(e)
        }
    }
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
async fn mfa_enroll_start(app: tauri::State<'_, App>, password: String) -> CmdResult<Value> {
    let res = app.session_call("POST", "/v1/mfa/enroll/start", Some(json!({ "password": password }))).await?;
    let pending = res.get("pendingId").and_then(Value::as_str).ok_or_else(|| ApiError::local("resposta_invalida"))?;
    app.state.lock().await.pending_enroll = Some(pending.to_string());
    Ok(json!({ "qr": res.get("qr"), "secret": res.get("secret") }))
}

#[tauri::command]
async fn mfa_enroll_confirm(app: tauri::State<'_, App>, code: String) -> CmdResult<()> {
    let pending = app.state.lock().await.pending_enroll.clone().ok_or_else(|| ApiError::local("sem_mfa_pendente"))?;
    app.session_call("POST", "/v1/mfa/enroll/confirm", Some(json!({ "pendingId": pending, "code": code }))).await?;
    app.state.lock().await.pending_enroll = None;
    Ok(())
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
            login,
            verify_mfa,
            me,
            devices,
            rename_device,
            revoke_device,
            mfa_enroll_start,
            mfa_enroll_confirm,
            logout
        ])
        .run(tauri::generate_context!())
        .expect("erro ao iniciar o VELLUM Launcher");
}
