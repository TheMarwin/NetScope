use serde::Serialize;
use serde_json::{json, Value};
use std::{collections::BTreeSet, net::IpAddr, sync::Arc, time::{Duration, Instant}};
use tauri::{AppHandle, Emitter};
use tokio::{net::{lookup_host, TcpStream, UdpSocket}, process::Command, time::timeout};

const UA: &str = "Mozilla/5.0 (Windows NT 10.0; Win64; x64) NetScope/0.2";

pub fn hidden(program: &str) -> Command {
    #[allow(unused_mut)]
    let mut c = Command::new(program);
    #[cfg(windows)]
    c.creation_flags(0x0800_0000); // CREATE_NO_WINDOW
    c.kill_on_drop(true);
    c
}
pub fn ms(t: Instant) -> f64 { (t.elapsed().as_secs_f64() * 10000.0).round() / 10.0 }

/// proxy: "direct" | "system" | "socks5h://..." | "http://..."
pub fn client(proxy: &str, secs: u64) -> Result<reqwest::Client, String> {
    let mut b = reqwest::Client::builder().user_agent(UA).timeout(Duration::from_secs(secs)).pool_max_idle_per_host(0);
    match proxy {
        "system" | "" => {}
        "direct" => b = b.no_proxy(),
        p => b = b.proxy(reqwest::Proxy::all(p).map_err(|e| e.to_string())?),
    }
    b.build().map_err(|e| e.to_string())
}
pub fn explain(e: &reqwest::Error) -> String {
    let mut chain = e.to_string();
    let mut src = std::error::Error::source(e);
    while let Some(s) = src { chain = format!("{chain}: {s}"); src = s.source(); }
    let l = chain.to_lowercase();
    let why = if e.is_timeout() { "تایم‌اوت" } else if l.contains("dns") { "خطای DNS" } else if l.contains("reset") { "اتصال ریست شد (RST)" }
        else if l.contains("certificate") { "خطای گواهی TLS" } else if e.is_connect() { "اتصال برقرار نشد" } else { "خطا" };
    format!("{why} — {chain}")
}

// ---------- DNS ----------
pub fn dns_query(domain: &str) -> Vec<u8> { dns_query_type(domain, 1) }
pub fn dns_query_type(domain: &str, qtype: u8) -> Vec<u8> {
    let mut q = vec![0x4e, 0x52, 1, 0, 0, 1, 0, 0, 0, 0, 0, 0];
    for l in domain.trim_end_matches('.').split('.') { q.push(l.len().min(63) as u8); q.extend(l.bytes().take(63)); }
    q.extend([0, 0, qtype, 0, 1]);
    q
}
/// Returns (rcode, A records).
pub fn dns_parse(b: &[u8]) -> Option<(u8, Vec<String>)> {
    if b.len() < 12 { return None; }
    let skip = |mut i: usize| -> Option<usize> {
        loop {
            let n = *b.get(i)? as usize;
            if n & 0xc0 == 0xc0 { return Some(i + 2); }
            if n == 0 { return Some(i + 1); }
            i += n + 1;
        }
    };
    let (qd, an) = (u16::from_be_bytes([b[4], b[5]]), u16::from_be_bytes([b[6], b[7]]));
    let mut i = 12;
    for _ in 0..qd { i = skip(i)? + 4; }
    let mut ips = vec![];
    for _ in 0..an {
        i = skip(i)?;
        let h = b.get(i..i + 10)?;
        let (typ, len) = (u16::from_be_bytes([h[0], h[1]]), u16::from_be_bytes([h[8], h[9]]) as usize);
        let d = b.get(i + 10..i + 10 + len)?;
        if typ == 1 && len == 4 { ips.push(format!("{}.{}.{}.{}", d[0], d[1], d[2], d[3])); }
        i += 10 + len;
    }
    Some((b[3] & 0x0f, ips))
}
async fn exchange(server: &str, q: Vec<u8>) -> Result<Vec<u8>, String> {
    if server.starts_with("https://") {
        // one pooled client: repeated probes reuse the TLS session instead of paying a handshake each time
        static DOH: std::sync::OnceLock<reqwest::Client> = std::sync::OnceLock::new();
        let c = DOH.get_or_init(|| reqwest::Client::builder().user_agent(UA).no_proxy().timeout(Duration::from_secs(4)).build().unwrap_or_default());
        let r = c.post(server).header("content-type", "application/dns-message").header("accept", "application/dns-message")
            .body(q).send().await.map_err(|e| explain(&e))?;
        return Ok(r.error_for_status().map_err(|e| explain(&e))?.bytes().await.map_err(|e| explain(&e))?.to_vec());
    }
    if let Some(host) = server.strip_prefix("tls://") {
        return timeout(Duration::from_secs(5), dot(host, q)).await.map_err(|_| "تایم‌اوت")?;
    }
    let ip: IpAddr = server.parse().map_err(|_| "آدرس DNS نامعتبر")?;
    let s = UdpSocket::bind(if ip.is_ipv4() { "0.0.0.0:0" } else { "[::]:0" }).await.map_err(|e| e.to_string())?;
    s.connect((ip, 53)).await.map_err(|e| e.to_string())?;
    s.send(&q).await.map_err(|e| e.to_string())?;
    let mut buf = [0u8; 4096];
    let n = timeout(Duration::from_secs(3), s.recv(&mut buf)).await.map_err(|_| "تایم‌اوت")?.map_err(|e| e.to_string())?;
    Ok(buf[..n].to_vec())
}
async fn dot(host: &str, q: Vec<u8>) -> Result<Vec<u8>, String> {
    use tokio::io::{AsyncReadExt, AsyncWriteExt};
    let mut s = tls_stream(host, 853, host, &[]).await?;
    let mut msg = (q.len() as u16).to_be_bytes().to_vec();
    msg.extend(q);
    s.write_all(&msg).await.map_err(|e| e.to_string())?;
    let n = s.read_u16().await.map_err(|e| e.to_string())? as usize;
    let mut buf = vec![0; n];
    s.read_exact(&mut buf).await.map_err(|e| e.to_string())?;
    Ok(buf)
}
async fn resolve_once(server: &str, domain: &str) -> Result<(u8, Vec<String>), String> {
    let bytes = exchange(server, dns_query(domain)).await?;
    dns_parse(&bytes).ok_or_else(|| "پاسخ نامعتبر".into())
}

