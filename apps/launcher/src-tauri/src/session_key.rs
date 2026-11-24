//! Chave de sessão efêmera: nasce em memória a cada login/refresh e nunca vai para o disco.

use p256::ecdsa::{signature::Signer, Signature, SigningKey};

use crate::signing::b64u;

pub struct SessionKey(SigningKey);

impl SessionKey {
    pub fn generate() -> Self {
        SessionKey(SigningKey::random(&mut rand_core::OsRng))
    }
    pub fn public_b64u(&self) -> String {
        b64u(self.0.verifying_key().to_encoded_point(false).as_bytes())
    }
    pub fn sign_b64u(&self, msg: &str) -> String {
        let sig: Signature = self.0.sign(msg.as_bytes());
        b64u(&sig.to_bytes())
    }
}
