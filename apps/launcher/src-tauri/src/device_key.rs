//! Chave do dispositivo (P-256), não exportável.
//! Windows: TPM via "Microsoft Platform Crypto Provider"; sem TPM, "Microsoft Software Key Storage Provider"
//! (protegida pelo perfil do Windows). Outros sistemas (só desenvolvimento): chave de software no cofre do sistema.

pub trait DeviceKey: Send + Sync {
    fn public_b64u(&self) -> Result<String, String>;
    fn sign_b64u(&self, msg: &str) -> Result<String, String>;
    fn tpm_backed(&self) -> bool;
}

pub fn load_or_create() -> Result<Box<dyn DeviceKey>, String> {
    imp::load_or_create()
}

/// Apaga a chave (usado quando o dispositivo foi revogado: o próximo login gera outra).
pub fn reset() -> Result<(), String> {
    imp::reset()
}

#[cfg(windows)]
mod imp {
    use super::DeviceKey;
    use crate::signing::b64u;
    use sha2::{Digest, Sha256};
    use windows::core::{HSTRING, PCWSTR};
    use windows::Win32::Security::Cryptography::*;

    const KEY_NAME: &str = "VELLUM-Launcher-DeviceKey";

    pub struct NcryptKey {
        key: NCRYPT_KEY_HANDLE,
        tpm: bool,
    }

    // O handle é só um identificador do provedor; o acesso é serializado pelo Mutex do estado do app.
    unsafe impl Send for NcryptKey {}
    unsafe impl Sync for NcryptKey {}

    impl Drop for NcryptKey {
        fn drop(&mut self) {
            unsafe {
                let _ = NCryptFreeObject(NCRYPT_HANDLE(self.key.0));
            }
        }
    }

    fn open_provider(provider: PCWSTR) -> Result<NCRYPT_PROV_HANDLE, String> {
        let mut prov = NCRYPT_PROV_HANDLE::default();
        unsafe { NCryptOpenStorageProvider(&mut prov, provider, 0) }.map_err(|e| e.to_string())?;
        Ok(prov)
    }

    fn open_or_create(provider: PCWSTR, tpm: bool) -> Result<NcryptKey, String> {
        let prov = open_provider(provider)?;
        let name = HSTRING::from(KEY_NAME);
        let mut key = NCRYPT_KEY_HANDLE::default();
        let opened = unsafe { NCryptOpenKey(prov, &mut key, &name, CERT_KEY_SPEC(0), NCRYPT_SILENT_FLAG) };
        let result = if opened.is_ok() {
            Ok(())
        } else {
            unsafe { NCryptCreatePersistedKey(prov, &mut key, BCRYPT_ECDSA_P256_ALGORITHM, &name, CERT_KEY_SPEC(0), NCRYPT_FLAGS(0)) }
                .and_then(|_| unsafe { NCryptFinalizeKey(key, NCRYPT_SILENT_FLAG) })
                .map_err(|e| e.to_string())
        };
        unsafe {
            let _ = NCryptFreeObject(NCRYPT_HANDLE(prov.0));
        }
        result.map(|_| NcryptKey { key, tpm })
    }

    pub fn load_or_create() -> Result<Box<dyn DeviceKey>, String> {
        match open_or_create(MS_PLATFORM_CRYPTO_PROVIDER, true) {
            Ok(k) => Ok(Box::new(k)),
            Err(_) => Ok(Box::new(open_or_create(MS_KEY_STORAGE_PROVIDER, false)?)),
        }
    }

    pub fn reset() -> Result<(), String> {
        for provider in [MS_PLATFORM_CRYPTO_PROVIDER, MS_KEY_STORAGE_PROVIDER] {
            if let Ok(prov) = open_provider(provider) {
                let mut key = NCRYPT_KEY_HANDLE::default();
                let name = HSTRING::from(KEY_NAME);
                if unsafe { NCryptOpenKey(prov, &mut key, &name, CERT_KEY_SPEC(0), NCRYPT_SILENT_FLAG) }.is_ok() {
                    // NCryptDeleteKey libera o handle.
                    let _ = unsafe { NCryptDeleteKey(key, 0) };
                }
                unsafe {
                    let _ = NCryptFreeObject(NCRYPT_HANDLE(prov.0));
                }
            }
        }
        Ok(())
    }