/// One timed query, used by the live monitor.
#[tauri::command]
pub async fn dns_probe(server: String, domain: String) -> Result<f64, String> {
    let t = Instant::now();
    match resolve_once(&server, &domain).await? {
        (0, a) if a.iter().any(|i| i.starts_with("10.10.3")) => Err("پاسخ مسموم".into()),
        (0, a) if !a.is_empty() => Ok(ms(t)),
        (code, _) => Err(format!("بدون رکورد (rcode {code})")),
    }
}

/// (name index after the name, decoded name), following compression pointers.
fn dns_name(b: &[u8], mut i: usize) -> Option<(usize, String)> {
    let (mut name, mut end, mut hops) = (Vec::new(), None, 0);
    loop {
        let n = *b.get(i)? as usize;
        if n & 0xc0 == 0xc0 {
            end.get_or_insert(i + 2);
            i = ((n & 0x3f) << 8) | *b.get(i + 1)? as usize;
            hops += 1;
            if hops > 10 { return None; }
        } else if n == 0 {
            return Some((end.unwrap_or(i + 1), name.join(".")));
        } else {
            name.push(String::from_utf8_lossy(b.get(i + 1..i + 1 + n)?).into_owned());
            i += n + 1;
        }
    }
}
/// (type, ttl, value) for every answer record.
pub fn dns_answers(b: &[u8]) -> Option<Vec<(u16, u32, String)>> {
    let count = |i: usize| Some(u16::from_be_bytes([*b.get(i)?, *b.get(i + 1)?]));
    let mut i = 12;
    for _ in 0..count(4)? { i = dns_name(b, i)?.0 + 4; }
    let mut out = vec![];
    for _ in 0..count(6)? {
        i = dns_name(b, i)?.0;
        let h = b.get(i..i + 10)?;
        let (typ, len) = (u16::from_be_bytes([h[0], h[1]]), u16::from_be_bytes([h[8], h[9]]) as usize);
        let ttl = u32::from_be_bytes([h[4], h[5], h[6], h[7]]);
        let at = i + 10;
        let d = b.get(at..at + len)?;
        let value = match typ {
            1 if len == 4 => format!("{}.{}.{}.{}", d[0], d[1], d[2], d[3]),
            28 if len == 16 => std::net::Ipv6Addr::from(<[u8; 16]>::try_from(d).ok()?).to_string(),
            2 | 5 => dns_name(b, at)?.1,
            15 => format!("{} {}", count(at)?, dns_name(b, at + 2)?.1),
            16 => { let (mut s, mut j) = (String::new(), 0); while j < len { let n = d[j] as usize; s.push_str(&String::from_utf8_lossy(d.get(j + 1..j + 1 + n)?)); j += n + 1; } s }
            _ => String::new(),
        };
        if !value.is_empty() { out.push((typ, ttl, value)); }
        i = at + len;
    }
    Some(out)
}
#[tauri::command]
pub async fn dns_records(server: String, domain: String) -> Result<Vec<Value>, String> {
    if !valid_host(&domain) { return Err("دامنه نامعتبر".into()); }
    let mut out = vec![];
    for (name, code) in [("A", 1u8), ("AAAA", 28), ("CNAME", 5), ("NS", 2), ("MX", 15), ("TXT", 16)] {
        let bytes = exchange(&server, dns_query_type(&domain, code)).await?;
        for (typ, ttl, value) in dns_answers(&bytes).unwrap_or_default() {
            if typ == u16::from(code) { out.push(json!({ "type": name, "ttl": ttl, "value": value })); }
        }
    }
    Ok(out)
}

