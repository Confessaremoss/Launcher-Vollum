//! Catálogo de roupas freemode do GTA V.
//! A leitura dos .rpf é do sidecar vellum-cw (CodeWalker.Core): ele lê só a estrutura (TOC) dos
//! archives e extrai um arquivo por vez quando o usuário clica. Aqui ficam o índice em cache,
//! a busca/paginação (o front recebe no máximo uma página) e os dumps locais.

use std::collections::{BTreeMap, HashMap};
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};

use serde::{Deserialize, Serialize};
use serde_json::{json, Value};

use crate::explorer::err;
use crate::ApiError;

const COMPONENTS: &[&str] = &["head", "berd", "hair", "uppr", "lowr", "hand", "feet", "teef", "accs", "task", "decl", "jbib"];
const PROPS: &[&str] = &["p_head", "p_eyes", "p_ears", "p_mouth", "p_lhand", "p_rhand", "p_lwrist", "p_rwrist", "p_hip", "p_lfoot", "p_rfoot"];
const MAX_PAGE: usize = 100;

/// Arquivo no índice do sidecar (cw-index.json).
#[derive(Deserialize, Clone)]
struct CwFile {
    gender: String,
    pack: String,
    name: String,
    rpf: String,
    path: String,
}

#[derive(Deserialize, Default)]
struct CwIndex {
    #[serde(default)]
    files: Vec<CwFile>,
}

/// Arquivo solto de uma pasta de dump.
#[derive(Serialize, Deserialize, Clone)]
struct DumpFile {
    gender: String,
    pack: String,
    name: String,
    path: String,
}

#[derive(Clone)]
struct IndexedFile {
    gender: String,
    pack: String,
    name: String,
    source: String,
    path: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct ScanProgress {
    pub step: String,
    pub done: u32,
    pub total: u32,
    pub found: u32,
}

#[derive(Serialize)]
pub struct ScanReport {
    found: u32,
    archives: u32,
    errors: Vec<String>,
}

#[derive(Serialize, Clone)]
pub struct FileRef {
    name: String,
    /// Caminho para ler pelo explorer_read_file: arquivo do disco ou rpf://<leaf>/<inner>.
    path: String,
}

#[derive(Serialize, Clone)]
pub struct CatalogItem {
    gender: String,
    slot: String,
    drawable: u32,
    pack: String,
    source: String,
    ydd: FileRef,
    ytds: Vec<FileRef>,
}

#[derive(Serialize)]
pub struct CatalogPage {
    total: usize,
    items: Vec<CatalogItem>,
    /// Quantas peças por slot no gênero pedido (para montar as categorias).
    counts: BTreeMap<String, usize>,
}

struct Loaded {
    /// cw://<i> → (rpf, caminho dentro dele)
    gta: Vec<CwFile>,
    items: Vec<CatalogItem>,
}

fn state() -> &'static Mutex<Option<Loaded>> {
    static S: OnceLock<Mutex<Option<Loaded>>> = OnceLock::new();
    S.get_or_init(|| Mutex::new(None))
}

/// slot, drawable, é ydd?, gênero vindo do nome (stream de add-on).
pub fn parse_name(file: &str) -> Option<(String, u32, bool, Option<&'static str>)> {
    let lower = file.to_ascii_lowercase();
    let base = lower.rsplit(['/', '\\']).next()?;
    let (is_ydd, stem) = if let Some(s) = base.strip_suffix(".ydd") { (true, s) } else { (false, base.strip_suffix(".ytd")?) };
    let (gender, rest) = match stem.split_once('^') {
        Some((g, r)) => (gender_of(g), r),
        None => (None, stem),
    };
    let slot = PROPS.iter().chain(COMPONENTS.iter()).find(|s| rest.starts_with(&format!("{s}_")))?;
    let tail = &rest[slot.len() + 1..];
    let tail = tail.strip_prefix("diff_").unwrap_or(tail);
    let digits: String = tail.chars().take(3).collect();
    if digits.len() != 3 || !digits.chars().all(|c| c.is_ascii_digit()) {
        return None;
    }
    Some((slot.to_string(), digits.parse().ok()?, is_ydd, gender))
}

fn gender_of(s: &str) -> Option<&'static str> {
    if s.contains("mp_m_freemode_01") {
        Some("mp_m_freemode_01")
    } else if s.contains("mp_f_freemode_01") {
        Some("mp_f_freemode_01")
    } else {
        None
    }
}

