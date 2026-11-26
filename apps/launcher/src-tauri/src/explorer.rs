//! Navegação de pastas locais e inspeção básica de arquivos RAGE / RPF.
//! Não carrega modelos no viewport 3D — só devolve dados reais.

use std::path::Path;

use rage_formats::{parse_ydr, parse_ytd};
use rpf_archive::RpfFile;
use serde_json::{json, Value};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum ExplorerError {
    #[error("caminho inválido")]
    Path,
    #[error("arquivo ou pasta não encontrado")]
    NotFound,
    #[error("arquivo grande demais")]
    Size,
    #[error("não foi possível ler")]
    Read,
    #[error("formato não suportado")]
    Format,
}

impl From<ExplorerError> for crate::ApiError {
    fn from(e: ExplorerError) -> Self {
        crate::ApiError::local(match e {
            ExplorerError::Path => "explorer_caminho",
            ExplorerError::NotFound => "explorer_nao_encontrado",
            ExplorerError::Size => "explorer_tamanho",
            ExplorerError::Read => "explorer_leitura",
            ExplorerError::Format => "explorer_formato",
        })
    }
}

fn sanitize_path(raw: &str) -> Result<&Path, ExplorerError> {
    let p = Path::new(raw.trim());
    if p.as_os_str().is_empty() || p.components().any(|c| matches!(c, std::path::Component::ParentDir)) {
        return Err(ExplorerError::Path);
    }
    Ok(p)
}

pub fn list_dir(path: &str) -> Result<Value, ExplorerError> {
    let p = sanitize_path(path)?;
    if !p.is_dir() {
        return Err(ExplorerError::NotFound);
    }
    let mut entries = Vec::new();
    let rd = std::fs::read_dir(p).map_err(|_| ExplorerError::Read)?;
    for entry in rd.flatten() {
        let meta = entry.metadata().ok();
        let is_dir = meta.as_ref().map(|m| m.is_dir()).unwrap_or(false);
        let size = meta.as_ref().map(|m| m.len()).unwrap_or(0);
        let name = entry.file_name().to_string_lossy().to_string();
        entries.push(json!({ "name": name, "is_dir": is_dir, "size": size }));
    }
    entries.sort_by(|a, b| {
        let ad = a["is_dir"].as_bool().unwrap_or(false);
        let bd = b["is_dir"].as_bool().unwrap_or(false);
        bd.cmp(&ad).then(a["name"].as_str().unwrap_or("").cmp(b["name"].as_str().unwrap_or("")))
    });
    Ok(json!({ "path": path, "entries": entries }))
}

pub fn read_text(path: &str) -> Result<Value, ExplorerError> {
    let p = sanitize_path(path)?;
    if !p.is_file() {
        return Err(ExplorerError::NotFound);
    }
    let meta = std::fs::metadata(p).map_err(|_| ExplorerError::Read)?;
    if meta.len() > 2 * 1024 * 1024 {
        return Err(ExplorerError::Size);
    }
    let text = std::fs::read_to_string(p).map_err(|_| ExplorerError::Read)?;
    Ok(json!({ "path": path, "text": text }))
}

pub fn inspect_path(path: &str) -> Result<Value, ExplorerError> {
    let p = sanitize_path(path)?;
    if !p.is_file() {
        return Err(ExplorerError::NotFound);
    }
    let meta = std::fs::metadata(p).map_err(|_| ExplorerError::Read)?;
    if meta.len() > 80 * 1024 * 1024 {
        return Err(ExplorerError::Size);
    }
    let name = p.file_name().and_then(|n| n.to_str()).unwrap_or("arquivo");
    let lower = name.to_ascii_lowercase();
    let bytes = std::fs::read(p).map_err(|_| ExplorerError::Read)?;

    if lower.ends_with(".ydr") || lower.ends_with(".ydd") {
        let drawable = parse_ydr(&bytes).map_err(|_| ExplorerError::Read)?;
        let mut triangles = 0u64;
        let mut pieces = 0u32;
        for lod in &drawable.lods {
            for model in &lod.models {
                for geom in &model.geometries {
                    triangles += geom.triangles_count as u64;
                    pieces += 1;
                }
            }
        }
        Ok(json!({
            "kind": if lower.ends_with(".ydd") { "ydd" } else { "ydr" },
            "name": name,
            "triangles": triangles,
            "pieces": pieces,
            "note": "Inspeção básica. Prévia 3D no viewport ainda não está disponível para este formato."
        }))
    } else if lower.ends_with(".ytd") {
        let textures = parse_ytd(&bytes).map_err(|_| ExplorerError::Read)?;
        let names: Vec<String> = textures.iter().map(|t| t.name.clone()).collect();
        Ok(json!({
            "kind": "ytd",
            "name": name,
            "textures": textures.len(),
            "names": names,
            "note": "Dicionário lido. Extração/substituição de texturas individuais ainda não está neste PR."
        }))
    } else if lower.ends_with(".rpf") {
        let file = RpfFile::open(p, None).map_err(|_| ExplorerError::Read)?;
        let mut entries = Vec::new();
        let _ = file.walk(None, &mut |entry_path, data| {
            entries.push(json!({ "path": entry_path, "size": data.len() }));
        });
        Ok(json!({
            "kind": "rpf",
            "name": name,
            "entries": entries,
            "note": "Arquivos listados (apenas RPFs abertos/não criptografados)."
        }))
    } else {
        Err(ExplorerError::Format)
    }
}
