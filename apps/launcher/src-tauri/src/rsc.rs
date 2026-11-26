//! Leitura e gravação de arquivos RSC7 (.ydr / .ytd) com rage-formats.
//! Gravação de .ytd: PNG → DDS (BC3/DXT5) com mipmaps → .ytd.

use image::ImageFormat;
use rage_formats::{encode_texture, parse_ydr, parse_ytd, serialize_ytd, EncodeFormat};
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
    #[error("não foi possível gravar o .ytd")]
    Write,
}

impl From<RscError> for crate::ApiError {
    fn from(e: RscError) -> Self {
        crate::ApiError::local(match e {
            RscError::Size => "rsc_tamanho",
            RscError::Format => "rsc_formato",
            RscError::Parse => "rsc_parse",
            RscError::Write => "rsc_write",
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
            "note": "Leitura básica ok."
        }))
    } else if lower.ends_with(".ytd") {
        let textures = parse_ytd(bytes).map_err(|_| RscError::Parse)?;
        Ok(json!({
            "kind": "ytd",
            "name": name,
            "textures": textures.len(),
            "note": "Dicionário de texturas lido."
        }))
    } else {
        Err(RscError::Format)
    }
}

/// Constrói um .ytd (RSC7) a partir de uma ou mais texturas PNG.
/// Cada PNG é convertido para DDS BC3 (DXT5) com a cadeia completa de mipmaps.
pub fn build_ytd_from_pngs(textures: &[(&str, &[u8])]) -> Result<Vec<u8>, RscError> {
    if textures.is_empty() || textures.len() > 64 {
        return Err(RscError::Size);
    }
    let mut ytd_textures = Vec::with_capacity(textures.len());
    for (name, png) in textures {
        if png.is_empty() || png.len() > 16 * 1024 * 1024 {
            return Err(RscError::Size);
        }
        let img = image::load_from_memory_with_format(png, ImageFormat::Png)
            .map_err(|_| RscError::Parse)?;
        let rgba = img.to_rgba8();
        let (w, h) = rgba.dimensions();
        if w == 0 || h == 0 || w > 4096 || h > 4096 {
            return Err(RscError::Size);
        }
        // BC3/DXT5 exige múltiplos de 4.
        let tw = (w + 3) & !3;
        let th = (h + 3) & !3;
        let rgba_bytes: Vec<u8> = if tw == w && th == h {
            rgba.into_raw()
        } else {
            image::imageops::resize(&rgba, tw, th, image::imageops::FilterType::Lanczos3).into_raw()
        };
        let tex = encode_texture(name, &rgba_bytes, tw, th, EncodeFormat::Dxt5, None)
            .map_err(|_| RscError::Write)?;
        ytd_textures.push(tex);
    }
    serialize_ytd(&ytd_textures).map_err(|_| RscError::Write)
}
