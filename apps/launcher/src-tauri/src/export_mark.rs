//! Marca do plano FREE nas exportações, aplicada pelo núcleo Rust (a interface não escolhe):
//! texturas PNG recebem a marca d'água nos pixels; .ytd vão para o sidecar (ytdmark); fxmanifest,
//! .lua e .meta ganham o cabeçalho "Created with VELLUM Free". Só entende ZIP sem compressão (o que
//! o VELLUM gera); entradas comprimidas passam intactas.

pub const TAG: &str = "Created with VELLUM Free";
const TEXT: &str = "VELLUM · FREE VERSION";

fn crc_table() -> [u32; 256] {
    let mut t = [0u32; 256];
    for (i, slot) in t.iter_mut().enumerate() {
        let mut c = i as u32;
        for _ in 0..8 {
            c = if c & 1 != 0 { 0xEDB8_8320 ^ (c >> 1) } else { c >> 1 };
        }
        *slot = c;
    }
    t
}

pub fn crc32(data: &[u8]) -> u32 {
    let t = crc_table();
    let mut c = 0xFFFF_FFFFu32;
    for b in data {
        c = t[((c ^ *b as u32) & 0xFF) as usize] ^ (c >> 8);
    }
    c ^ 0xFFFF_FFFF
}

pub struct Entry {
    pub name: String,
    pub method: u16,
    pub crc: u32,
    pub size: u32,
    /// Bytes como estão no ZIP (crus se method = 0).
    pub data: Vec<u8>,
}

fn u16_at(b: &[u8], i: usize) -> Option<u16> {
    Some(u16::from_le_bytes(b.get(i..i + 2)?.try_into().ok()?))
}
fn u32_at(b: &[u8], i: usize) -> Option<u32> {
    Some(u32::from_le_bytes(b.get(i..i + 4)?.try_into().ok()?))
}

pub fn is_zip(b: &[u8]) -> bool {
    b.len() >= 22 && b[0..4] == [0x50, 0x4B, 0x03, 0x04]
}

/// Lê pelo diretório central. None = ZIP inválido ou com recursos não suportados (ZIP64, criptografia).
pub fn read_zip(b: &[u8]) -> Option<Vec<Entry>> {
    let min = b.len().saturating_sub(22 + 0xFFFF);
    let eocd = (min..=b.len().checked_sub(22)?).rev().find(|&i| u32_at(b, i) == Some(0x0605_4B50))?;
    let count = u16_at(b, eocd + 10)? as usize;
    let mut p = u32_at(b, eocd + 16)? as usize;
    let mut out = Vec::with_capacity(count);
    for _ in 0..count {
        if u32_at(b, p)? != 0x0201_4B50 {
            return None;
        }
        let flags = u16_at(b, p + 8)?;
        let method = u16_at(b, p + 10)?;
        let crc = u32_at(b, p + 16)?;
        let csize = u32_at(b, p + 20)? as usize;
        let size = u32_at(b, p + 24)?;
        let nlen = u16_at(b, p + 28)? as usize;
        let xlen = u16_at(b, p + 30)? as usize;
        let clen = u16_at(b, p + 32)? as usize;
        let local = u32_at(b, p + 42)? as usize;
        if flags & 1 != 0 || csize == 0xFFFF_FFFF || local == 0xFFFF_FFFF {
            return None;
        }
        let name = String::from_utf8_lossy(b.get(p + 46..p + 46 + nlen)?).into_owned();
        if u32_at(b, local)? != 0x0403_4B50 {
            return None;
        }
        let start = local + 30 + u16_at(b, local + 26)? as usize + u16_at(b, local + 28)? as usize;
        let data = b.get(start..start + csize)?.to_vec();
        out.push(Entry { name, method, crc, size, data });
        p += 46 + nlen + xlen + clen;
    }
    Some(out)
}

