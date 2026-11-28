//! VELLUM Explorer: pastas do disco, archives .rpf (com as chaves tiradas do GTA5.exe
//! do próprio usuário) e inspeção de .ytd. Nada de chave ou arquivo do jogo vai junto com o launcher.

use std::collections::HashMap;
use std::path::{Path, PathBuf};
use std::sync::{Arc, Mutex, OnceLock};

use rage_formats::{parse_ytd, to_rgba_image};
use rpf_archive::{GtaKeys, RpfFile};
use serde::Serialize;

use crate::ApiError;

/// Extensões que o Explorer abre direto do disco.
const READABLE: &[&str] = &["ydd", "ydr", "ytd", "yft", "ymt", "ytyp", "meta", "xml", "lua", "png", "dds"];
/// Archive maior que isso não fica na memória (aí use a indexação do catálogo).
const MAX_RPF_IN_MEMORY: usize = 768 * 1024 * 1024;

#[derive(Serialize)]
pub struct DirEntry {
    name: String,
    is_dir: bool,
    size: u64,
}

#[derive(Serialize, Clone)]
pub struct RpfItem {
    path: String,
    size: u64,
}

#[derive(Serialize)]
pub struct TextureInfo {
    name: String,
    width: u16,
    height: u16,
    format: String,
    levels: u8,
}

struct OpenRpf {
    path: PathBuf,
    files: HashMap<String, Vec<u8>>,
}

fn keys_slot() -> &'static Mutex<Option<Arc<GtaKeys>>> {
    static SLOT: OnceLock<Mutex<Option<Arc<GtaKeys>>>> = OnceLock::new();
    SLOT.get_or_init(|| Mutex::new(None))
}

fn open_slot() -> &'static Mutex<Option<OpenRpf>> {
    static SLOT: OnceLock<Mutex<Option<OpenRpf>>> = OnceLock::new();
    SLOT.get_or_init(|| Mutex::new(None))
}

fn keys() -> Option<Arc<GtaKeys>> {
    keys_slot().lock().ok().and_then(|k| k.clone())
}

fn err(code: &'static str) -> ApiError {
    ApiError::local(code)
}

fn ext_of(path: &Path) -> String {
    path.extension().and_then(|e| e.to_str()).unwrap_or_default().to_ascii_lowercase()
}

pub fn list_dir(path: &str) -> Result<Vec<DirEntry>, ApiError> {
    let dir = PathBuf::from(path);
    let read = std::fs::read_dir(&dir).map_err(|_| err("explorer_pasta"))?;
    let mut out: Vec<DirEntry> = read
        .filter_map(Result::ok)
        .filter_map(|e| {
            let meta = e.metadata().ok()?;
            Some(DirEntry { name: e.file_name().to_string_lossy().into_owned(), is_dir: meta.is_dir(), size: meta.len() })
        })
        .collect();
    out.sort_by(|a, b| b.is_dir.cmp(&a.is_dir).then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase())));
    Ok(out)
}

pub fn read_file(path: &str) -> Result<Vec<u8>, ApiError> {
    let p = PathBuf::from(path);
    if !READABLE.contains(&ext_of(&p).as_str()) {
        return Err(err("explorer_tipo"));
    }
    let meta = std::fs::metadata(&p).map_err(|_| err("explorer_arquivo"))?;
    if meta.len() > 256 * 1024 * 1024 {
        return Err(err("explorer_grande"));
    }
    std::fs::read(&p).map_err(|_| err("explorer_arquivo"))
}

/// Carrega as chaves: primeiro do cache local; se não houver, tira do GTA5.exe do usuário e guarda.
pub fn load_keys(gta_dir: &str, cache_file: &Path) -> Result<bool, ApiError> {
    if let Ok(k) = GtaKeys::load_from_path(cache_file) {
        *keys_slot().lock().map_err(|_| err("explorer_chaves"))? = Some(Arc::new(k));
        return Ok(true);
    }
    let exe = PathBuf::from(gta_dir).join("GTA5.exe");
    if !exe.is_file() {
        return Err(err("explorer_sem_gta"));
    }
    let k = GtaKeys::extract_from_exe(&exe, None).map_err(|_| err("explorer_chaves"))?;
    if let Some(parent) = cache_file.parent() {
        let _ = std::fs::create_dir_all(parent);
    }
    let _ = k.save_to_path(cache_file);
    *keys_slot().lock().map_err(|_| err("explorer_chaves"))? = Some(Arc::new(k));
    Ok(true)
}

pub fn has_keys() -> bool {
    keys().is_some()
}

/// Abre o .rpf e guarda os arquivos na memória para navegar e extrair rápido.
pub fn rpf_open(path: &str) -> Result<Vec<RpfItem>, ApiError> {
    let p = PathBuf::from(path);
    if ext_of(&p) != "rpf" {
        return Err(err("explorer_tipo"));
    }
    let size = std::fs::metadata(&p).map_err(|_| err("explorer_arquivo"))?.len() as usize;
    if size > MAX_RPF_IN_MEMORY {
        return Err(err("explorer_rpf_grande"));
    }
    let k = keys();
    let file = RpfFile::open(&p, k.as_deref()).map_err(|_| if k.is_some() { err("explorer_rpf") } else { err("explorer_rpf_chaves") })?;
    let mut files = HashMap::new();
    let mut list = Vec::new();
    file.walk(k.as_deref(), &mut |name: &str, data: Vec<u8>| {
        list.push(RpfItem { path: name.replace('\\', "/"), size: data.len() as u64 });
        files.insert(name.replace('\\', "/"), data);
    })
    .map_err(|_| err("explorer_rpf"))?;
    list.sort_by(|a, b| a.path.to_lowercase().cmp(&b.path.to_lowercase()));
    *open_slot().lock().map_err(|_| err("explorer_rpf"))? = Some(OpenRpf { path: p, files });
    Ok(list)
}

