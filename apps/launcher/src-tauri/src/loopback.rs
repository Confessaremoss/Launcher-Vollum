//! Servidorzinho local (127.0.0.1, porta aleatória) que recebe a confirmação de aprovação vinda do navegador.
//! O site manda o navegador para http://127.0.0.1:<porta>/callback?token=… depois que a pessoa aprova.
//! Só um Launcher NESTE PC recebe esse token: num link de golpe, o token cai no PC da vítima, não no do golpista.

use std::sync::{Arc, Mutex};
use std::time::Duration;

use tokio::io::{AsyncReadExt, AsyncWriteExt};
use tokio::net::TcpListener;

use crate::guards::parse_callback;

pub type Slot = Arc<Mutex<Option<String>>>;

const PAGE_OK: &str = "<!doctype html><html lang=\"pt-BR\"><meta charset=\"utf-8\"><title>VELLUM</title>\
<body style=\"margin:0;min-height:100vh;display:grid;place-items:center;background:#000000;color:#E9E9E9;font-family:system-ui,sans-serif\">\
<main style=\"text-align:center\"><p style=\"letter-spacing:.5em;color:#ECD3B5\">VELLUM</p><p>Pronto! Pode voltar ao Launcher e fechar esta aba.</p></main></body></html>";
const PAGE_BAD: &str = "<!doctype html><meta charset=\"utf-8\"><title>VELLUM</title><p>Endereço inválido.</p>";

pub async fn bind() -> std::io::Result<(TcpListener, u16)> {
    let listener = TcpListener::bind(("127.0.0.1", 0)).await?;
    let port = listener.local_addr()?.port();
    Ok((listener, port))
}

/// Atende até receber um token válido ou até `deadline`. Grava o token em `slot`.
pub async fn serve(listener: TcpListener, slot: Slot, deadline: Duration) {
    let _ = tokio::time::timeout(deadline, async {
        loop {
            let (mut sock, peer) = match listener.accept().await {
                Ok(c) => c,
                Err(_) => {
                    tokio::time::sleep(Duration::from_millis(200)).await;
                    continue;
                }
            };
            if !peer.ip().is_loopback() {
                continue;
            }
            let mut buf = vec![0u8; 4096];
            let n = match tokio::time::timeout(Duration::from_secs(5), sock.read(&mut buf)).await {
                Ok(Ok(n)) => n,
                _ => continue,
            };
            let token = parse_callback(&String::from_utf8_lossy(&buf[..n]));
            let (status, body) = if token.is_some() { ("200 OK", PAGE_OK) } else { ("404 Not Found", PAGE_BAD) };
            let resp = format!(
                "HTTP/1.1 {status}\r\nContent-Type: text/html; charset=utf-8\r\nCache-Control: no-store\r\nReferrer-Policy: no-referrer\r\n\
Content-Security-Policy: default-src 'none'; style-src 'unsafe-inline'\r\nContent-Length: {}\r\nConnection: close\r\n\r\n{body}",
                body.len()
            );
            let _ = sock.write_all(resp.as_bytes()).await;
            let _ = sock.shutdown().await;
            if let Some(t) = token {
                if let Ok(mut s) = slot.lock() {
                    *s = Some(t);
                }
                break;
            }
        }
    })
    .await;
}
