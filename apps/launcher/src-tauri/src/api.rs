//! Cliente da API do Launcher. Só o núcleo Rust fala com a rede; a interface (WebView) não tem acesso.
//! TODO(Fase 8): pinning de certificado quando a API estiver no domínio próprio (api.<domínio>).

use serde::Serialize;
use serde_json::Value;

use crate::device_key::DeviceKey;
use crate::session_key::SessionKey;
use crate::signing::{
    canonical_request, random_nonce, sha256_hex, HEADER_DEVICE_SIGNATURE, HEADER_NONCE, HEADER_SESSION_SIGNATURE, HEADER_TIMESTAMP,
};

#[derive(Debug, Clone, Serialize)]
pub struct ApiError {
    pub status: u16,
    pub code: String,
    /// Texto técnico do erro (ex.: o motivo exato vindo do sidecar), mostrado junto da mensagem.
    #[serde(skip_serializing_if = "Option::is_none")]
    pub detail: Option<String>,
}

impl ApiError {
    pub fn local(code: &str) -> Self {
        ApiError { status: 0, code: code.into(), detail: None }
    }

    pub fn detail(code: &str, detail: String) -> Self {
        ApiError { status: 0, code: code.into(), detail: Some(detail) }
    }
}

pub struct Api {
    http: reqwest::Client,
    base: String,
}

pub enum Signer<'a> {
    Device(&'a dyn DeviceKey),
    Session { access: &'a str, key: &'a SessionKey },
}

/// Endereço da API (compilado no binário). Sem VELLUM_API_URL, o Supabase local (modo de teste).
pub fn base_url() -> &'static str {
    option_env!("VELLUM_API_URL")
        .filter(|s| !s.is_empty())
        .unwrap_or("http://127.0.0.1:54321/functions/v1/launcher-api")
        .trim_end_matches('/')
}

fn now_secs() -> u64 {
    std::time::SystemTime::now().duration_since(std::time::UNIX_EPOCH).map(|d| d.as_secs()).unwrap_or(0)
}

impl Api {
    pub fn new() -> Result<Self, ApiError> {
        let base = base_url().to_string();
        if !crate::guards::is_allowed_base(&base) {
            return Err(ApiError::local("api_insegura"));
        }
        let local = crate::guards::is_local_test(&base);
        let http = reqwest::Client::builder()
            .https_only(!local)
            .timeout(std::time::Duration::from_secs(20))
            .user_agent(concat!("VELLUM-Launcher/", env!("CARGO_PKG_VERSION")))
            .build()
            .map_err(|_| ApiError::local("rede"))?;
        Ok(Api { http, base })
    }

    /// `path` é o caminho lógico assinado (ex.: "/v1/me").
    pub async fn call(&self, method: &str, path: &str, body: Option<&Value>, signer: Signer<'_>) -> Result<Value, ApiError> {
        let body_text = body.map(|b| b.to_string()).unwrap_or_default();
        let ts = now_secs();
        let nonce = random_nonce();
        let msg = canonical_request(method, path, ts, &nonce, &sha256_hex(body_text.as_bytes())).map_err(|_| ApiError::local("requisicao_invalida"))?;

        let url = format!("{}{}", self.base, path);
        let mut req = match method {
            "GET" => self.http.get(&url),
            _ => self.http.post(&url).header("content-type", "application/json").body(body_text),
        }
        .header(HEADER_TIMESTAMP, ts.to_string())
        .header(HEADER_NONCE, &nonce);

        req = match signer {
            Signer::Device(k) => req.header(HEADER_DEVICE_SIGNATURE, k.sign_b64u(&msg).map_err(|_| ApiError::local("chave_dispositivo"))?),
            Signer::Session { access, key } => req.bearer_auth(access).header(HEADER_SESSION_SIGNATURE, key.sign_b64u(&msg)),
        };

        let res = req.send().await.map_err(|_| ApiError::local("rede"))?;
        let status = res.status().as_u16();
        let json: Value = res.json().await.unwrap_or(Value::Null);
        if (200..300).contains(&status) {
            Ok(json)
        } else {
            let code = json.get("error").and_then(|e| e.as_str()).unwrap_or("erro_desconhecido").to_string();
            Err(ApiError { status, code, detail: None })
        }
    }
}