pub fn write_zip(entries: &[Entry]) -> Vec<u8> {
    let mut out = Vec::new();
    let mut central = Vec::new();
    for e in entries {
        let name = e.name.as_bytes();
        let offset = out.len() as u32;
        out.extend_from_slice(&0x0403_4B50u32.to_le_bytes());
        out.extend_from_slice(&20u16.to_le_bytes());
        out.extend_from_slice(&0x0800u16.to_le_bytes());
        out.extend_from_slice(&e.method.to_le_bytes());
        out.extend_from_slice(&[0, 0, 0, 0]);
        out.extend_from_slice(&e.crc.to_le_bytes());
        out.extend_from_slice(&(e.data.len() as u32).to_le_bytes());
        out.extend_from_slice(&e.size.to_le_bytes());
        out.extend_from_slice(&(name.len() as u16).to_le_bytes());
        out.extend_from_slice(&0u16.to_le_bytes());
        out.extend_from_slice(name);
        out.extend_from_slice(&e.data);

        central.extend_from_slice(&0x0201_4B50u32.to_le_bytes());
        central.extend_from_slice(&20u16.to_le_bytes());
        central.extend_from_slice(&20u16.to_le_bytes());
        central.extend_from_slice(&0x0800u16.to_le_bytes());
        central.extend_from_slice(&e.method.to_le_bytes());
        central.extend_from_slice(&[0, 0, 0, 0]);
        central.extend_from_slice(&e.crc.to_le_bytes());
        central.extend_from_slice(&(e.data.len() as u32).to_le_bytes());
        central.extend_from_slice(&e.size.to_le_bytes());
        central.extend_from_slice(&(name.len() as u16).to_le_bytes());
        central.extend_from_slice(&[0u8; 12]);
        central.extend_from_slice(&offset.to_le_bytes());
        central.extend_from_slice(name);
    }
    let cen_off = out.len() as u32;
    let cen_len = central.len() as u32;
    out.extend_from_slice(&central);
    out.extend_from_slice(&0x0605_4B50u32.to_le_bytes());
    out.extend_from_slice(&[0, 0, 0, 0]);
    out.extend_from_slice(&(entries.len() as u16).to_le_bytes());
    out.extend_from_slice(&(entries.len() as u16).to_le_bytes());
    out.extend_from_slice(&cen_len.to_le_bytes());
    out.extend_from_slice(&cen_off.to_le_bytes());
    out.extend_from_slice(&0u16.to_le_bytes());
    out
}

/// Cabeçalho do VELLUM Free em manifestos, scripts e metas. None = não é texto marcável ou já marcado.
pub fn stamp_text(name: &str, data: &[u8]) -> Option<Vec<u8>> {
    let lower = name.to_ascii_lowercase();
    let text = std::str::from_utf8(data).ok()?;
    if text.get(..text.len().min(600)).is_some_and(|h| h.contains(TAG)) {
        return None;
    }
    if lower.ends_with(".lua") {
        let mut s = format!("-- {TAG} · vellum free version (remova com uma KEY PRO)\n");
        if lower.ends_with("fxmanifest.lua") {
            s.push_str(&format!("author '{TAG}'\n"));
        }
        s.push_str(text);
        return Some(s.into_bytes());
    }
    if lower.ends_with(".meta") || lower.ends_with(".xml") {
        let comment = format!("<!-- {TAG} -->\n");
        let trimmed = text.trim_start_matches('\u{feff}');
        if trimmed.starts_with("<?xml") {
            let end = trimmed.find("?>").map(|i| i + 2)?;
            return Some(format!("{}\n{}{}", &trimmed[..end], comment, trimmed[end..].trim_start_matches(['\r', '\n'])).into_bytes());
        }
        return Some(format!("{comment}{trimmed}").into_bytes());
    }
    None
}

