//! Encryption and disguise are done by the official hiddify-core CLI; nothing is re-implemented here.
use crate::net::hidden;
use std::process::Stdio;
use tauri::AppHandle;
use tokio::io::AsyncWriteExt;

#[derive(serde::Deserialize)]
pub struct Share { lock: String, method: String, lang: String, password: String, hwid: String }

pub fn steps(s: &Share) -> Result<Vec<Vec<String>>, String> {
    let has = |list: &[&str], v: &str| list.contains(&v);
    if !has(&["none", "fields", "full", "open"], &s.lock) || !has(&["none", "letters", "mini", "compact", "sentence", "stealth", "zwc", "compressed"], &s.method) || !has(&["fa", "en"], &s.lang) {
        return Err("گزینه‌ی نامعتبر".into());
    }
    let v = |a: &[&str]| a.iter().map(|x| x.to_string()).collect::<Vec<_>>();
    let mut out = vec![];
    if s.lock != "none" {
        if s.lock == "open" && s.password.is_empty() { return Err("برای این حالت رمز لازم است".into()); }
        let mut c = v(&["config", "encrypt", "--mode", &s.lock]);
        if s.lock == "open" { c.push(format!("--password={}", s.password)); }
        out.push(c);
    }
    if s.method != "none" {
        let mut c = v(&["encodify", "encode", "--method", &s.method, "--lang", &s.lang]);
        if s.method != "compressed" {
            if !s.hwid.is_empty() { c.push(format!("--hwid={}", s.hwid)); }
            else if !s.password.is_empty() && s.lock != "open" { c.push(format!("--password={}", s.password)); }
        }
        out.push(c);
    }
    Ok(out)
}

async fn run(cli: &str, args: &[String], input: &str) -> Result<String, String> {
    let mut c = hidden(cli);
    c.args(args).stdin(Stdio::piped()).stdout(Stdio::piped()).stderr(Stdio::piped());
    let mut child = c.spawn().map_err(|e| format!("هسته‌ی Hiddify اجرا نشد؛ مسیر HiddifyCore.exe را در تنظیمات بده ({e})"))?;
    child.stdin.take().ok_or("stdin")?.write_all(input.as_bytes()).await.map_err(|e| e.to_string())?;
    let o = tokio::time::timeout(std::time::Duration::from_secs(30), child.wait_with_output()).await.map_err(|_| "تایم‌اوت")?.map_err(|e| e.to_string())?;
    if !o.status.success() { return Err(String::from_utf8_lossy(&o.stderr).trim().to_string()); }
    Ok(String::from_utf8_lossy(&o.stdout).trim_end_matches(['\n', '\r']).to_string())
}

#[tauri::command]
pub async fn share(app: AppHandle, cli: String, text: String, options: Share) -> Result<String, String> {
    let cli = crate::vpn::find_binary(&app, &cli, "hiddify", if cfg!(windows) { "HiddifyCore.exe" } else { "hiddify-core" });
    let mut out = text;
    for args in steps(&options)? { out = run(&cli, &args, &out).await?; }
    Ok(out)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn opt(lock: &str, method: &str) -> Share { Share { lock: lock.into(), method: method.into(), lang: "fa".into(), password: "p w".into(), hwid: "".into() } }
    #[test]
    fn rejects_unknown_options() { assert!(steps(&opt("--x", "letters")).is_err()); }
    /// HIDDIFY=/path/to/hiddify-core cargo test -- --ignored
    #[tokio::test]
    #[ignore]
    async fn official_core_round_trip() {
        let cli = std::env::var("HIDDIFY").expect("set HIDDIFY");
        let link = "vless://b831381d-6324-4d53-ad4f-8cda48b30811@example.com:443?security=tls#x";
        for (lock, method) in [("none", "letters"), ("full", "none"), ("full", "letters"), ("open", "compact"), ("none", "compressed")] {
            let mut out = link.to_string();
            for a in steps(&opt(lock, method)).unwrap() { out = run(&cli, &a, &out).await.unwrap(); }
            assert_ne!(out, link, "{lock}/{method}");
            if lock == "none" {
                let back = run(&cli, &["encodify".into(), "decode".into(), "--password=p w".into()], &out).await.unwrap();
                assert_eq!(back, link);
            }
        }
    }
}