#[derive(Serialize)]
pub struct DnsResult { server: String, ok: u32, total: u32, avg: Option<f64>, ips: Vec<String>, poisoned: bool, error: Option<String> }

#[tauri::command]
pub async fn dns_test(server: String, domain: String, count: u32) -> DnsResult {
    let total = count.clamp(1, 20);
    let (mut times, mut ips, mut error) = (vec![], BTreeSet::new(), None);
    for _ in 0..total {
        let t = Instant::now();
        match resolve_once(&server, &domain).await {
            Ok((0, a)) if !a.is_empty() => { times.push(ms(t)); ips.extend(a) }
            Ok((code, _)) => error = Some(format!("بدون رکورد A (rcode {code})")),
            Err(e) => error = Some(e),
        }
    }
    let poisoned = ips.iter().any(|i: &String| i.starts_with("10.10.3"));
    let avg = (!times.is_empty()).then(|| (times.iter().sum::<f64>() / times.len() as f64 * 10.0).round() / 10.0);
    DnsResult { server, ok: times.len() as u32, total, avg, ips: ips.into_iter().collect(), poisoned, error }
}

// ---------- ping ----------
#[derive(Serialize)]
pub struct Ping { sent: u32, pub received: u32, loss: f64, pub avg: Option<f64>, raw: String }

pub fn parse_times(out: &str) -> Vec<f64> {
    out.lines().filter(|l| !l.contains(',')).filter_map(|l| {
        let end = l.find("ms")?;
        let head = l[..end].trim_end();
        let start = head.rfind(['=', '<'])?;
        head[start + 1..].trim().parse().ok()
    }).collect()
}
pub fn valid_host(h: &str) -> bool {
    !h.is_empty() && !h.starts_with('-') && h.chars().all(|c| c.is_ascii_alphanumeric() || ".-:_".contains(c))
}
#[tauri::command]
pub async fn ping(host: String, count: u32, v6: bool) -> Result<Ping, String> {
    if !valid_host(&host) { return Err("آدرس نامعتبر".into()); }
    let n = count.clamp(1, 20);
    let mut c = hidden("ping");
    c.arg(if v6 { "-6" } else { "-4" });
    if cfg!(windows) { c.args(["-n", &n.to_string(), "-w", "2000"]); } else { c.args(["-c", &n.to_string(), "-W", "2"]); }
    let o = c.arg(&host).output().await.map_err(|e| e.to_string())?;
    let raw = String::from_utf8_lossy(&o.stdout).into_owned();
    let t = parse_times(&raw);
    let received = (t.len() as u32).min(n);
    Ok(Ping { sent: n, received, loss: (n - received) as f64 * 100.0 / n as f64,
        avg: (!t.is_empty()).then(|| (t.iter().sum::<f64>() / t.len() as f64).round()), raw })
}
#[tauri::command]
pub async fn tcp_ping(host: String, port: u16) -> Result<f64, String> {
    let t = Instant::now();
    timeout(Duration::from_secs(4), TcpStream::connect((host.as_str(), port))).await
        .map_err(|_| "تایم‌اوت")?.map_err(|e| e.to_string())?;
    Ok(ms(t))
}