fn glyph(c: char) -> [&'static str; 7] {
    match c {
        'V' => ["10001", "10001", "10001", "10001", "10001", "01010", "00100"],
        'E' => ["11111", "10000", "10000", "11110", "10000", "10000", "11111"],
        'L' => ["10000", "10000", "10000", "10000", "10000", "10000", "11111"],
        'U' => ["10001", "10001", "10001", "10001", "10001", "10001", "01110"],
        'M' => ["10001", "11011", "10101", "10101", "10001", "10001", "10001"],
        'F' => ["11111", "10000", "10000", "11110", "10000", "10000", "10000"],
        'R' => ["11110", "10001", "10001", "11110", "10100", "10010", "10001"],
        'S' => ["01111", "10000", "10000", "01110", "00001", "00001", "11110"],
        'I' => ["01110", "00100", "00100", "00100", "00100", "00100", "01110"],
        'O' => ["01110", "10001", "10001", "10001", "10001", "10001", "01110"],
        'N' => ["10001", "11001", "10101", "10011", "10001", "10001", "10001"],
        '·' => ["00000", "00000", "00000", "00100", "00000", "00000", "00000"],
        _ => ["00000"; 7],
    }
}

fn bit(chars: &[char], gx: i64, gy: i64) -> bool {
    if gx < 0 || !(0..7).contains(&gy) {
        return false;
    }
    let (ci, col) = ((gx / 6) as usize, (gx % 6) as usize);
    if ci >= chars.len() || col == 5 {
        return false;
    }
    glyph(chars[ci])[gy as usize].as_bytes()[col] == b'1'
}

fn blend(px: &mut [u8], i: usize, c: [u8; 3], a: f32) {
    for k in 0..3 {
        px[i + k] = (px[i + k] as f32 * (1.0 - a) + c[k] as f32 * a) as u8;
    }
}

/// Mesmo desenho do sidecar (Watermark.cs): diagonal discreta + faixa legível no canto. Alfa intacto.
pub fn stamp_rgba(px: &mut [u8], w: usize, h: usize) {
    if w < 16 || h < 16 || px.len() < w * h * 4 {
        return;
    }
    let chars: Vec<char> = TEXT.chars().collect();
    let text_w = (chars.len() * 6) as f32;
    let s = (w as f32 / 3.0 / text_w).max(1.0);
    let (cos, sin) = ((-0.52f32).cos(), (-0.52f32).sin());
    let (pu, pv) = ((text_w + 12.0) * s, 7.0 * s * 5.0);
    for y in 0..h {
        for x in 0..w {
            let (fx, fy) = (x as f32, y as f32);
            let u = fx * cos - fy * sin;
            let v = fx * sin + fy * cos;
            let lu = u.rem_euclid(pu);
            let lv = v.rem_euclid(pv);
            if bit(&chars, (lu / s) as i64, (lv / s) as i64) {
                blend(px, (y * w + x) * 4, [236, 211, 181], 0.22);
            }
        }
    }
    let bs = (w / 2 / (chars.len() * 6)).max(1);
    let (bw, bh) = (chars.len() * 6 * bs + 4 * bs, 7 * bs + 4 * bs);
    let (x0, y0) = (bs * 2, h.saturating_sub(bh + bs * 2));
    for y in 0..bh.min(h - y0) {
        for x in 0..bw.min(w.saturating_sub(x0)) {
            let i = ((y0 + y) * w + x0 + x) * 4;
            let on = x >= 2 * bs && y >= 2 * bs && bit(&chars, ((x - 2 * bs) / bs) as i64, ((y - 2 * bs) / bs) as i64);
            if on {
                blend(px, i, [236, 211, 181], 0.95);
            } else {
                blend(px, i, [0, 0, 0], 0.55);
            }
        }
    }
}

pub fn stamp_png(png: &[u8]) -> Option<Vec<u8>> {
    let img = image::load_from_memory_with_format(png, image::ImageFormat::Png).ok()?;
    let mut rgba = img.to_rgba8();
    let (w, h) = (rgba.width() as usize, rgba.height() as usize);
    stamp_rgba(&mut rgba, w, h);
    let mut out = std::io::Cursor::new(Vec::new());
    rgba.write_to(&mut out, image::ImageFormat::Png).ok()?;
    Some(out.into_inner())
}

