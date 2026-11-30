//! Conversão de .ydr/.ydd para glb (para o Stage) e gravação de .ytd com DDS BC3.

use image::ImageFormat;
use rage_formats::{encode_texture, parse_ytd, serialize_ytd, EncodeFormat, YtdTexture};
use rage_render::convert_to_gltf;
use serde_json::{json, Value};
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
    if let Some(bytes) = ytd {
        if bytes.len() > 80 * 1024 * 1024 {
            return Err(RageError::Size);
        }
        if !bytes.is_empty() {
            parse_ytd(bytes).map_err(|_| RageError::Parse)?;
        }
    }
    let unified = convert_to_gltf(ydr, ytd.unwrap_or_default()).map_err(|_| RageError::Parse)?;
    if unified.len() > 256 * 1024 * 1024 {
        return Err(RageError::Size);
    }
    unified_to_glb(&unified)
}

fn unified_to_glb(unified: &[u8]) -> Result<Vec<u8>, RageError> {
    let root: Value = serde_json::from_slice(unified).map_err(|_| RageError::Glb)?;
    let drawables = root
        .get("drawables")
        .and_then(Value::as_array)
        .ok_or(RageError::Glb)?;
    let mut binary = Vec::new();
    let mut buffer_views = Vec::new();
    let mut accessors = Vec::new();
    let mut meshes = Vec::new();
    let mut nodes = Vec::new();

    for (drawable_index, drawable) in drawables.iter().enumerate() {
        let Some(parts) = drawable.get("meshes").and_then(Value::as_array) else {
            return Err(RageError::Glb);
        };
        let mut primitives = Vec::new();

        for part in parts {
            let positions = float_array(part.get("positions"))?;
            if positions.is_empty() || positions.len() % 3 != 0 {
                return Err(RageError::Glb);
            }
            let vertex_count = positions.len() / 3;
            let mut min = [f32::INFINITY; 3];
            let mut max = [f32::NEG_INFINITY; 3];
            for position in positions.chunks_exact(3) {
                for axis in 0..3 {
                    min[axis] = min[axis].min(position[axis]);
                    max[axis] = max[axis].max(position[axis]);
                }
            }
            let position_accessor = append_f32_accessor(
                &positions,
                3,
                "VEC3",
                Some((min.to_vec(), max.to_vec())),
                &mut binary,
                &mut buffer_views,
                &mut accessors,
            )?;
            let mut attributes = json!({ "POSITION": position_accessor });

            if let Some(value) = part.get("normals") {
                let values = float_array(Some(value))?;
                if values.len() != vertex_count * 3 {
                    return Err(RageError::Glb);
                }
                let accessor = append_f32_accessor(
                    &values,
                    3,
                    "VEC3",
                    None,
                    &mut binary,
                    &mut buffer_views,
                    &mut accessors,
                )?;
                attributes["NORMAL"] = json!(accessor);
            }
            if let Some(value) = part.get("uvs") {
                let values = float_array(Some(value))?;
                if values.len() != vertex_count * 2 {
                    return Err(RageError::Glb);
                }
                let accessor = append_f32_accessor(
                    &values,
                    2,
                    "VEC2",
                    None,
                    &mut binary,
                    &mut buffer_views,
                    &mut accessors,
                )?;
                attributes["TEXCOORD_0"] = json!(accessor);
            }
            if let Some(value) = part.get("colors") {
                let mut values = float_array(Some(value))?;
                if values.len() != vertex_count * 4 {
                    return Err(RageError::Glb);
                }
                for color in &mut values {
                    if !(0.0..=255.0).contains(color) {
                        return Err(RageError::Glb);
                    }
                    *color /= 255.0;
                }
                let accessor = append_f32_accessor(
                    &values,
                    4,
                    "VEC4",
                    None,
                    &mut binary,
                    &mut buffer_views,
                    &mut accessors,
                )?;
                attributes["COLOR_0"] = json!(accessor);
            }

            let indices = part
                .get("indices")
                .and_then(Value::as_array)
                .ok_or(RageError::Glb)?
                .iter()
                .map(|value| {
                    value
                        .as_u64()
                        .and_then(|index| u32::try_from(index).ok())
                        .filter(|index| (*index as usize) < vertex_count)
                        .ok_or(RageError::Glb)
                })
                .collect::<Result<Vec<_>, _>>()?;
            if indices.is_empty() || indices.len() % 3 != 0 {
                return Err(RageError::Glb);
            }
            let index_accessor =
                append_u32_accessor(&indices, &mut binary, &mut buffer_views, &mut accessors)?;
            primitives.push(json!({
                "attributes": attributes,
                "indices": index_accessor,
                "mode": 4
            }));
        }

        if !primitives.is_empty() {
            let name = drawable
                .get("name")
                .and_then(Value::as_str)
                .map(str::to_owned)
                .unwrap_or_else(|| format!("drawable_{drawable_index}"));
            let mesh_index = meshes.len();
            meshes.push(json!({ "name": name, "primitives": primitives }));
            nodes.push(json!({ "name": name, "mesh": mesh_index }));
        }
    }

    if nodes.is_empty() {
        return Err(RageError::Glb);
    }
    let byte_length = u32::try_from(binary.len()).map_err(|_| RageError::Size)?;
    let document = json!({
        "asset": { "version": "2.0", "generator": "VELLUM Launcher" },
        "scene": 0,
        "scenes": [{ "nodes": (0..nodes.len()).collect::<Vec<_>>() }],
        "nodes": nodes,
        "meshes": meshes,
        "buffers": [{ "byteLength": byte_length }],
        "bufferViews": buffer_views,
        "accessors": accessors
    });
    let mut json_chunk = serde_json::to_vec(&document).map_err(|_| RageError::Glb)?;
    while json_chunk.len() % 4 != 0 {
        json_chunk.push(b' ');
    }
    while binary.len() % 4 != 0 {
        binary.push(0);
    }
    let total_length = 12usize
        .checked_add(8 + json_chunk.len())
        .and_then(|length| length.checked_add(8 + binary.len()))
        .and_then(|length| u32::try_from(length).ok())
        .ok_or(RageError::Size)?;

    let mut glb = Vec::with_capacity(total_length as usize);
    glb.extend_from_slice(&0x4654_6C67u32.to_le_bytes());
    glb.extend_from_slice(&2u32.to_le_bytes());
    glb.extend_from_slice(&total_length.to_le_bytes());
    glb.extend_from_slice(&(json_chunk.len() as u32).to_le_bytes());
    glb.extend_from_slice(&0x4E4F_534Au32.to_le_bytes());
    glb.extend_from_slice(&json_chunk);
    glb.extend_from_slice(&(binary.len() as u32).to_le_bytes());
    glb.extend_from_slice(&0x004E_4942u32.to_le_bytes());
    glb.extend_from_slice(&binary);
    Ok(glb)
}

