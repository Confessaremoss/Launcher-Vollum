//! Catálogo de roupas freemode do GTA V sem estourar a memória:
//! - os .rpf do jogo são mapeados (mmap), nunca lidos inteiros para a RAM;
//! - a varredura só entra nos .rpf aninhados que guardam roupa (dlc.rpf, *_male/_female, streamedpeds);
//! - o índice (nomes + onde estão) vai para um JSON no cache do app;
//! - os bytes de uma peça só saem do .rpf quando o usuário clica (o pack dela é extraído uma vez para o cache);
//! - busca e paginação acontecem aqui, o front recebe no máximo uma página.

use std::collections::{BTreeMap, HashMap, HashSet};
use std::fs::File;
use std::path::{Path, PathBuf};
use std::sync::{Mutex, OnceLock};
use std::time::{Duration, Instant};

use memmap2::Mmap;
use rpf_archive::{GtaKeys, RpfArchive};
use serde::{Deserialize, Serialize};

use crate::explorer::{err, keys};
use crate::ApiError;

const COMPONENTS: &[&str] = &["head", "berd", "hair", "uppr", "lowr", "hand", "feet", "teef", "accs", "task", "decl", "jbib"];
const PROPS: &[&str] = &["p_head", "p_eyes", "p_ears", "p_mouth", "p_lhand", "p_rhand", "p_lwrist", "p_rwrist", "p_hip", "p_lfoot", "p_rfoot"];
const MAX_PAGE: usize = 100;

#[derive(Serialize, Deserialize, Clone)]
pub struct Leaf {
    /// .rpf do disco (topo).
    archive: String,
    /// Índices em `entries` de cada .rpf aninhado até o archive de roupa.
    chain: Vec<usize>,
    label: String,
}

#[derive(Serialize, Deserialize, Clone)]
pub struct IndexedFile {
    gender: String,
    pack: String,
    name: String,
    /// "gta": dentro de `leaf`, caminho `inner`. "dump": arquivo solto em `path`.
    source: String,
    leaf: u32,
    inner: String,
    path: String,
}

#[derive(Serialize, Deserialize, Default)]
pub struct CatalogIndex {
    version: u32,
    leaves: Vec<Leaf>,
    files: Vec<IndexedFile>,
}

#[derive(Serialize, Clone)]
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
    index: CatalogIndex,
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

/// .rpf aninhado que guarda roupa (vira "folha": aqui sim lemos os caminhos).
fn is_leaf(name: &str) -> bool {
    name.contains("male") || name.contains("streamedped") || name.contains("freemode")
}

/// .rpf aninhado que pode ter folhas dentro.
fn is_container(name: &str) -> bool {
    name == "dlc.rpf" || name.starts_with("dlc_patch") || name.contains("update")
}

pub fn index_path(cache: &Path) -> PathBuf {
    cache.join("catalogo.json")
}

fn leaf_dir(cache: &Path, leaf: u32) -> PathBuf {
    cache.join("packs").join(format!("{leaf}"))
}

/// Archives do disco que podem ter roupa freemode.
fn top_archives(gta: &Path) -> Vec<PathBuf> {
    let mut out: Vec<PathBuf> = ["x64v.rpf", "x64w.rpf", "update/update.rpf"].iter().map(|n| gta.join(n)).filter(|p| p.is_file()).collect();
    for base in ["update/x64/dlcpacks", "x64/dlcpacks"] {
        if let Ok(read) = std::fs::read_dir(gta.join(base)) {
            let mut packs: Vec<PathBuf> = read.filter_map(Result::ok).map(|e| e.path().join("dlc.rpf")).filter(|p| p.is_file()).collect();
            packs.sort();
            out.extend(packs);
        }
    }
    out
}

fn map(path: &Path) -> anyhow::Result<Mmap> {
    let f = File::open(path)?;
    // SAFETY: o archive do jogo não muda enquanto lemos; só leitura.
    Ok(unsafe { Mmap::map(&f)? })
}

