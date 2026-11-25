//! Regras puras (sem dependências) do login pelo navegador. Testáveis com `cargo test`.

/// Lê a primeira linha de uma requisição HTTP recebida no loopback e devolve o token de aprovação,
/// se for exatamente `GET /callback?token=vlc_… HTTP/1.x`. Qualquer outra coisa é ignorada.
pub fn parse_callback(head: &str) -> Option<String> {
    let line = head.lines().next()?;
    let mut parts = line.split(' ');
    let (method, target, version) = (parts.next()?, parts.next()?, parts.next()?);
    if method != "GET" || !version.starts_with("HTTP/1.") || parts.next().is_some() {
        return None;
    }
    let query = target.strip_prefix("/callback?")?;
    let token = query.strip_prefix("token=")?;
    if token.len() < 24 || token.len() > 104 || !token.starts_with("vlc_") {
        return None;
    }
    if !token[4..].bytes().all(|b| b.is_ascii_alphanumeric() || b == b'-' || b == b'_') {
        return None;
    }
    Some(token.to_string())
}

/// Origem (esquema://host[:porta]) de uma URL http(s), sem usuário/senha. None se não der para confiar.
fn origin(url: &str) -> Option<(&str, &str)> {
    let (scheme, rest) = url.split_once("://")?;
    if scheme != "https" && scheme != "http" {
        return None;
    }
    let end = rest.find(['/', '?', '#']).unwrap_or(rest.len());
    let authority = &rest[..end];
    if authority.is_empty() || authority.contains('@') || authority.contains('\\') {
        return None;
    }
    let path = &rest[end..];
    if !(path.is_empty() || path.starts_with('/')) {
        return None;
    }
    Some((scheme, authority))
}

/// true só se `url` é do mesmo site (mesmo esquema, host e porta) que `site`.
pub fn same_site(site: &str, url: &str) -> bool {
    match (origin(site), origin(url)) {
        (Some(a), Some(b)) => a.0 == b.0 && a.1.eq_ignore_ascii_case(b.1),
        _ => false,
    }
}

/// O Launcher só aceita servidores https; http apenas em 127.0.0.1/localhost (modo de teste local).
pub fn is_allowed_base(url: &str) -> bool {
    match origin(url) {
        Some(("https", _)) => true,
        Some(("http", host)) => {
            let h = host.rsplit_once(':').map(|(h, _)| h).unwrap_or(host);
            h == "127.0.0.1" || h == "localhost"
        }
        _ => false,
    }
}

pub fn is_local_test(url: &str) -> bool {
    url.starts_with("http://")
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn callback_valido() {
        let t = "vlc_abcdefghijklmnopqrstuvwxyz012345";
        assert_eq!(parse_callback(&format!("GET /callback?token={t} HTTP/1.1\r\nHost: 127.0.0.1\r\n\r\n")), Some(t.to_string()));
    }

    #[test]
    fn callback_invalido() {
        for bad in [
            "POST /callback?token=vlc_abcdefghijklmnopqrstuvwxyz HTTP/1.1",
            "GET /callback?token=vlc_curto HTTP/1.1",
            "GET /outra?token=vlc_abcdefghijklmnopqrstuvwxyz HTTP/1.1",
            "GET /callback?token=vlc_abcdefghijklmnopqrstuvwxyz&x=1 HTTP/1.1",
            "GET /callback?token=xyz_abcdefghijklmnopqrstuvwxyz HTTP/1.1",
            "GET /callback?token=vlc_abcdefghijklmnopqrstuvwxyz",
            "",
        ] {
            assert_eq!(parse_callback(bad), None, "{bad}");
        }
    }

    #[test]
    fn mesmo_site() {
        let site = "https://vellum.app";
        assert!(same_site(site, "https://vellum.app/connect?code=ABCD-EFGH"));
        assert!(same_site(site, "https://VELLUM.app/precos"));
        for bad in [
            "https://vellum.app.evil.com/connect",
            "https://vellum.app@evil.com/connect",
            "http://vellum.app/connect",
            "https://vellum.app:444/connect",
            "https://evil.com/?https://vellum.app/",
            "javascript:alert(1)",
            "file:///C:/x",
        ] {
            assert!(!same_site(site, bad), "{bad}");
        }
    }

    #[test]
    fn base_permitida() {
        assert!(is_allowed_base("https://api.vellum.app/functions/v1/launcher-api"));
        assert!(is_allowed_base("http://127.0.0.1:54321/functions/v1/launcher-api"));
        assert!(is_allowed_base("http://localhost:3000"));
        assert!(!is_allowed_base("http://vellum.app"));
        assert!(!is_allowed_base("http://127.0.0.1.evil.com"));
        assert!(!is_allowed_base("ftp://vellum.app"));
    }
}