fn float_array(value: Option<&Value>) -> Result<Vec<f32>, RageError> {
    value
        .and_then(Value::as_array)
        .ok_or(RageError::Glb)?
        .iter()
        .map(|value| {
            let number = value.as_f64().ok_or(RageError::Glb)? as f32;
            number.is_finite().then_some(number).ok_or(RageError::Glb)
        })
        .collect()
}

fn append_f32_accessor(
    values: &[f32],
    components: usize,
    accessor_type: &str,
    bounds: Option<(Vec<f32>, Vec<f32>)>,
    binary: &mut Vec<u8>,
    buffer_views: &mut Vec<Value>,
    accessors: &mut Vec<Value>,
) -> Result<usize, RageError> {
    if values.is_empty() || values.len() % components != 0 {
        return Err(RageError::Glb);
    }
    let offset = append_bytes(
        values
            .iter()
            .flat_map(|value| value.to_le_bytes())
            .collect(),
        34962,
        binary,
        buffer_views,
    )?;
    let mut accessor = json!({
        "bufferView": offset,
        "componentType": 5126,
        "count": values.len() / components,
        "type": accessor_type
    });
    if let Some((min, max)) = bounds {
        accessor["min"] = json!(min);
        accessor["max"] = json!(max);
    }
    let index = accessors.len();
    accessors.push(accessor);
    Ok(index)
}