fn cw_index(cache: &Path) -> PathBuf {
    cache.join("cw-index.json")
}

fn dumps_path(cache: &Path) -> PathBuf {
    cache.join("dumps.json")
}

fn load_dumps(cache: &Path) -> Vec<DumpFile> {
    std::fs::read(dumps_path(cache)).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

fn reset() {
    if let Ok(mut s) = state().lock() {
        *s = None;
    }
}

/// Varre o GTA do usuário pelo sidecar (estrutura dos .rpf, sem extrair nada) e grava o índice.
pub fn scan(gta_dir: &str, cache: &Path, progress: &dyn Fn(ScanProgress)) -> Result<ScanReport, ApiError> {
    std::fs::create_dir_all(cache).map_err(|_| err("explorer_pasta"))?;
    let on = |v: Value| {
        if let Ok(p) = serde_json::from_value::<ScanProgress>(v) {
            progress(p);
        }
    };
    let res = crate::cw::request(json!({ "cmd": "scan", "gta": gta_dir, "index": cw_index(cache) }), &on)?;
    // Extrações antigas apontam para o índice velho.
    let _ = std::fs::remove_dir_all(cache.join("raw"));
    reset();
    Ok(ScanReport {
        found: res.get("found").and_then(Value::as_u64).unwrap_or(0) as u32,
        archives: res.get("archives").and_then(Value::as_u64).unwrap_or(0) as u32,
        errors: res.get("errors").and_then(Value::as_array).map(|a| a.iter().filter_map(|x| x.as_str().map(String::from)).collect()).unwrap_or_default(),
    })
}

fn file_ref(f: &IndexedFile) -> FileRef {
    FileRef { name: f.name.clone(), path: f.path.clone() }
}

fn build_items(files: &[IndexedFile]) -> Vec<CatalogItem> {
    let mut groups: HashMap<(String, String, String, String, u32), (Option<FileRef>, Vec<FileRef>)> = HashMap::new();
    for f in files {
        let Some((slot, drawable, is_ydd, named)) = parse_name(&f.name) else { continue };
        let gender = if f.gender.is_empty() { named.unwrap_or("").to_string() } else { f.gender.clone() };
        if gender.is_empty() {
            continue;
        }
        let g = groups.entry((f.source.clone(), f.pack.clone(), gender, slot, drawable)).or_default();
        if is_ydd { g.0 = Some(file_ref(f)) } else { g.1.push(file_ref(f)) }
    }
    let mut items: Vec<CatalogItem> = groups
        .into_iter()
        .filter_map(|((source, pack, gender, slot, drawable), (ydd, mut ytds))| {
            ytds.sort_by(|a, b| a.name.cmp(&b.name));
            Some(CatalogItem { gender, slot, drawable, pack, source, ydd: ydd?, ytds })
        })
        .collect();
    let rank = |i: &CatalogItem| if i.source == "dump" { 2 } else if i.pack == i.gender || i.pack == format!("{}_p", i.gender) { 0 } else { 1 };
    items.sort_by(|a, b| a.gender.cmp(&b.gender).then(rank(a).cmp(&rank(b))).then_with(|| a.pack.cmp(&b.pack)).then(a.drawable.cmp(&b.drawable)));
    items
}

fn with_loaded<T>(cache: &Path, f: impl FnOnce(&Loaded) -> T) -> Result<T, ApiError> {
    let mut s = state().lock().map_err(|_| err("explorer_falhou"))?;
    if s.is_none() {
        let gta: Vec<CwFile> = std::fs::read(cw_index(cache)).ok().and_then(|b| serde_json::from_slice::<CwIndex>(&b).ok()).unwrap_or_default().files;
        let mut files: Vec<IndexedFile> = gta
            .iter()
            .enumerate()
            .map(|(i, f)| IndexedFile { gender: f.gender.clone(), pack: f.pack.clone(), name: f.name.clone(), source: "gta".into(), path: format!("cw://{i}") })
            .collect();
        files.extend(load_dumps(cache).into_iter().map(|d| IndexedFile { gender: d.gender, pack: d.pack, name: d.name, source: "dump".into(), path: d.path }));
        let items = build_items(&files);
        *s = Some(Loaded { gta, items });
    }
    Ok(f(s.as_ref().expect("carregado")))
}

/// Uma página do catálogo (busca e filtro aqui, nunca a lista inteira na IPC).
pub fn query(cache: &Path, gender: &str, slot: Option<&str>, q: &str, offset: usize, limit: usize) -> Result<CatalogPage, ApiError> {
    let q = q.trim().to_ascii_lowercase();
    with_loaded(cache, |l| {
        let mut counts = BTreeMap::new();
        for i in l.items.iter().filter(|i| gender.is_empty() || i.gender == gender) {
            *counts.entry(i.slot.clone()).or_insert(0) += 1;
        }
        let matches: Vec<&CatalogItem> = l
            .items
            .iter()
            .filter(|i| gender.is_empty() || i.gender == gender)
            .filter(|i| if q.is_empty() { slot.map_or(true, |s| i.slot == s) } else { format!("{}_{:03} {}", i.slot, i.drawable, i.pack).contains(&q) })
            .collect();
        let total = matches.len();
        let items = matches.into_iter().skip(offset).take(limit.clamp(1, MAX_PAGE)).cloned().collect();
        CatalogPage { total, items, counts }
    })
}

/// Bytes de uma peça do jogo (cw://<i>): o sidecar extrai só esse arquivo, uma vez, para o cache.
pub fn read(cache: &Path, path: &str) -> Result<Vec<u8>, ApiError> {
    let i: usize = path.strip_prefix("cw://").and_then(|x| x.parse().ok()).ok_or_else(|| err("explorer_arquivo"))?;
    let f = with_loaded(cache, |l| l.gta.get(i).cloned())?.ok_or_else(|| err("explorer_arquivo"))?;
    let ext = if f.name.ends_with(".ytd") { "ytd" } else { "ydd" };
    let out = cache.join("raw").join(format!("{}.{ext}", crate::cw::digest(format!("{}|{}", f.rpf, f.path).as_bytes())));
    if !out.is_file() {
        crate::cw::request(json!({ "cmd": "raw", "rpf": f.rpf, "path": f.path, "out": out }), &|_| {})?;
    }
    std::fs::read(out).map_err(|_| err("explorer_arquivo"))
}

/// Pasta de dump/pack (FiveM ou extraída do OpenIV) no mesmo catálogo, sem copiar os arquivos.
pub fn add_dump(cache: &Path, dir: &str) -> Result<u32, ApiError> {
    let root = PathBuf::from(dir);
    if !root.is_dir() {
        return Err(err("explorer_pasta"));
    }
    let pack: String = root.file_name().and_then(|n| n.to_str()).unwrap_or("dump").chars().filter(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-')).take(60).collect();
    let mut dumps: Vec<DumpFile> = load_dumps(cache).into_iter().filter(|d| d.pack != pack).collect();
    let mut stack = vec![(root, 0usize)];
    let mut count = 0u32;
    while let Some((d, depth)) = stack.pop() {
        let Ok(read) = std::fs::read_dir(&d) else { continue };
        for e in read.filter_map(Result::ok) {
            let p = e.path();
            if p.is_dir() {
                if depth < 8 {
                    stack.push((p, depth + 1));
                }
                continue;
            }
            let full = p.display().to_string();
            let name = p.file_name().and_then(|n| n.to_str()).unwrap_or_default().to_string();
            if parse_name(&name).is_none() || count >= 50_000 {
                continue;
            }
            let gender = gender_of(&full.to_ascii_lowercase()).unwrap_or("").to_string();
            dumps.push(DumpFile { gender, pack: pack.clone(), name, path: full });
            count += 1;
        }
    }
    std::fs::create_dir_all(cache).map_err(|_| err("explorer_pasta"))?;
    std::fs::write(dumps_path(cache), serde_json::to_vec(&dumps).map_err(|_| err("explorer_pasta"))?).map_err(|_| err("explorer_pasta"))?;
    reset();
    Ok(count)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn le_nomes_de_roupa() {
        assert_eq!(parse_name("jbib_012_u.ydd"), Some(("jbib".into(), 12, true, None)));
        assert_eq!(parse_name("x/mp_f_freemode_01/jbib_diff_012_c_uni.ytd"), Some(("jbib".into(), 12, false, None)));
        assert_eq!(parse_name("p_head_003.ydd"), Some(("p_head".into(), 3, true, None)));
        assert_eq!(parse_name("mp_f_freemode_01_loja^lowr_002_u.ydd"), Some(("lowr".into(), 2, true, Some("mp_f_freemode_01"))));
        assert_eq!(parse_name("w_pi_pistol.ydr"), None);
        assert_eq!(parse_name("abcd_000_u.ydd"), None);
    }

}
