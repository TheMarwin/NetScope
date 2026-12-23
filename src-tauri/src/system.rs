use crate::net::{hidden, valid_host};
use serde_json::{json, Value};
use std::time::Instant;
use tauri::{AppHandle, Manager, WebviewUrl, WebviewWindowBuilder};

async fn ps(script: &str) -> Result<String, String> {
    if !cfg!(windows) { return Err("این قابلیت فقط روی ویندوز کار می‌کند".into()); }
    let o = hidden("powershell").args(["-NoProfile", "-NonInteractive", "-Command"])
        .arg(format!("[Console]::OutputEncoding=[Text.Encoding]::UTF8; $ErrorActionPreference='Stop'; {script}"))
        .output().await.map_err(|e| e.to_string())?;
    if o.status.success() { Ok(String::from_utf8_lossy(&o.stdout).trim().to_string()) }
    else { Err(String::from_utf8_lossy(&o.stderr).trim().to_string()) }
}
/// Runs a command with a UAC prompt. Input must be built from validated numbers/IPs only.
async fn elevated(script: &str) -> Result<(), String> {
    let utf16: Vec<u8> = format!("$ErrorActionPreference='Stop'; try {{ {script} }} catch {{ exit 1 }}").encode_utf16().flat_map(u16::to_le_bytes).collect();
    let enc = base64::Engine::encode(&base64::engine::general_purpose::STANDARD, utf16);
    ps(&format!("$p=Start-Process powershell -Verb RunAs -WindowStyle Hidden -Wait -PassThru -ArgumentList '-NoProfile','-EncodedCommand','{enc}'; if($p.ExitCode -ne 0){{ throw 'تغییر DNS انجام نشد' }}")).await.map(|_| ())
}

#[tauri::command]
pub async fn adapters() -> Result<Value, String> {
    let out = ps("ConvertTo-Json -Compress @(Get-NetAdapter | ?{$_.Status -eq 'Up'} | %{ @{ index=$_.ifIndex; name=$_.Name; desc=$_.InterfaceDescription; dns=@((Get-DnsClientServerAddress -InterfaceIndex $_.ifIndex -AddressFamily IPv4).ServerAddresses) } })").await?;
    serde_json::from_str(&out).map_err(|e| e.to_string())
}
#[tauri::command]
pub async fn dns_set(index: u32, servers: Vec<String>) -> Result<(), String> {
    let ips: Vec<String> = servers.iter().map(|s| s.parse::<std::net::IpAddr>().map(|i| format!("'{i}'")).map_err(|_| "فقط IP (نه DoH) قابل تنظیم است".to_string())).collect::<Result<_, _>>()?;
    elevated(&format!("Set-DnsClientServerAddress -InterfaceIndex {index} -ServerAddresses {}; Clear-DnsClientCache", ips.join(","))).await
}
#[tauri::command]
pub async fn dns_reset(index: u32) -> Result<(), String> {
    elevated(&format!("Set-DnsClientServerAddress -InterfaceIndex {index} -ResetServerAddresses; Clear-DnsClientCache")).await
}
#[tauri::command]
pub async fn tz_get() -> Result<String, String> { ps("(Get-TimeZone).Id").await }
#[tauri::command]
pub async fn tz_set(id: String) -> Result<(), String> {
    if !id.chars().all(|c| c.is_ascii_alphanumeric() || " .+-()_".contains(c)) { return Err("شناسه نامعتبر".into()); }
    let o = hidden("tzutil").args(["/s", &id]).output().await.map_err(|e| e.to_string())?;
    if o.status.success() { Ok(()) } else { Err(String::from_utf8_lossy(&o.stderr).into_owned()) }
}

/// Same signal as the manual `ssh root@ip` test: reaching the host-key step means the path is clean.
/// An empty known_hosts + strict checking stops right there: nothing is saved, no login is attempted.
#[tauri::command]
pub async fn ssh_test(ip: String, user: String) -> Result<Value, String> {
    if !valid_host(&ip) || !valid_host(&user) { return Err("ورودی نامعتبر".into()); }
    let null = if cfg!(windows) { "NUL" } else { "/dev/null" };
    let t = Instant::now();
    let mut o = hidden("ssh");
    o.args(["-v", "-p", "22", "-o", "BatchMode=yes", "-o", "ConnectTimeout=12", "-o", "ConnectionAttempts=1",
            "-o", "StrictHostKeyChecking=yes"])
        .args(["-o", &format!("UserKnownHostsFile={null}"), "-o", &format!("GlobalKnownHostsFile={null}")])
        .arg(format!("{user}@{ip}")).arg("exit").stdin(std::process::Stdio::null());
    let out = tokio::time::timeout(std::time::Duration::from_secs(25), o.output()).await;
    let log = match out {
        Ok(r) => String::from_utf8_lossy(&r.map_err(|e| format!("ssh اجرا نشد (OpenSSH Client ویندوز نصب است؟) {e}"))?.stderr).into_owned(),
        Err(_) => "timed out".into(),
    };
    let (clean, verdict) = classify_ssh(&log);
    let key = log.lines().find(|l| l.contains("Server host key:")).map(|l| l.replace("debug1: ", ""));
    Ok(json!({ "clean": clean, "verdict": verdict, "key": key, "time": crate::net::ms(t), "log": log }))
}
fn classify_ssh(log: &str) -> (bool, &'static str) {
    if log.contains("Server host key:") { (true, "تمیز: تا مرحله‌ی تأیید کلید رسید") }
    else if log.contains("Connection refused") { (false, "پورت ۲۲ بسته است (یا ssh روی پورت دیگری است)") }
    else if log.contains("Connection reset") || log.contains("Connection closed") { (false, "اتصال وسط دست‌دهی قطع شد: احتمال فیلتر") }
    else if log.to_lowercase().contains("timed out") { (false, "تایم‌اوت: IP مسدود یا سرور خاموش") }
    else { (false, "ناموفق؛ لاگ را ببین") }
}

#[tauri::command]
pub async fn open_site(app: AppHandle, label: String, url: String) -> Result<(), String> {
    let label = format!("site-{}", label.chars().filter(char::is_ascii_alphanumeric).collect::<String>());
    if let Some(w) = app.get_webview_window(&label) { return w.set_focus().map_err(|e| e.to_string()); }
    let u: url::Url = url.parse().map_err(|_| "آدرس نامعتبر")?;
    if u.scheme() != "https" { return Err("فقط https".into()); }
    // These windows get no capability, so remote pages cannot call app commands.
    WebviewWindowBuilder::new(&app, label, WebviewUrl::External(u)).title("Network Radar").inner_size(1100.0, 760.0)
        .build().map(|_| ()).map_err(|e| e.to_string())
}

#[cfg(test)]
mod tests {
    #[test]
    fn ssh_verdicts() {
        assert!(super::classify_ssh("debug1: Server host key: ssh-ed25519 SHA256:x\nHost key verification failed.").0);
        assert!(!super::classify_ssh("kex_exchange_identification: Connection reset by peer").0);
    }
}