fn append_u32_accessor(
    values: &[u32],
    binary: &mut Vec<u8>,
    buffer_views: &mut Vec<Value>,
    accessors: &mut Vec<Value>,
) -> Result<usize, RageError> {
    let offset = append_bytes(
        values
            .iter()
            .flat_map(|value| value.to_le_bytes())
            .collect(),
        34963,
        binary,
        buffer_views,
    )?;
    let index = accessors.len();
    accessors.push(json!({
        "bufferView": offset,
        "componentType": 5125,
        "count": values.len(),
        "type": "SCALAR"
    }));
    Ok(index)
}

fn append_bytes(
    bytes: Vec<u8>,
    target: u32,
    binary: &mut Vec<u8>,
    buffer_views: &mut Vec<Value>,
) -> Result<usize, RageError> {
    while binary.len() % 4 != 0 {
        binary.push(0);
    }
    let byte_offset = u32::try_from(binary.len()).map_err(|_| RageError::Size)?;
    let byte_length = u32::try_from(bytes.len()).map_err(|_| RageError::Size)?;
    let index = buffer_views.len();
    buffer_views.push(json!({
        "buffer": 0,
        "byteOffset": byte_offset,
        "byteLength": byte_length,
        "target": target
    }));
    binary.extend_from_slice(&bytes);
    Ok(index)
}

/// Constrói um .ytd a partir de PNGs (DDS BC3 com mipmaps, lados em potência de dois).
pub fn build_ytd_from_pngs(textures: &[(&str, &[u8])]) -> Result<Vec<u8>, RageError> {
    if textures.is_empty() || textures.len() > 32 {
        return Err(RageError::Size);
    }
    let mut ytd_textures = Vec::with_capacity(textures.len());
    for (name, png) in textures {
        if png.is_empty() || png.len() > 12 * 1024 * 1024 {
            return Err(RageError::Size);
        }
        let img = image::load_from_memory_with_format(png, ImageFormat::Png)
            .map_err(|_| RageError::Parse)?;
        let rgba = img.to_rgba8();
        let (w, h) = rgba.dimensions();
        if w == 0 || h == 0 || w > 4096 || h > 4096 {
            return Err(RageError::Size);
        }
        // Potência de dois (o GTA espera isso em tatuagens/roupas; sem ela a textura some ou fica sem mips).
        let tw = w.next_power_of_two().min(4096);
        let th = h.next_power_of_two().min(4096);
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

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn unified_geometry_becomes_a_valid_glb() {
        let unified = br#"{
            "drawables": [{
                "name": "test",
                "meshes": [{
                    "positions": [0, 0, 0, 1, 0, 0, 0, 1, 0],
                    "normals": [0, 0, 1, 0, 0, 1, 0, 0, 1],
                    "uvs": [0, 0, 1, 0, 0, 1],
                    "colors": [255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255, 255],
                    "indices": [0, 1, 2]
                }]
            }]
        }"#;

        let glb = unified_to_glb(unified).expect("GLB should be generated");
        assert_eq!(&glb[..4], b"glTF");
        assert_eq!(u32::from_le_bytes(glb[4..8].try_into().unwrap()), 2);
        assert_eq!(
            u32::from_le_bytes(glb[8..12].try_into().unwrap()) as usize,
            glb.len()
        );
        let json_length = u32::from_le_bytes(glb[12..16].try_into().unwrap()) as usize;
        let document: Value = serde_json::from_slice(&glb[20..20 + json_length]).unwrap();
        assert_eq!(
            document["meshes"][0]["primitives"][0]["attributes"]["POSITION"],
            0
        );
        assert_eq!(document["meshes"][0]["primitives"][0]["indices"], 4);
    }
}
