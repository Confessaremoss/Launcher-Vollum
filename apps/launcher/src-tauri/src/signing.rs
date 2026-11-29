//! Assinatura de requisições: mesmo formato de `packages/contracts/src/signing.ts`.
//! P-256/ECDSA-SHA256, assinatura r||s (64 bytes), chave pública SEC1 não comprimida (65 bytes), base64url sem padding.

use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
use sha2::{Digest, Sha256};

pub const HEADER_TIMESTAMP: &str = "x-vellum-timestamp";
pub const HEADER_NONCE: &str = "x-vellum-nonce";
pub const HEADER_DEVICE_SIGNATURE: &str = "x-vellum-device-signature";
pub const HEADER_SESSION_SIGNATURE: &str = "x-vellum-session-signature";

pub fn sha256_hex(data: &[u8]) -> String {
    Sha256::digest(data).iter().map(|b| format!("{b:02x}")).collect()
}

pub fn canonical_request(method: &str, path: &str, timestamp: u64, nonce: &str, body_sha256: &str) -> Result<String, &'static str> {
    if [method, path, nonce, body_sha256].iter().any(|p| p.contains('\n') || p.contains('\r')) {
        return Err("campo com quebra de linha");
    }
    Ok(format!("VELLUM-V1\n{}\n{}\n{}\n{}\n{}", method.to_uppercase(), path, timestamp, nonce, body_sha256))
}

pub fn b64u(bytes: &[u8]) -> String {
    URL_SAFE_NO_PAD.encode(bytes)
}

/// UUID v4 aleatório (Idempotency-Key das exportações).
pub fn uuid_v4() -> String {
    let mut b = [0u8; 16];
    rand_core::RngCore::fill_bytes(&mut rand_core::OsRng, &mut b);
    b[6] = (b[6] & 0x0f) | 0x40;
    b[8] = (b[8] & 0x3f) | 0x80;
    let h: String = b.iter().map(|x| format!("{x:02x}")).collect();
    format!("{}-{}-{}-{}-{}", &h[0..8], &h[8..12], &h[12..16], &h[16..20], &h[20..32])
}

pub fn random_nonce() -> String {
    let mut b = [0u8; 18];
    rand_core::RngCore::fill_bytes(&mut rand_core::OsRng, &mut b);
    b64u(&b)
}

#[cfg(test)]
mod tests {
    use super::*;
    use p256::ecdsa::{signature::Verifier, Signature, VerifyingKey};

    // Mesmo vetor de packages/contracts/test/signing.test.ts.
    const PUB: &str = "BDafwa1pVJ1b0zR34mYc5Ny_FeQP0cjJo70x4OVBgEMb5yLhuYJyAzg9kImBkJgevORFWhRnkTTu1si-fy2ShK0";
    const SIG: &str = "XEht94FLLqX7XI303P8J9oZPn7AJVYlE9N-aDsoqHhKLWVBsR_gt1We7y7dKC0Mf_HbTarrnBPGrtMggUU24aA";

    #[test]
    fn canonical_matches_typescript() {
        let body = sha256_hex(b"");
        assert_eq!(body, "e3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
        let msg = canonical_request("post", "/v1/auth/login", 1764000000, "bm9uY2UtMDAwMQ", &body).unwrap();
        assert_eq!(msg, "VELLUM-V1\nPOST\n/v1/auth/login\n1764000000\nbm9uY2UtMDAwMQ\ne3b0c44298fc1c149afbf4c8996fb92427ae41e4649b934ca495991b7852b855");
        let key = VerifyingKey::from_sec1_bytes(&URL_SAFE_NO_PAD.decode(PUB).unwrap()).unwrap();
        let sig = Signature::from_slice(&URL_SAFE_NO_PAD.decode(SIG).unwrap()).unwrap();
        assert!(key.verify(msg.as_bytes(), &sig).is_ok());
    }

    #[test]
    fn rejects_newlines() {
        assert!(canonical_request("GET", "/v1/me\nX", 1, "n", "h").is_err());
    }
}
