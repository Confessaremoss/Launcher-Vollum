//! Conversão de .ydr/.ydd para glb (para o Stage) e gravação de .ytd com DDS BC3.

use image::ImageFormat;
use rage_formats::{encode_texture, parse_ydr, parse_ytd, serialize_ytd, EncodeFormat, YtdTexture};
use rage_render::{export_glb, GlbOptions, RenderPart, TextureSet};
use thiserror::Error;

#[derive(Debug, Error)]
pub enum RageError {
    #[error("arquivo inválido ou grande demais")]
    Size,
    #[error("não foi possível ler o modelo")]
    Parse,
    #[error("não foi possível gerar o glb")]
    Glb,
    #[error("não foi possível gravar o .ytd")]
    Write,
}

impl From<RageError> for crate::ApiError {
    fn from(e: RageError) -> Self {
        crate::ApiError::local(match e {
            RageError::Size => "rage_tamanho",
            RageError::Parse => "rage_parse",
            RageError::Glb => "rage_glb",
            RageError::Write => "rage_write",
        })
    }
}

/// Converte um .ydr (e opcionalmente um .ytd) em um .glb que o Stage já carrega.
pub fn ydr_to_glb(ydr: &[u8], ytd: Option<&[u8]>) -> Result<Vec<u8>, RageError> {
    if ydr.is_empty() || ydr.len() > 80 * 1024 * 1024 {
        return Err(RageError::Size);
    }
    let drawable = parse_ydr(ydr).map_err(|_| RageError::Parse)?;
    let mut tex = TextureSet::new();
    if let Some(bytes) = ytd {
        if !bytes.is_empty() && bytes.len() <= 80 * 1024 * 1024 {
            if let Ok(textures) = parse_ytd(bytes) {
                let _ = tex.push_layer(&textures);
            }
        }
    }
    let part = RenderPart::new(&drawable);
    let (glb, _report) = export_glb(&[part], &tex, &GlbOptions::default()).map_err(|_| RageError::Glb)?;
    Ok(glb)
}

/// Constrói um .ytd a partir de PNGs (DDS BC3 com mipmaps).
pub fn build_ytd_from_pngs(textures: &[(&str, &[u8])]) -> Result<Vec<u8>, RageError> {
    if textures.is_empty() || textures.len() > 32 {
        return Err(RageError::Size);
    }
    let mut ytd_textures = Vec::with_capacity(textures.len());
    for (name, png) in textures {
        if png.is_empty() || png.len() > 12 * 1024 * 1024 {
            return Err(RageError::Size);
        }
        let img = image::load_from_memory_with_format(png, ImageFormat::Png).map_err(|_| RageError::Parse)?;
        let rgba = img.to_rgba8();
        let (w, h) = rgba.dimensions();
        if w == 0 || h == 0 || w > 4096 || h > 4096 {
            return Err(RageError::Size);
        }
        let tw = (w + 3) & !3;
        let th = (h + 3) & !3;
        let rgba_bytes: Vec<u8> = if tw == w && th == h {
            rgba.into_raw()
        } else {
            image::imageops::resize(&rgba, tw, th, image::imageops::FilterType::Lanczos3).into_raw()
        };
        let tex: YtdTexture = encode_texture(name, &rgba_bytes, tw, th, EncodeFormat::Bc3, None)
            .map_err(|_| RageError::Write)?;
        ytd_textures.push(tex);
    }
    serialize_ytd(&ytd_textures).map_err(|_| RageError::Write)
}