/// Marca tudo o que der num export do plano FREE. `ytd` carimba um .ytd (sidecar).
pub fn mark_export(name: &str, bytes: &[u8], ytd: &dyn Fn(&[u8]) -> Option<Vec<u8>>) -> Vec<u8> {
    let lower = name.to_ascii_lowercase();
    if lower.ends_with(".png") {
        return stamp_png(bytes).unwrap_or_else(|| bytes.to_vec());
    }
    if lower.ends_with(".ytd") {
        return ytd(bytes).unwrap_or_else(|| bytes.to_vec());
    }
    if !is_zip(bytes) {
        return bytes.to_vec();
    }
    let Some(mut entries) = read_zip(bytes) else { return bytes.to_vec() };
    for e in entries.iter_mut().filter(|e| e.method == 0) {
        let n = e.name.to_ascii_lowercase();
        let new = if n.ends_with(".png") {
            stamp_png(&e.data)
        } else if n.ends_with(".ytd") {
            ytd(&e.data)
        } else {
            stamp_text(&e.name, &e.data)
        };
        if let Some(d) = new {
            e.crc = crc32(&d);
            e.size = d.len() as u32;
            e.data = d;
        }
    }
    // Assinatura também como arquivo, para quem abrir o pacote.
    if !entries.iter().any(|e| e.name.ends_with("VELLUM_FREE.txt")) {
        let root = entries.first().and_then(|e| e.name.split_once('/').map(|(r, _)| format!("{r}/"))).unwrap_or_default();
        let d = format!("{TAG}.\nExportado no plano FREE do VELLUM. Ative uma KEY PRO para exportar sem marca d'água.\n").into_bytes();
        entries.push(Entry { name: format!("{root}VELLUM_FREE.txt"), method: 0, crc: crc32(&d), size: d.len() as u32, data: d });
    }
    write_zip(&entries)
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn crc_conhecido() {
        assert_eq!(crc32(b"123456789"), 0xCBF4_3926);
    }

    #[test]
    fn zip_ida_e_volta_com_cabecalho() {
        let d1 = b"fx_version 'cerulean'\n".to_vec();
        let d2 = b"<?xml version=\"1.0\"?>\n<CHandlingDataMgr/>".to_vec();
        let z = write_zip(&[
            Entry { name: "car/fxmanifest.lua".into(), method: 0, crc: crc32(&d1), size: d1.len() as u32, data: d1 },
            Entry { name: "car/data/handling.meta".into(), method: 0, crc: crc32(&d2), size: d2.len() as u32, data: d2 },
        ]);
        let out = mark_export("car.zip", &z, &|_| None);
        let e = read_zip(&out).expect("zip válido");
        assert_eq!(e.len(), 3);
        let fx = String::from_utf8(e[0].data.clone()).unwrap();
        assert!(fx.starts_with("-- Created with VELLUM Free") && fx.contains("author 'Created with VELLUM Free'"));
        let meta = String::from_utf8(e[1].data.clone()).unwrap();
        assert!(meta.starts_with("<?xml version=\"1.0\"?>\n<!-- Created with VELLUM Free -->"));
        assert_eq!(e[1].crc, crc32(&e[1].data));
        assert_eq!(e[2].name, "car/VELLUM_FREE.txt");
        // Marcar de novo não duplica.
        let again = read_zip(&mark_export("car.zip", &out, &|_| None)).unwrap();
        assert_eq!(again[0].data, e[0].data);
        assert_eq!(again.len(), 3);
    }

    #[test]
    fn marca_nos_pixels() {
        let mut px = vec![40u8; 512 * 512 * 4];
        stamp_rgba(&mut px, 512, 512);
        assert!(px.chunks(4).any(|p| p[0] > 100), "desenhou a marca");
        assert!(px.chunks(4).all(|p| p[3] == 40), "alfa intacto");
    }
}