    impl DeviceKey for NcryptKey {
        fn public_b64u(&self) -> Result<String, String> {
            let mut size = 0u32;
            unsafe { NCryptExportKey(self.key, None, BCRYPT_ECCPUBLIC_BLOB, None, None, &mut size, NCRYPT_FLAGS(0)) }
                .map_err(|e| e.to_string())?;
            let mut buf = vec![0u8; size as usize];
            unsafe { NCryptExportKey(self.key, None, BCRYPT_ECCPUBLIC_BLOB, None, Some(&mut buf), &mut size, NCRYPT_FLAGS(0)) }
                .map_err(|e| e.to_string())?;
            // BCRYPT_ECCKEY_BLOB: dwMagic(4) + cbKey(4) + X(cbKey) + Y(cbKey)
            let cb = u32::from_le_bytes([buf[4], buf[5], buf[6], buf[7]]) as usize;
            if cb != 32 || buf.len() < 8 + 2 * cb {
                return Err("chave pública inesperada".into());
            }
            let mut raw = Vec::with_capacity(65);
            raw.push(0x04);
            raw.extend_from_slice(&buf[8..8 + 2 * cb]);
            Ok(b64u(&raw))
        }

        fn sign_b64u(&self, msg: &str) -> Result<String, String> {
            let digest = Sha256::digest(msg.as_bytes());
            let mut size = 0u32;
            unsafe { NCryptSignHash(self.key, None, &digest, None, &mut size, NCRYPT_SILENT_FLAG) }.map_err(|e| e.to_string())?;
            let mut sig = vec![0u8; size as usize];
            unsafe { NCryptSignHash(self.key, None, &digest, Some(&mut sig), &mut size, NCRYPT_SILENT_FLAG) }
                .map_err(|e| e.to_string())?;
            sig.truncate(size as usize);
            if sig.len() != 64 {
                return Err("assinatura inesperada".into());
            }
            Ok(b64u(&sig))
        }

        fn tpm_backed(&self) -> bool {
            self.tpm
        }
    }
}

#[cfg(not(windows))]
mod imp {
    //! Só para desenvolvimento fora do Windows: chave de software guardada no cofre do sistema.
    use super::DeviceKey;
    use crate::signing::b64u;
    use base64::{engine::general_purpose::URL_SAFE_NO_PAD, Engine};
    use p256::ecdsa::{signature::Signer, Signature, SigningKey};

    struct SoftKey(SigningKey);

    fn entry() -> Result<keyring::Entry, String> {
        keyring::Entry::new("VELLUM Launcher", "device-key-dev").map_err(|e| e.to_string())
    }

    pub fn load_or_create() -> Result<Box<dyn DeviceKey>, String> {
        let e = entry()?;
        if let Ok(s) = e.get_password() {
            if let Ok(bytes) = URL_SAFE_NO_PAD.decode(s) {
                if let Ok(k) = SigningKey::from_slice(&bytes) {
                    return Ok(Box::new(SoftKey(k)));
                }
            }
        }
        let k = SigningKey::random(&mut rand_core::OsRng);
        e.set_password(&b64u(&k.to_bytes())).map_err(|e| e.to_string())?;
        Ok(Box::new(SoftKey(k)))
    }

    pub fn reset() -> Result<(), String> {
        let _ = entry()?.delete_credential();
        Ok(())
    }

    impl DeviceKey for SoftKey {
        fn public_b64u(&self) -> Result<String, String> {
            Ok(b64u(self.0.verifying_key().to_encoded_point(false).as_bytes()))
        }
        fn sign_b64u(&self, msg: &str) -> Result<String, String> {
            let sig: Signature = self.0.sign(msg.as_bytes());
            Ok(b64u(&sig.to_bytes()))
        }
        fn tpm_backed(&self) -> bool {
            false
        }
    }
}
