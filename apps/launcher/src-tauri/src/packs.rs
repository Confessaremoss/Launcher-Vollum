//! Classificação da exportação pelo conteúdo (fail-closed): a interface diz a ação, mas um resource
//! FiveM com armas ou com .ytyp de pelúcia é recurso PRO mesmo que chegue como "raw", "project",
//! "cloth", "texture" ou "handling" (ações que o FREE pode usar).

use crate::export_mark;

/// Ações que o FREE pode usar: só estas são reclassificadas pelo conteúdo.
const FREE_TIER: &[&str] = &["raw", "project", "cloth", "texture", "handling"];

/// Ações novas que são PRO aqui no núcleo, diga o servidor o que disser (inclusive se a API ainda
/// não conhecer a ação e não mandar o custo dela).
pub const PRO_ONLY: &[&str] = &["weapon_pack", "plush_pack"];

fn count(hay: &[u8], needle: &[u8]) -> usize {
    if needle.is_empty() || hay.len() < needle.len() {
        return 0;
    }
    hay.windows(needle.len()).filter(|w| *w == needle).count()
}

/// Ação efetiva da exportação. Nunca rebaixa: só sobe uma ação do FREE para a ação PRO do conteúdo.
pub fn effective_action(bytes: &[u8], claimed: &str) -> String {
    if !FREE_TIER.contains(&claimed) || !export_mark::is_zip(bytes) {
        return claimed.to_string();
    }
    let Some(entries) = export_mark::read_zip(bytes) else {
        return claimed.to_string();
    };
    let lower: Vec<String> = entries.iter().map(|e| e.name.to_ascii_lowercase()).collect();
    let manifests = lower.iter().filter(|n| n.ends_with("fxmanifest.lua") || n.ends_with("__resource.lua")).count();
    if manifests == 0 {
        return claimed.to_string();
    }
    // Conteúdo que não dá para ler (comprimido) num resource: não arrisca liberar.
    let opaque = entries.iter().zip(&lower).any(|(e, n)| e.method != 0 && (n.ends_with(".meta") || n.ends_with(".ytyp") || n.ends_with(".lua")));
    if opaque {
        return "weapon_pack".into();
    }
    let weapons: usize = entries
        .iter()
        .zip(&lower)
        .filter(|(_, n)| n.ends_with(".meta"))
        .map(|(e, _)| count(&e.data, b"type=\"CWeaponInfo\""))
        .sum();
    if weapons >= 2 || (weapons >= 1 && manifests >= 2) {
        return "weapon_pack".into();
    }
    if weapons == 1 {
        return "weapon".into();
    }
    let ytyp = lower.iter().any(|n| n.ends_with(".ytyp"));
    let other_kind = lower.iter().any(|n| n.ends_with(".yft") || n.ends_with(".ymt"));
    if ytyp && !other_kind {
        return "plush_pack".into();
    }
    claimed.to_string()
}

#[cfg(test)]
mod tests {
    use super::*;
    use crate::export_mark::{crc32, write_zip, Entry};

    fn zip(files: &[(&str, &[u8])]) -> Vec<u8> {
        let e: Vec<Entry> = files
            .iter()
            .map(|(n, d)| Entry { name: (*n).into(), method: 0, crc: crc32(d), size: d.len() as u32, data: d.to_vec() })
            .collect();
        write_zip(&e)
    }

    const W: &[u8] = b"<CWeaponInfoBlob><Infos><Item><Infos><Item type=\"CWeaponInfo\"><Name>WEAPON_A</Name></Item></Infos></Item></Infos></CWeaponInfoBlob>";
    const W2: &[u8] = b"<Item type=\"CWeaponInfo\"><Name>WEAPON_A</Name></Item><Item type=\"CWeaponInfo\"><Name>WEAPON_B</Name></Item>";

    #[test]
    fn pack_de_armas_como_raw_vira_weapon_pack() {
        let z = zip(&[("p/fxmanifest.lua", b"fx_version 'cerulean'"), ("p/metas/weapons.meta", W2)]);
        assert_eq!(effective_action(&z, "raw"), "weapon_pack");
        assert_eq!(effective_action(&z, "project"), "weapon_pack");
    }

    #[test]
    fn uma_arma_como_handling_vira_weapon() {
        let z = zip(&[("p/fxmanifest.lua", b"fx_version 'cerulean'"), ("p/meta/weapons.meta", W)]);
        assert_eq!(effective_action(&z, "handling"), "weapon");
    }

    #[test]
    fn pelucia_como_cloth_vira_plush_pack() {
        let z = zip(&[("p/fxmanifest.lua", b"data_file 'DLC_ITYP_REQUEST' 'stream/a.ytyp'"), ("p/stream/a.ytyp", b"RSC7....")]);
        assert_eq!(effective_action(&z, "cloth"), "plush_pack");
    }

    #[test]
    fn nao_mexe_em_acao_pro_nem_em_roupa_nem_em_arquivo_solto() {
        let z = zip(&[("p/fxmanifest.lua", b"fx_version 'cerulean'"), ("p/metas/weapons.meta", W2)]);
        assert_eq!(effective_action(&z, "weapon"), "weapon");
        let cloth = zip(&[("c/fxmanifest.lua", b"fx_version 'cerulean'"), ("c/stream/mp_m_freemode_01_x.ymt", b"RSC7")]);
        assert_eq!(effective_action(&cloth, "cloth"), "cloth");
        assert_eq!(effective_action(b"RSC7 qualquer coisa solta", "raw"), "raw");
        let sem_manifest = zip(&[("weapons.meta", W2)]);
        assert_eq!(effective_action(&sem_manifest, "raw"), "raw");
    }
}