// ---------- HTTP ----------
#[derive(Serialize)]
pub struct Http { pub ok: bool, pub status: Option<u16>, time: f64, pub verdict: String, final_url: String }

pub fn is_block_page(body: &str) -> bool {
    body.len() < 4000 && (body.contains("//10.10.34.") || body.contains("peyvandha.ir"))
}

#[tauri::command]
pub async fn http_check(url: String, proxy: String) -> Result<Http, String> {
    let c = client(&proxy, 12)?;
    let t = Instant::now();
    Ok(match c.get(&url).send().await {
        Ok(r) => {
            let s = r.status().as_u16();
            let final_url = r.url().to_string();
            let mut blocked = final_url.contains("//10.10.3") || final_url.contains("peyvandha");
            // the Iranian block page usually keeps the URL and loads 10.10.34.x in an iframe
            if !blocked && (s == 200 || s == 403) { blocked = r.text().await.map_or(false, |b| is_block_page(&b)); }
            let verdict = match s {
                _ if blocked => "صفحه‌ی فیلترینگ",
                200..=399 => "با موفقیت باز شد", 403 => "دسترسی رد شد (تحریم یا WAF)", 404 => "صفحه پیدا نشد",
                451 => "مسدود به دلیل قانونی", 429 => "محدودیت تعداد درخواست", 500..=599 => "خطای سرور مقصد", _ => "پاسخ غیرعادی",
            };
            Http { ok: s < 400 && verdict != "صفحه‌ی فیلترینگ", status: Some(s), time: ms(t), verdict: verdict.into(), final_url }
        }
        Err(e) => Http { ok: false, status: None, time: ms(t), verdict: explain(&e), final_url: url },
    })
}
#[tauri::command]
pub async fn http_get(url: String, proxy: String, token: Option<String>) -> Result<Value, String> {
    let mut r = client(&proxy, 15)?.get(&url);
    if let Some(t) = token.filter(|t| !t.is_empty()) { r = r.bearer_auth(t); }
    let r = r.send().await.map_err(|e| explain(&e))?;
    let status = r.status().as_u16();
    let info = r.headers().get("subscription-userinfo").and_then(|v| v.to_str().ok()).map(String::from);
    let body = r.text().await.map_err(|e| explain(&e))?;
    Ok(json!({ "status": status, "userinfo": info, "body": body }))
}

#[tauri::command]
pub async fn speed_test(app: AppHandle, url: String, bytes: u64, upload: bool, proxy: String) -> Result<Value, String> {
    let c = client(&proxy, 120)?;
    let t = Instant::now();
    let done = if upload {
        let n = bytes.min(50_000_000);
        c.post(&url).body(vec![0u8; n as usize]).send().await.map_err(|e| explain(&e))?.error_for_status().map_err(|e| explain(&e))?;
        n
    } else {
        let mut r = c.get(&url).send().await.map_err(|e| explain(&e))?.error_for_status().map_err(|e| explain(&e))?;
        let (mut got, mut last) = (0u64, Instant::now());
        while got < bytes {
            match r.chunk().await.map_err(|e| format!("قطع شد بعد از {got} بایت — {}", explain(&e)))? {
                Some(ch) => got += ch.len() as u64,
                None => break,
            }
            if last.elapsed() > Duration::from_millis(200) {
                last = Instant::now();
                let _ = app.emit("speed", json!({ "bytes": got, "mbps": got as f64 * 8.0 / t.elapsed().as_secs_f64() / 1e6 }));
            }
        }
        got
    };
    let secs = t.elapsed().as_secs_f64();
    Ok(json!({ "bytes": done, "secs": secs, "mbps": done as f64 * 8.0 / secs / 1e6 }))
}

