//! Inspeção básica de arquivos RSC7 (.ydr / .ytd) usando rage-formats.
//! Não carrega no viewport 3D ainda — só devolve estatísticas reais.

use rage_formats::{parse_ydr, parse_ytd};
use serde_json::{json, Value};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum RscError {
    #[error("arquivo vazio ou grande demais")]
    Size,
    #[error("formato não suportado")]
    Format,
    #[error("não foi possível ler o arquivo")]
    Parse,
}

impl From<RscError> for crate::ApiError {
    fn from(e: RscError) -> Self {
        crate::ApiError::local(match e {
            RscError::Size => "rsc_tamanho",
            RscError::Format => "rsc_formato",
            RscError::Parse => "rsc_parse",
        })
    }
}

pub fn inspect(bytes: &[u8], name: &str) -> Result<Value, RscError> {
    if bytes.is_empty() || bytes.len() > 80 * 1024 * 1024 {
        return Err(RscError::Size);
    }
    let lower = name.to_ascii_lowercase();
    if lower.ends_with(".ydr") {
        let drawable = parse_ydr(bytes).map_err(|_| RscError::Parse)?;
        let mut triangles = 0u64;
        let mut pieces = 0u32;
        let mut materials = 0u32;
        if let Some(sg) = &drawable.shader_group {
            materials = sg.shaders.len() as u32;
        }
        for lod in &drawable.lods {
            for model in &lod.models {
                for geom in &model.geometries {
                    triangles += geom.triangles_count as u64;
                    pieces += 1;
                }
            }
        }
        Ok(json!({
            "kind": "ydr",
            "name": name,
            "triangles": triangles,
            "materials": materials,
            "pieces": pieces,
            "note": "Leitura básica ok. Visualização 3D completa e gravação ainda em desenvolvimento."
        }))
    } else if lower.ends_with(".ytd") {
        let textures = parse_ytd(bytes).map_err(|_| RscError::Parse)?;
        Ok(json!({
            "kind": "ytd",
            "name": name,
            "textures": textures.len(),
            "note": "Dicionário de texturas lido. Visualização e edição ainda em desenvolvimento."
        }))
    } else {
        Err(RscError::Format)
    }
}
