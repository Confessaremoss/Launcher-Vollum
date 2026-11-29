//! Ponte com o sidecar vellum-cw (CodeWalker.Core). Um processo só, vivo enquanto o app roda;
//! conversa por JSON em linhas. Os arquivos grandes (glb, png, ydd) vão por disco, no cache do app.

use std::io::{BufRead, BufReader, Write};
use std::path::{Path, PathBuf};
use std::process::{Child, ChildStdin, ChildStdout, Command, Stdio};
use std::sync::{Mutex, OnceLock};

use serde_json::{json, Value};
use sha2::{Digest, Sha256};

use crate::explorer::err;
use crate::ApiError;

struct Proc {
    child: Child,
    stdin: ChildStdin,
    stdout: BufReader<ChildStdout>,
}

fn slot() -> &'static Mutex<Option<Proc>> {
    static S: OnceLock<Mutex<Option<Proc>>> = OnceLock::new();
    S.get_or_init(|| Mutex::new(None))
}

fn exe() -> Option<PathBuf> {
    // Instalado: <app>\cw\vellum-cw.exe (recurso do instalador, publicação em pasta).
    // Dev: src-tauri\binaries\cw\vellum-cw.exe.
    let dir = std::env::current_exe().ok()?.parent()?.to_path_buf();
    [dir.join("cw").join("vellum-cw.exe"), dir.join("vellum-cw.exe"), dir.join("../../binaries/cw/vellum-cw.exe")]
        .into_iter()
        .find(|p| p.is_file())
}

fn spawn() -> Result<Proc, ApiError> {
    let path = exe().ok_or_else(|| err("cw_ausente"))?;
    let mut cmd = Command::new(path);
    cmd.stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::null());
    #[cfg(windows)]
    {
        use std::os::windows::process::CommandExt;
        cmd.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    }
    let mut child = cmd.spawn().map_err(|_| err("cw_ausente"))?;
    let stdin = child.stdin.take().ok_or_else(|| err("cw_falhou"))?;
    let stdout = BufReader::new(child.stdout.take().ok_or_else(|| err("cw_falhou"))?);
    Ok(Proc { child, stdin, stdout })
}

/// Manda um pedido e espera a resposta. Linhas {"progress":...} vão para `progress`.
pub fn request(req: Value, progress: &dyn Fn(Value)) -> Result<Value, ApiError> {
    let mut guard = slot().lock().map_err(|_| err("cw_falhou"))?;
    for attempt in 0..2 {
        if guard.as_mut().map_or(true, |p| p.child.try_wait().ok().flatten().is_some()) {
            *guard = Some(spawn()?);
        }
        let p = guard.as_mut().expect("processo");
        let line = format!("{}\n", req);
        if p.stdin.write_all(line.as_bytes()).and_then(|_| p.stdin.flush()).is_err() {
            *guard = None;
            continue;
        }
        loop {
            let mut buf = String::new();
            match p.stdout.read_line(&mut buf) {
                Ok(0) | Err(_) => {
                    *guard = None;
                    break;
                }
                Ok(_) => {
                    let Ok(v) = serde_json::from_str::<Value>(buf.trim()) else { continue };
                    if let Some(pr) = v.get("progress") {
                        progress(pr.clone());
                        continue;
                    }
                    if v.get("ok").and_then(Value::as_bool) == Some(true) {
                        return Ok(v);
                    }
                    let msg = v.get("error").and_then(Value::as_str).unwrap_or("erro").to_string();
                    return Err(ApiError::detail("cw_erro", msg));
                }
            }
        }
        if attempt == 1 {
            break;
        }
    }
    Err(err("cw_falhou"))
}

pub fn digest(bytes: &[u8]) -> String {
    let h = Sha256::digest(bytes);
    h.iter().take(12).map(|b| format!("{b:02x}")).collect()
}

/// Grava os bytes no cache (nome pelo conteúdo) e devolve o caminho.
pub fn stash(cache: &Path, bytes: &[u8], ext: &str) -> Result<PathBuf, ApiError> {
    let dir = cache.join("tmp");
    std::fs::create_dir_all(&dir).map_err(|_| err("explorer_pasta"))?;
    let p = dir.join(format!("{}.{}", digest(bytes), ext));
    if !p.is_file() {
        std::fs::write(&p, bytes).map_err(|_| err("explorer_pasta"))?;
    }
    Ok(p)
}