pub fn rpf_read(path: &str, inner: &str) -> Result<Vec<u8>, ApiError> {
    let slot = open_slot().lock().map_err(|_| err("explorer_rpf"))?;
    let open = slot.as_ref().filter(|o| o.path == PathBuf::from(path)).ok_or_else(|| err("explorer_rpf_fechado"))?;
    open.files.get(inner).cloned().ok_or_else(|| err("explorer_arquivo"))
}

/// Indexa as roupas base (mp_m/mp_f_freemode_01) de um archive grande gravando .ydd/.ytd no cache.
/// Devolve quantos arquivos foram gravados.
pub fn index_catalog(rpf_path: &str, out_dir: &Path) -> Result<u32, ApiError> {
    let k = keys();
    let file = RpfFile::open(Path::new(rpf_path), k.as_deref()).map_err(|_| if k.is_some() { err("explorer_rpf") } else { err("explorer_rpf_chaves") })?;
    let mut count = 0u32;
    let mut failed = false;
    file.walk(k.as_deref(), &mut |name: &str, data: Vec<u8>| {
        let lower = name.replace('\\', "/").to_ascii_lowercase();
        let gender = if lower.contains("mp_m_freemode_01") {
            "mp_m_freemode_01"
        } else if lower.contains("mp_f_freemode_01") {
            "mp_f_freemode_01"
        } else {
            return;
        };
        if !(lower.ends_with(".ydd") || lower.ends_with(".ytd")) {
            return;
        }
        let Some(base) = lower.rsplit('/').next() else { return };
        let dir = out_dir.join(gender);
        if std::fs::create_dir_all(&dir).is_err() || std::fs::write(dir.join(base), &data).is_err() {
            failed = true;
            return;
        }
        count += 1;
    })
    .map_err(|_| err("explorer_rpf"))?;
    if failed && count == 0 {
        return Err(err("explorer_pasta"));
    }
    Ok(count)
}

pub fn ytd_info(ytd: &[u8]) -> Result<Vec<TextureInfo>, ApiError> {
    let list = parse_ytd(ytd).map_err(|_| err("rage_parse"))?;
    Ok(list
        .iter()
        .map(|t| TextureInfo { name: t.name.clone(), width: t.width, height: t.height, format: format!("{:?}", t.format), levels: t.levels })
        .collect())
}

/// PNG (nível principal) ou DDS de uma textura do .ytd.
pub fn ytd_texture(ytd: &[u8], index: usize, dds: bool) -> Result<Vec<u8>, ApiError> {
    let list = parse_ytd(ytd).map_err(|_| err("rage_parse"))?;
    let tex = list.get(index).ok_or_else(|| err("explorer_arquivo"))?;
    if dds {
        return Ok(tex.to_dds());
    }
    let rgba = to_rgba_image(tex).map_err(|_| err("rage_parse"))?;
    let (w, h) = (rgba.width(), rgba.height());
    let img = image::RgbaImage::from_raw(w, h, rgba.into_raw()).ok_or_else(|| err("rage_parse"))?;
    let mut out = std::io::Cursor::new(Vec::new());
    img.write_to(&mut out, image::ImageFormat::Png).map_err(|_| err("rage_parse"))?;
    Ok(out.into_inner())
}

/// Grava a textura em Downloads\VELLUM\editar e abre no editor padrão de PNG (ex.: Photoshop).
pub fn open_for_edit(name: &str, png: &[u8]) -> Result<String, ApiError> {
    let clean: String = name.chars().filter(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-')).take(80).collect();
    if clean.is_empty() || png.is_empty() || png.len() > 128 * 1024 * 1024 {
        return Err(err("export_invalido"));
    }
    let home = std::env::var_os("USERPROFILE").or_else(|| std::env::var_os("HOME")).map(PathBuf::from).ok_or_else(|| err("export_pasta"))?;
    let dir = home.join("Downloads").join("VELLUM").join("editar");
    std::fs::create_dir_all(&dir).map_err(|_| err("export_pasta"))?;
    let path = dir.join(format!("{clean}.png"));
    std::fs::write(&path, png).map_err(|_| err("export_pasta"))?;
    let _ = open::that_detached(&path);
    Ok(path.display().to_string())
}

/// Data de modificação (ms) para o live-sync perceber o Ctrl+S do editor externo.
pub fn modified_ms(path: &str) -> Result<u64, ApiError> {
    let meta = std::fs::metadata(path).map_err(|_| err("explorer_arquivo"))?;
    let t = meta.modified().map_err(|_| err("explorer_arquivo"))?;
    Ok(t.duration_since(std::time::UNIX_EPOCH).map(|d| d.as_millis() as u64).unwrap_or(0))
}

/// Janela nativa para escolher a pasta (sem abrir permissão de arquivo para o WebView).
pub fn pick_folder(title: &str) -> Option<String> {
    rfd::FileDialog::new().set_title(title).pick_folder().map(|p| p.display().to_string())
}

/// A pasta é a raiz do GTA V (tem GTA5.exe e x64v.rpf)?
pub fn is_gta_dir(path: &str) -> bool {
    let p = PathBuf::from(path);
    p.join("GTA5.exe").is_file() && p.join("x64v.rpf").is_file()
}
