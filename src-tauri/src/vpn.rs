use crate::net::{client, explain, hidden, ms};
use base64::{engine::general_purpose as b64, Engine};
use serde_json::{json, Value};
use std::{collections::HashMap, process::Stdio, time::{Duration, Instant}};
use tauri::{AppHandle, Emitter, Manager};

pub fn decode(s: &str) -> Option<String> {
    let s: String = s.trim().trim_end_matches('=').chars().filter(|c| !c.is_whitespace()).map(|c| match c { '-' => '+', '_' => '/', c => c }).collect();
    String::from_utf8(b64::STANDARD_NO_PAD.decode(s).ok()?).ok()
}
pub struct Node { pub protocol: String, pub host: String, pub port: u16, pub name: String, pub network: String, pub security: String, pub sni: String, pub outbound: Value }

fn stream(q: &HashMap<String, String>, host: &str) -> (String, String, String, Value) {
    let g = |k: &str| q.get(k).cloned().unwrap_or_default();
    let net = match g("type").as_str() { "" | "tcp" => "raw".into(), "splithttp" => "xhttp".into(), x => x.to_string() };
    let sec = if g("security").is_empty() { "none".to_string() } else { g("security") };
    let sni = [g("sni"), g("host"), host.to_string()].into_iter().find(|s| !s.is_empty()).unwrap_or_default();
    let fp = if g("fp").is_empty() { "chrome".to_string() } else { g("fp") };
    let mut s = json!({ "network": net, "security": sec });
    if sec == "tls" {
        s["tlsSettings"] = json!({ "serverName": sni, "fingerprint": fp });
        if !g("alpn").is_empty() { s["tlsSettings"]["alpn"] = json!(g("alpn").split(',').collect::<Vec<_>>()); }
    } else if sec == "reality" {
        s["realitySettings"] = json!({ "serverName": sni, "fingerprint": fp, "publicKey": g("pbk"), "shortId": g("sid"), "spiderX": g("spx") });
    }
    let path = if g("path").is_empty() { "/".to_string() } else { g("path") };
    match net.as_str() {
        "ws" => s["wsSettings"] = json!({ "path": path, "host": g("host") }),
        "httpupgrade" => s["httpupgradeSettings"] = json!({ "path": path, "host": g("host") }),
        "xhttp" => s["xhttpSettings"] = json!({ "path": path, "host": g("host"), "mode": if g("mode").is_empty() { "auto".into() } else { g("mode") } }),
        "grpc" => s["grpcSettings"] = json!({ "serviceName": g("serviceName"), "multiMode": g("mode") == "multi" }),
        _ => {}
    }
    (net, sec, sni, s)
}

pub fn parse(link: &str) -> Result<Node, String> {
    let link = link.trim();
    let bad = || "کانفیگ قابل خواندن نیست".to_string();
    if let Some(body) = link.strip_prefix("vmess://") {
        let v: Value = serde_json::from_str(&decode(body).ok_or_else(bad)?).map_err(|_| bad())?;
        let g = |k: &str| v[k].as_str().map(String::from).unwrap_or_else(|| v[k].as_u64().map(|n| n.to_string()).unwrap_or_default());
        let (host, port) = (g("add"), g("port").parse::<u16>().map_err(|_| bad())?);
        let mut q = HashMap::new();
        for (k, f) in [("type", "net"), ("security", "tls"), ("sni", "sni"), ("host", "host"), ("path", "path"), ("alpn", "alpn"), ("fp", "fp")] { q.insert(k.to_string(), g(f)); }
        if g("net") == "grpc" { q.insert("serviceName".into(), g("path")); }
        let (network, security, sni, s) = stream(&q, &host);
        let outbound = json!({ "protocol": "vmess", "settings": { "address": host, "port": port, "id": g("id"), "security": "auto" }, "streamSettings": s });
        return Ok(Node { protocol: "vmess".into(), name: g("ps"), host, port, network, security, sni, outbound });
    }
    let u = url::Url::parse(link).map_err(|_| bad())?;
    let protocol = u.scheme().to_string();
    let host = u.host_str().ok_or_else(bad)?.trim_matches(['[', ']']).to_string();
    let port = u.port().ok_or_else(bad)?;
    let dec = |s: &str| url::form_urlencoded::parse(format!("x={}", s.replace('+', "%2B")).as_bytes()).next().map(|p| p.1.into_owned()).unwrap_or_default();
    let q: HashMap<String, String> = u.query_pairs().into_owned().collect();
    let (network, security, sni, s) = stream(&q, &host);
    let id = dec(u.username());
    let settings = match protocol.as_str() {
        "vless" => json!({ "address": host, "port": port, "id": id, "encryption": q.get("encryption").map_or("none", |s| s), "flow": q.get("flow").map_or("", |s| s) }),
        "trojan" => json!({ "address": host, "port": port, "password": id }),
        _ => return Err("فعلاً فقط vless و vmess و trojan".into()),
    };
    let outbound = json!({ "protocol": protocol, "settings": settings, "streamSettings": s });
    Ok(Node { name: dec(u.fragment().unwrap_or("")), protocol, host, port, network, security, sni, outbound })
}