// ---------- check-host.net ----------
#[tauri::command]
pub async fn checkhost(host: String, proxy: String) -> Result<Vec<Value>, String> {
    if !valid_host(&host) { return Err("آدرس نامعتبر".into()); }
    let c = client(&proxy, 15)?;
    let get = |u: String| { let c = c.clone(); async move {
        c.get(u).header("accept", "application/json").send().await.map_err(|e| explain(&e))?.json::<Value>().await.map_err(|e| explain(&e)) } };
    let nodes = get("https://check-host.net/nodes/hosts".into()).await?;
    let ir: Vec<(String, String)> = nodes["nodes"].as_object().ok_or("لیست نودها دریافت نشد")?.iter()
        .filter(|(_, v)| v["location"][0] == "ir")
        .map(|(k, v)| (k.clone(), v["location"][2].as_str().unwrap_or("?").to_string())).collect();
    if ir.is_empty() { return Err("الان نود فعالی در ایران نیست".into()); }
    let mut u = url::Url::parse("https://check-host.net/check-ping").map_err(|e| e.to_string())?;
    u.query_pairs_mut().append_pair("host", &host);
    for (n, _) in &ir { u.query_pairs_mut().append_pair("node", n); }
    let start = get(u.into()).await?;
    let id = start["request_id"].as_str().ok_or_else(|| format!("check-host: {start}"))?.to_string();
    let mut res = Value::Null;
    for _ in 0..12 {
        tokio::time::sleep(Duration::from_secs(2)).await;
        res = get(format!("https://check-host.net/check-result/{id}")).await?;
        if ir.iter().all(|(n, _)| !res[n].is_null()) { break; }
    }
    Ok(ir.into_iter().map(|(n, city)| {
        let tries = res[&n][0].as_array().cloned().unwrap_or_default();
        let oks: Vec<f64> = tries.iter().filter(|t| t[0] == "OK").filter_map(|t| t[1].as_f64()).collect();
        let avg = (!oks.is_empty()).then(|| (oks.iter().sum::<f64>() / oks.len() as f64 * 1000.0).round());
        json!({ "node": n, "city": city, "ok": oks.len(), "total": tries.len(), "avg": avg, "pending": res[&n].is_null() })
    }).collect())
}

// ---------- subdomains ----------
#[tauri::command]
pub async fn subdomains(domain: String, proxy: String) -> Result<Value, String> {
    let d = domain.trim().to_lowercase();
    if !valid_host(&d) { return Err("دامنه نامعتبر".into()); }
    let mut found = BTreeSet::new();
    let mut note = None;
    match client(&proxy, 30)?.get(format!("https://crt.sh/?q=%25.{d}&output=json")).send().await {
        Ok(r) => match r.json::<Vec<Value>>().await {
            Ok(list) => for e in list {
                for n in e["name_value"].as_str().unwrap_or("").lines() {
                    if n.ends_with(&format!(".{d}")) && !n.starts_with('*') { found.insert(n.to_lowercase()); }
                }
            },
            Err(_) => note = Some("crt.sh پاسخ درستی نداد؛ فقط جست‌وجوی DNS انجام شد".to_string()),
        },
        Err(e) => note = Some(format!("crt.sh در دسترس نیست: {}", explain(&e))),
    }
    let words = "www api app cdn m mail panel admin sub vpn v2 ws grpc direct test dev static img assets blog shop ns1 ns2 ftp cpanel webmail s1 s2 de fi ir cf hy reality";
    let tasks = words.split_whitespace().map(|w| {
        let h = format!("{w}.{d}");
        async move { let up = matches!(timeout(Duration::from_secs(3), lookup_host((h.as_str(), 443))).await, Ok(Ok(_))); up.then_some(h) }
    });
    found.extend(futures_util::future::join_all(tasks).await.into_iter().flatten());
    Ok(json!({ "list": found, "note": note }))
}

// ---------- TLS ----------
async fn tls_stream(addr: &str, port: u16, sni: &str, alpn: &[&str]) -> Result<tokio_rustls::client::TlsStream<TcpStream>, String> {
    use tokio_rustls::{rustls, TlsConnector};
    let roots = rustls::RootCertStore { roots: webpki_roots::TLS_SERVER_ROOTS.to_vec() };
    let mut cfg = rustls::ClientConfig::builder_with_provider(Arc::new(rustls::crypto::ring::default_provider()))
        .with_safe_default_protocol_versions().map_err(|e| e.to_string())?.with_root_certificates(roots).with_no_client_auth();
    cfg.alpn_protocols = alpn.iter().map(|a| a.as_bytes().to_vec()).collect();
    let name = rustls::pki_types::ServerName::try_from(sni.to_string()).map_err(|_| "SNI نامعتبر")?;
    let tcp = TcpStream::connect((addr, port)).await.map_err(|e| format!("TCP: {e}"))?;
    TlsConnector::from(Arc::new(cfg)).connect(name, tcp).await.map_err(|e| format!("TLS: {e}"))
}
pub async fn tls(addr: &str, port: u16, sni: &str) -> Result<Value, String> {
    let t = Instant::now();
    let s = timeout(Duration::from_secs(8), tls_stream(addr, port, sni, &["h2", "http/1.1"])).await.map_err(|_| "TLS: تایم‌اوت")??;
    let time = ms(t);
    let c = s.get_ref().1;
    let days = c.peer_certificates().and_then(|p| p.first())
        .and_then(|der| x509_parser::parse_x509_certificate(der).ok().map(|(_, x)| x.validity().time_to_expiration().map(|d| d.whole_days()).unwrap_or(0)));
    Ok(json!({ "time": time, "version": format!("{:?}", c.protocol_version()), "alpn": c.alpn_protocol().map(String::from_utf8_lossy), "days": days }))
}
#[tauri::command]
pub async fn tls_probe(host: String, port: u16, sni: String) -> Result<Value, String> { tls(&host, port, &sni).await }