/// .ydd/.ydr → .glb pelo CodeWalker (com cache por conteúdo).
pub fn model(cache: &Path, bytes: &[u8], ext: &str) -> Result<Vec<u8>, ApiError> {
    let src = stash(cache, bytes, ext)?;
    let out = cache.join("glb4").join(format!("{}.glb", digest(bytes)));
    if !out.is_file() {
        request(json!({ "cmd": "model", "file": src, "out": out }), &|_| {})?;
    }
    std::fs::read(out).map_err(|_| err("explorer_arquivo"))
}

/// Texturas do .ytd: lista com PNG já decodificado (DXT1/3/5, BC4/5, A8R8G8B8...).
pub fn textures(cache: &Path, bytes: &[u8]) -> Result<Value, ApiError> {
    let src = stash(cache, bytes, "ytd")?;
    let dir = cache.join("tex3").join(digest(bytes)); // tex3: PNG opaco + cópia com alfa, BCnEncoder; descarta PNGs pretos antigos
    let list_file = dir.join("lista.json");
    if let Ok(b) = std::fs::read(&list_file) {
        if let Ok(v) = serde_json::from_slice::<Value>(&b) {
            return Ok(v);
        }
    }
    let res = request(json!({ "cmd": "textures", "file": src, "out": dir }), &|_| {})?;
    let list = res.get("textures").cloned().unwrap_or(Value::Array(vec![]));
    let _ = std::fs::write(&list_file, serde_json::to_vec(&list).unwrap_or_default());
    Ok(list)
}

/// Estrutura do .yft para o Vehicle Editor (LODs e filhos da física).
pub fn vehicle_info(cache: &Path, bytes: &[u8]) -> Result<Value, ApiError> {
    let src = stash(cache, bytes, "yft")?;
    request(json!({ "cmd": "vinfo", "file": src }), &|_| {})
}

/// Grava o .yft editado (remoções e materiais de vidro) e devolve os bytes. Com `reference`
/// (o .yft principal), `bytes` é o _hi.yft: as mesmas edições casam por osso/shader/centro.
pub fn vehicle_edit(cache: &Path, bytes: &[u8], reference: Option<&[u8]>, remove: Value, glass: Value, bones: Value) -> Result<Vec<u8>, ApiError> {
    let src = stash(cache, bytes, "yft")?;
    let out = cache.join("vedit").join(format!("{}.yft", digest(bytes)));
    let mut req = json!({ "cmd": "vedit", "file": src, "out": out, "remove": remove, "glass": glass, "bones": bones });
    if let Some(r) = reference {
        req["ref"] = json!(stash(cache, r, "yft")?);
    }
    request(req, &|_| {})?;
    std::fs::read(out).map_err(|_| err("explorer_arquivo"))
}

/// Plano FREE: marca d'água em todas as texturas de cor do .ytd (regravadas com mipmaps).
pub fn ytd_mark(cache: &Path, ytd: &[u8]) -> Result<Vec<u8>, ApiError> {
    let src = stash(cache, ytd, "ytd")?;
    let out = cache.join("ytdmark").join(format!("{}.ytd", digest(ytd)));
    request(json!({ "cmd": "ytdmark", "file": src, "out": out }), &|_| {})?;
    std::fs::read(out).map_err(|_| err("explorer_arquivo"))
}

/// Troca uma textura do .ytd (pixels RGBA no tamanho original); as outras ficam com os bytes originais.
pub fn ytd_replace(cache: &Path, ytd: &[u8], name: &str, rgba: &[u8]) -> Result<Vec<u8>, ApiError> {
    let src = stash(cache, ytd, "ytd")?;
    let px = stash(cache, rgba, "rgba")?;
    let out = cache.join("ytdedit").join(format!("{}-{}.ytd", digest(ytd), digest(rgba)));
    request(json!({ "cmd": "ytdreplace", "file": src, "name": name, "rgba": px, "out": out }), &|_| {})?;
    std::fs::read(out).map_err(|_| err("explorer_arquivo"))
}