#[tauri::command]
pub fn parse_config(link: String) -> Result<Value, String> {
    let n = parse(&link)?;
    Ok(json!({ "protocol": n.protocol, "host": n.host, "port": n.port, "name": n.name, "network": n.network, "security": n.security, "sni": n.sni }))
}

#[derive(serde::Deserialize)]
pub struct Fragment { packets: String, length: String, interval: String }

pub fn build(node: &Node, port: u16, frag: Option<&Fragment>) -> Value {
    let mut out = node.outbound.clone();
    if let Some(f) = frag {
        // both spellings: newer cores read the plural arrays, older ones the singular strings
        out["streamSettings"]["finalmask"] = json!({ "tcp": [{ "type": "fragment", "settings": {
            "packets": f.packets, "length": f.length, "delay": f.interval, "lengths": [f.length], "delays": [f.interval] } }] });
    }
    json!({ "log": { "loglevel": "warning" }, "inbounds": [{ "listen": "127.0.0.1", "port": port, "protocol": "socks", "settings": { "udp": true } }], "outbounds": [out] })
}

fn find_xray(app: &AppHandle, custom: &str) -> String {
    if !custom.trim().is_empty() { return custom.trim().trim_matches('"').to_string(); }
    let name = if cfg!(windows) { "xray.exe" } else { "xray" };
    let beside = std::env::current_exe().ok().and_then(|p| Some(p.parent()?.join(name)));
    let data = app.path().app_data_dir().ok().map(|d| d.join(name));
    [beside, data].into_iter().flatten().find(|p| p.exists()).map_or(name.into(), |p| p.display().to_string())
}

/// Starts a private Xray instance; it is killed when the returned child is dropped.
async fn start(app: &AppHandle, xray: &str, node: &Node, frag: Option<&Fragment>) -> Result<(tokio::process::Child, String), String> {
    use tokio::io::AsyncWriteExt;
    let port = std::net::TcpListener::bind("127.0.0.1:0").and_then(|l| l.local_addr()).map_err(|e| e.to_string())?.port();
    let mut child = hidden(&find_xray(app, xray)).args(["run", "-c", "stdin:"]).stdin(Stdio::piped()).stdout(Stdio::null()).stderr(Stdio::null())
        .spawn().map_err(|e| format!("xray اجرا نشد؛ مسیرش را در تنظیمات بده ({e})"))?;
    let mut stdin = child.stdin.take().ok_or("stdin")?;
    stdin.write_all(build(node, port, frag).to_string().as_bytes()).await.map_err(|e| e.to_string())?;
    drop(stdin);
    for _ in 0..50 {
        tokio::time::sleep(Duration::from_millis(100)).await;
        if child.try_wait().map_err(|e| e.to_string())?.is_some() { return Err("xray کانفیگ را قبول نکرد (نسخه‌ی core یا پارامترها را چک کن)".into()); }
        if tokio::net::TcpStream::connect(("127.0.0.1", port)).await.is_ok() { return Ok((child, format!("socks5h://127.0.0.1:{port}"))); }
    }
    Err("xray بالا نیامد".into())
}

async fn probe(proxy: &str) -> Result<f64, String> {
    let t = Instant::now();
    let r = client(proxy, 10)?.get("https://www.gstatic.com/generate_204").send().await.map_err(|e| explain(&e))?;
    if r.status().as_u16() == 204 { Ok(ms(t)) } else { Err(format!("HTTP {}", r.status().as_u16())) }
}

#[tauri::command]
pub async fn xray_test(app: AppHandle, link: String, xray: String, times: u32, fragment: Option<Fragment>) -> Result<Value, String> {
    let node = parse(&link)?;
    let (_child, proxy) = start(&app, &xray, &node, fragment.as_ref()).await?;
    let (mut ok, mut error) = (vec![], None);
    let total = times.clamp(1, 20);
    for _ in 0..total {
        match probe(&proxy).await { Ok(t) => ok.push(t), Err(e) => error = Some(e) }
    }
    let avg = (!ok.is_empty()).then(|| (ok.iter().sum::<f64>() / ok.len() as f64).round());
    Ok(json!({ "ok": ok.len(), "total": total, "avg": avg, "times": ok, "error": error }))
}