// ---------- route & MTU ----------
#[tauri::command]
pub async fn trace(host: String) -> Result<String, String> {
    if !valid_host(&host) { return Err("آدرس نامعتبر".into()); }
    let mut c = if cfg!(windows) { let mut c = hidden("tracert"); c.args(["-d", "-h", "20", "-w", "900"]); c } else { let mut c = hidden("traceroute"); c.args(["-n", "-m", "20", "-w", "1"]); c };
    let o = timeout(Duration::from_secs(90), c.arg(&host).output()).await.map_err(|_| "تایم‌اوت")?.map_err(|e| e.to_string())?;
    Ok(String::from_utf8_lossy(&o.stdout).into_owned())
}
/// Largest path MTU, found by binary search with the don't-fragment bit (at most 10 pings).
#[tauri::command]
pub async fn mtu(host: String) -> Result<Option<u32>, String> {
    if !valid_host(&host) || host.contains(':') { return Err("یک دامنه یا IPv4 بده".into()); }
    let (mut lo, mut hi, mut best) = (548u32, 1472u32, None);
    while lo <= hi {
        let mid = (lo + hi) / 2;
        let mut c = hidden("ping");
        if cfg!(windows) { c.args(["-4", "-n", "1", "-w", "1500", "-f", "-l", &mid.to_string()]); } else { c.args(["-4", "-c", "1", "-W", "2", "-M", "do", "-s", &mid.to_string()]); }
        let o = c.arg(&host).output().await.map_err(|e| e.to_string())?;
        if parse_times(&String::from_utf8_lossy(&o.stdout)).is_empty() { hi = mid - 1; } else { best = Some(mid + 28); lo = mid + 1; }
    }
    Ok(best)
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn ping_output_windows_and_linux() {
        let win = "Reply from 1.1.1.1: bytes=32 time=42ms TTL=55\nReply from 1.1.1.1: bytes=32 time<1ms TTL=55\nRequest timed out.\n    Minimum = 1ms, Maximum = 42ms, Average = 21ms";
        assert_eq!(parse_times(win), vec![42.0, 1.0]);
        assert_eq!(parse_times("64 bytes from x: icmp_seq=1 ttl=5 time=12.5 ms"), vec![12.5]);
    }
    #[test]
    fn block_page() {
        assert!(is_block_page(r#"<iframe src="http://10.10.34.35?type=Invalid Site">"#));
        assert!(!is_block_page("<html>hello</html>"));
    }
    #[test]
    fn records_follow_pointers() {
        let mut r = dns_query_type("a.ir", 15);
        r[2] = 0x81; r[7] = 1;
        r.extend([0xc0, 12, 0, 15, 0, 1, 0, 0, 1, 44, 0, 7, 0, 10, 2, b'm', b'x', 0xc0, 12]);
        assert_eq!(dns_answers(&r), Some(vec![(15, 300, "10 mx.a.ir".to_string())]));
    }
    #[test]
    fn dns_answer() {
        let mut r = dns_query("a.ir");
        r[2] = 0x81; r[3] = 0x80; r[7] = 1;
        r.extend([0xc0, 12, 0, 1, 0, 1, 0, 0, 0, 60, 0, 4, 10, 10, 34, 35]);
        assert_eq!(dns_parse(&r), Some((0, vec!["10.10.34.35".to_string()])));
    }
}