struct Scan<'a> {
    keys: Option<&'a GtaKeys>,
    leaves: Vec<Leaf>,
    files: Vec<IndexedFile>,
    errors: Vec<String>,
}

impl Scan<'_> {
    fn visit(&mut self, data: &[u8], arc: &RpfArchive, top: &str, chain: &[usize], label: &str, depth: usize) {
        if depth > 6 {
            return;
        }
        for (i, e) in arc.entries.iter().enumerate() {
            if !e.is_file() || !e.name_lower.ends_with(".rpf") {
                continue;
            }
            let leaf = is_leaf(&e.name_lower);
            if !leaf && !is_container(&e.name_lower) {
                continue;
            }
            let here = format!("{label}/{}", e.name_lower);
            let bytes = match arc.extract_entry(data, e, self.keys) {
                Ok(b) => b,
                Err(x) => { self.errors.push(format!("{here}: {x}")); continue }
            };
            let nested = match RpfArchive::parse(&bytes, &e.name_lower, self.keys) {
                Ok(n) => n,
                Err(x) => { self.errors.push(format!("{here}: {x}")); continue }
            };
            let mut next = chain.to_vec();
            next.push(i);
            if leaf {
                self.record_leaf(&bytes, &nested, top, next, &here);
            } else {
                self.visit(&bytes, &nested, top, &next, &here, depth + 1);
            }
        }
    }

    fn record_leaf(&mut self, data: &[u8], arc: &RpfArchive, top: &str, chain: Vec<usize>, label: &str) {
        let id = self.leaves.len() as u32;
        let mut found = Vec::new();
        // walk_files descomprime arquivo por arquivo e solta em seguida; guardamos só o caminho.
        let walked = arc.walk_files(data, self.keys, "", &mut |path: &str, _data: Vec<u8>| {
            let inner = path.replace('\\', "/").to_ascii_lowercase();
            let Some(gender) = gender_of(&inner) else { return };
            let name = inner.rsplit('/').next().unwrap_or_default().to_string();
            if parse_name(&name).is_none() {
                return;
            }
            let pack = inner.rsplit('/').nth(1).unwrap_or(gender).to_string();
            found.push(IndexedFile { gender: gender.into(), pack, name, source: "gta".into(), leaf: id, inner, path: String::new() });
        });
        if let Err(x) = walked {
            self.errors.push(format!("{label}: {x}"));
        }
        if !found.is_empty() {
            self.leaves.push(Leaf { archive: top.into(), chain, label: label.into() });
            self.files.extend(found);
        }
    }
}

/// Varre os archives do GTA do usuário (um por vez, uma thread) e grava o índice.
pub fn scan(gta_dir: &str, cache: &Path, progress: &dyn Fn(ScanProgress)) -> Result<ScanReport, ApiError> {
    let gta = PathBuf::from(gta_dir);
    let tops = top_archives(&gta);
    if tops.is_empty() {
        return Err(err("explorer_sem_gta"));
    }
    let k = keys();
    let mut scan = Scan { keys: k.as_deref(), leaves: Vec::new(), files: Vec::new(), errors: Vec::new() };
    let total = tops.len() as u32;
    let mut last = Instant::now() - Duration::from_secs(1);
    for (i, top) in tops.iter().enumerate() {
        let label = top.strip_prefix(&gta).unwrap_or(top).display().to_string().replace('\\', "/");
        if last.elapsed() >= Duration::from_millis(250) {
            progress(ScanProgress { step: label.clone(), done: i as u32, total, found: scan.files.len() as u32 });
            last = Instant::now();
        }
        let data = match map(top) {
            Ok(m) => m,
            Err(x) => { scan.errors.push(format!("{label}: {x}")); continue }
        };
        match RpfArchive::parse(&data, &label, scan.keys) {
            Ok(arc) => {
                let top_s = top.display().to_string();
                scan.visit(&data, &arc, &top_s, &[], &label, 0);
            }
            Err(x) => scan.errors.push(format!("{label}: {x}")),
        }
    }
    let mut index = load_index(cache);
    index.version = 2;
    index.files.retain(|f| f.source == "dump");
    index.leaves = scan.leaves;
    let found = scan.files.len() as u32;
    index.files.extend(scan.files);
    // Packs extraídos antes apontam para folhas antigas: limpa.
    let _ = std::fs::remove_dir_all(cache.join("packs"));
    save_index(cache, &index)?;
    progress(ScanProgress { step: "pronto".into(), done: total, total, found });
    Ok(ScanReport { found, archives: total, errors: scan.errors })
}