#[tauri::command]
pub async fn stability(app: AppHandle, link: String, xray: String, secs: u64) -> Result<(), String> {
    let node = parse(&link)?;
    let (_child, proxy) = start(&app, &xray, &node, None).await?;
    let begin = Instant::now();
    while begin.elapsed().as_secs() < secs.clamp(10, 600) {
        let tick = Instant::now();
        let at = begin.elapsed().as_secs();
        let r = probe(&proxy).await;
        // every fifth second-window also pulls 200 KB: catches throttling that small pings miss
        let kbps = if (at / 2) % 5 == 0 {
            let t = Instant::now();
            match client(&proxy, 10)?.get("https://speed.cloudflare.com/__down?bytes=200000").send().await {
                Ok(res) => res.bytes().await.ok().map(|b| (b.len() as f64 * 8.0 / 1000.0 / t.elapsed().as_secs_f64()).round()).or(Some(0.0)),
                Err(_) => Some(0.0),
            }
        } else { None };
        let _ = app.emit("stability", json!({ "at": at, "ping": r.as_ref().ok(), "error": r.as_ref().err(), "kbps": kbps }));
        tokio::time::sleep(Duration::from_secs(2).saturating_sub(tick.elapsed())).await;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn vless_reality_and_ws() {
        let n = parse("vless://uuid@1.2.3.4:443?type=tcp&security=reality&sni=a.com&pbk=K&sid=ab&flow=xtls-rprx-vision#%D8%B3%DB%8C").unwrap();
        assert_eq!((n.network.as_str(), n.security.as_str(), n.name.as_str()), ("raw", "reality", "سی"));
        assert_eq!(n.outbound["streamSettings"]["realitySettings"]["publicKey"], "K");
        let w = parse("vless://u@d.com:443?type=ws&security=tls&path=%2Fx&host=h.com").unwrap();
        assert_eq!(w.outbound["streamSettings"]["wsSettings"]["path"], "/x");
        assert_eq!(w.sni, "h.com");
    }
    #[test]
    fn vmess_numeric_port() {
        let l = format!("vmess://{}", b64::STANDARD.encode(r#"{"add":"d.com","port":8443,"id":"x","net":"grpc","path":"svc","tls":"tls","ps":"n"}"#));
        let n = parse(&l).unwrap();
        assert_eq!((n.port, n.outbound["streamSettings"]["grpcSettings"]["serviceName"].as_str()), (8443, Some("svc")));
    }
    #[test]
    fn garbage_is_rejected() { assert!(parse("hello").is_err()); assert!(parse("vmess://@@@").is_err()); }
}

#[cfg(test)]
mod core_tests {
    use super::*;
    /// XRAY=/path/to/xray cargo test -- --ignored : the real core must accept what we generate.
    #[test]
    #[ignore]
    fn xray_accepts_generated_configs() {
        use std::io::Write;
        let xray = std::env::var("XRAY").expect("set XRAY");
        let id = "b831381d-6324-4d53-ad4f-8cda48b30811";
        let pbk = "Z84J2IelR9ch3k8VtlVhhs5ycBUlXA7wHBWcBrjqnAw";
        let links = [
            format!("vless://{id}@example.com:443?type=ws&security=tls&path=%2Fx&host=example.com"),
            format!("vless://{id}@1.2.3.4:443?type=tcp&security=reality&sni=a.com&pbk={pbk}&sid=ab&flow=xtls-rprx-vision"),
            format!("vless://{id}@example.com:443?type=xhttp&security=tls&path=%2Fx"),
            format!("vless://{id}@example.com:443?type=grpc&security=tls&serviceName=s"),
            format!("vless://{id}@example.com:443?type=httpupgrade&security=tls&path=%2Fx"),
            "trojan://pass@example.com:443?security=tls".to_string(),
            format!("vmess://{}", b64::STANDARD.encode(format!(r#"{{"add":"example.com","port":"443","id":"{id}","net":"ws","tls":"tls"}}"#))),
        ];
        let frag = Fragment { packets: "tlshello".into(), length: "10-20".into(), interval: "10-20".into() };
        for l in &links {
            for f in [None, Some(&frag)] {
                let cfg = build(&parse(l).unwrap(), 10808, f);
                let mut c = std::process::Command::new(&xray).args(["run", "-test", "-c", "stdin:"])
                    .stdin(Stdio::piped()).stdout(Stdio::piped()).spawn().unwrap();
                c.stdin.take().unwrap().write_all(cfg.to_string().as_bytes()).unwrap();
                let o = c.wait_with_output().unwrap();
                assert!(o.status.success(), "{l}\n{}", String::from_utf8_lossy(&o.stdout));
            }
        }
    }
}