fn load_index(cache: &Path) -> CatalogIndex {
    std::fs::read(index_path(cache)).ok().and_then(|b| serde_json::from_slice(&b).ok()).unwrap_or_default()
}

fn save_index(cache: &Path, index: &CatalogIndex) -> Result<(), ApiError> {
    std::fs::create_dir_all(cache).map_err(|_| err("explorer_pasta"))?;
    std::fs::write(index_path(cache), serde_json::to_vec(index).map_err(|_| err("explorer_pasta"))?).map_err(|_| err("explorer_pasta"))?;
    if let Ok(mut s) = state().lock() {
        *s = None;
    }
    Ok(())
}

fn file_ref(f: &IndexedFile) -> FileRef {
    let path = if f.source == "gta" { format!("rpf://{}/{}", f.leaf, f.inner) } else { f.path.clone() };
    FileRef { name: f.name.clone(), path }
}

fn build_items(index: &CatalogIndex) -> Vec<CatalogItem> {
    let mut groups: HashMap<(String, String, String, String, u32), (Option<FileRef>, Vec<FileRef>)> = HashMap::new();
    for f in &index.files {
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
    items.sort_by(|a, b| rank(a).cmp(&rank(b)).then_with(|| a.pack.cmp(&b.pack)).then(a.drawable.cmp(&b.drawable)));
    items
}

fn with_loaded<T>(cache: &Path, f: impl FnOnce(&Loaded) -> T) -> Result<T, ApiError> {
    let mut s = state().lock().map_err(|_| err("explorer_falhou"))?;
    if s.is_none() {
        let index = load_index(cache);
        let items = build_items(&index);
        *s = Some(Loaded { index, items });
    }
    Ok(f(s.as_ref().expect("carregado")))
}

/// Uma página do catálogo (busca e filtro aqui, nunca a lista inteira na IPC).
pub fn query(cache: &Path, gender: &str, slot: Option<&str>, q: &str, offset: usize, limit: usize) -> Result<CatalogPage, ApiError> {
    let q = q.trim().to_ascii_lowercase();
    with_loaded(cache, |l| {
        let mut counts = BTreeMap::new();
        for i in l.items.iter().filter(|i| i.gender == gender) {
            *counts.entry(i.slot.clone()).or_insert(0) += 1;
        }
        let matches: Vec<&CatalogItem> = l
            .items
            .iter()
            .filter(|i| i.gender == gender)
            .filter(|i| if q.is_empty() { slot.map_or(true, |s| i.slot == s) } else { format!("{}_{:03} {}", i.slot, i.drawable, i.pack).contains(&q) })
            .collect();
        let total = matches.len();
        let items = matches.into_iter().skip(offset).take(limit.clamp(1, MAX_PAGE)).cloned().collect();
        CatalogPage { total, items, counts }
    })
}

/// Bytes de uma peça. rpf://<folha>/<caminho>: extrai o pack dela para o cache na primeira vez.
pub fn read(cache: &Path, path: &str) -> Result<Vec<u8>, ApiError> {
    let rest = path.strip_prefix("rpf://").ok_or_else(|| err("explorer_arquivo"))?;
    let (leaf_s, inner) = rest.split_once('/').ok_or_else(|| err("explorer_arquivo"))?;
    let leaf: u32 = leaf_s.parse().map_err(|_| err("explorer_arquivo"))?;
    if inner.contains("..") {
        return Err(err("explorer_arquivo"));
    }
    let dir = leaf_dir(cache, leaf);
    let target = dir.join(inner);
    if !dir.join(".ok").is_file() {
        materialize(cache, leaf, &dir)?;
    }
    std::fs::read(target).map_err(|_| err("explorer_arquivo"))
}

fn materialize(cache: &Path, leaf: u32, dir: &Path) -> Result<(), ApiError> {
    static BUSY: OnceLock<Mutex<HashSet<u32>>> = OnceLock::new();
    let _guard = BUSY.get_or_init(|| Mutex::new(HashSet::new())).lock().map_err(|_| err("explorer_falhou"))?;
    if dir.join(".ok").is_file() {
        return Ok(());
    }
    let l = with_loaded(cache, |l| l.index.leaves.get(leaf as usize).cloned())?.ok_or_else(|| err("explorer_arquivo"))?;
    let k = keys();
    let k = k.as_deref();
    let top = map(Path::new(&l.archive)).map_err(|_| err("explorer_rpf"))?;
    let arc = RpfArchive::parse(&top, &l.label, k).map_err(|_| err("explorer_rpf"))?;
    // Segue a cadeia de .rpf aninhados; cada nível fica só o tempo de abrir o próximo.
    let mut bytes: Option<Vec<u8>> = None;
    let mut current = arc;
    for &i in &l.chain {
        let data: &[u8] = bytes.as_deref().unwrap_or(&top[..]);
        let entry = current.entries.get(i).ok_or_else(|| err("explorer_rpf"))?;
        let next_bytes = current.extract_entry(data, entry, k).map_err(|_| err("explorer_rpf"))?;
        let next = RpfArchive::parse(&next_bytes, &entry.name_lower, k).map_err(|_| err("explorer_rpf"))?;
        current = next;
        bytes = Some(next_bytes);
    }
    let data = bytes.ok_or_else(|| err("explorer_rpf"))?;
    std::fs::create_dir_all(dir).map_err(|_| err("explorer_pasta"))?;
    let mut failed = false;
    current
        .walk_files(&data, k, "", &mut |path: &str, file: Vec<u8>| {
            let inner = path.replace('\\', "/").to_ascii_lowercase();
            if gender_of(&inner).is_none() || parse_name(&inner).is_none() || inner.contains("..") {
                return;
            }
            let out = dir.join(&inner);
            if let Some(parent) = out.parent() {
                let _ = std::fs::create_dir_all(parent);
            }
            if std::fs::write(&out, &file).is_err() {
                failed = true;
            }
        })
        .map_err(|_| err("explorer_rpf"))?;
    if failed {
        return Err(err("explorer_pasta"));
    }
    std::fs::write(dir.join(".ok"), b"").map_err(|_| err("explorer_pasta"))
}

/// Pasta de dump/pack (FiveM ou extraída do OpenIV) no mesmo catálogo, sem copiar os arquivos.
pub fn add_dump(cache: &Path, dir: &str) -> Result<u32, ApiError> {
    let root = PathBuf::from(dir);
    if !root.is_dir() {
        return Err(err("explorer_pasta"));
    }
    let pack: String = root.file_name().and_then(|n| n.to_str()).unwrap_or("dump").chars().filter(|c| c.is_ascii_alphanumeric() || matches!(c, '_' | '-')).take(60).collect();
    let mut index = load_index(cache);
    index.files.retain(|f| !(f.source == "dump" && f.pack == pack));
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
            index.files.push(IndexedFile { gender, pack: pack.clone(), name, source: "dump".into(), leaf: 0, inner: String::new(), path: full });
            count += 1;
        }
    }
    save_index(cache, &index)?;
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

    #[test]
    fn folhas_e_containers() {
        assert!(is_leaf("mpbeach_male.rpf"));
        assert!(is_leaf("mpbeach_female_p.rpf"));
        assert!(is_leaf("streamedpeds_mp.rpf"));
        assert!(is_container("dlc.rpf"));
        assert!(!is_leaf("vehicles.rpf") && !is_container("vehicles.rpf"));
    }
}
