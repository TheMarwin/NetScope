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
    // NameServer in the registry is empty when DNS comes from DHCP, which is what rollback needs to know
    let out = ps(r#"ConvertTo-Json -Depth 4 -Compress @(Get-NetAdapter | ?{$_.Status -eq 'Up'} | %{ $a=$_; $g=$a.InterfaceGuid
      $r4=(Get-ItemProperty "HKLM:\SYSTEM\CurrentControlSet\Services\Tcpip\Parameters\Interfaces\$g" -ErrorAction SilentlyContinue).NameServer
      $r6=(Get-ItemProperty "HKLM:\SYSTEM\CurrentControlSet\Services\Tcpip6\Parameters\Interfaces\$g" -ErrorAction SilentlyContinue).NameServer
      @{ index=$a.ifIndex; name=$a.Name; desc=$a.InterfaceDescription; type="$($a.PhysicalMediaType)"; speed="$($a.LinkSpeed)"
         gateway=@((Get-NetRoute -InterfaceIndex $a.ifIndex -DestinationPrefix '0.0.0.0/0' -ErrorAction SilentlyContinue).NextHop)
         dns=@((Get-DnsClientServerAddress -InterfaceIndex $a.ifIndex).ServerAddresses)
         static=@((@($r4,$r6) -join ',') -split '[ ,]+' | ?{$_}) } })"#).await?;
    serde_json::from_str(&out).map_err(|e| e.to_string())
}
fn quoted_ips(servers: &[String]) -> Result<String, String> {
    let ips: Vec<String> = servers.iter().map(|s| s.parse::<std::net::IpAddr>().map(|i| format!("'{i}'")).map_err(|_| "فقط آدرس IP قابل تنظیم است".to_string())).collect::<Result<_, _>>()?;
    if ips.is_empty() { return Err("آدرسی داده نشده".into()); }
    Ok(ips.join(","))
}
#[tauri::command]
pub async fn dns_set(index: u32, servers: Vec<String>) -> Result<(), String> {
    elevated(&format!("Set-DnsClientServerAddress -InterfaceIndex {index} -ServerAddresses {}; Clear-DnsClientCache", quoted_ips(&servers)?)).await
}
#[tauri::command]
pub async fn dns_reset(index: u32) -> Result<(), String> {
    elevated(&format!("Set-DnsClientServerAddress -InterfaceIndex {index} -ResetServerAddresses; Clear-DnsClientCache")).await
}
#[tauri::command]
pub async fn tz_get() -> Result<String, String> { ps("(Get-TimeZone).Id").await }
#[tauri::command]
pub async fn tz_list() -> Result<Value, String> {
    let out = ps("ConvertTo-Json -Compress @(Get-TimeZone -ListAvailable | %{ @{ id=$_.Id; name=$_.DisplayName; offset=$_.BaseUtcOffset.TotalMinutes } })").await?;
    serde_json::from_str(&out).map_err(|e| e.to_string())
}
#[tauri::command]
pub async fn tz_set(id: String) -> Result<(), String> {
    if !id.chars().all(|c| c.is_ascii_alphanumeric() || " .+-()_".contains(c)) { return Err("شناسه نامعتبر".into()); }
    let o = hidden("tzutil").args(["/s", &id]).output().await.map_err(|e| e.to_string())?;
    if o.status.success() { Ok(()) } else { Err(String::from_utf8_lossy(&o.stderr).into_owned()) }
}
/// Read-only inspections with fixed scripts; nothing from the UI is interpolated.
#[tauri::command]
pub async fn toolbox(kind: String) -> Result<String, String> {
    ps(match kind.as_str() {
        "routes" => "route print -4 | Out-String",
        "proxy" => "(netsh winhttp show proxy | Out-String) + (Get-ItemProperty 'HKCU:\\Software\\Microsoft\\Windows\\CurrentVersion\\Internet Settings' | Select-Object ProxyEnable,ProxyServer,AutoConfigURL | Format-List | Out-String)",
        "firewall" => "Get-NetFirewallProfile | Format-Table Name,Enabled,DefaultInboundAction,DefaultOutboundAction -AutoSize | Out-String",
        "ports" => "Get-NetTCPConnection -State Listen | Sort-Object LocalPort | Select-Object LocalAddress,LocalPort,@{n='Process';e={(Get-Process -Id $_.OwningProcess -ErrorAction SilentlyContinue).ProcessName}} | Format-Table -AutoSize | Out-String",
        "ipconfig" => "ipconfig /all | Out-String",
        "engines" => "'OpenSSH: ' + $(if (Get-Command ssh -ErrorAction SilentlyContinue) { (Get-Command ssh).Source } else { 'نصب نیست' }); Get-Process xray,sing-box,Hiddify* -ErrorAction SilentlyContinue | Format-Table Name,Id -AutoSize | Out-String",
        _ => return Err("ابزار ناشناخته".into()),
    }).await
}

/// Same signal as the manual `ssh root@ip` test: reaching the host-key step means the path is clean.
/// An empty known_hosts + strict checking stops right there: nothing is saved, no login is attempted.
#[tauri::command]
pub async fn ssh_test(ip: String, user: String, port: u16) -> Result<Value, String> {
    if !valid_host(&ip) || !valid_host(&user) { return Err("ورودی نامعتبر".into()); }
    let null = if cfg!(windows) { "NUL" } else { "/dev/null" };
    let t = Instant::now();
    let mut o = hidden("ssh");
    o.args(["-v", "-p", &port.to_string(), "-o", "BatchMode=yes", "-o", "ConnectTimeout=12", "-o", "ConnectionAttempts=1",
            "-o", "StrictHostKeyChecking=yes"])
        .args(["-o", &format!("UserKnownHostsFile={null}"), "-o", &format!("GlobalKnownHostsFile={null}")])
        .arg(format!("{user}@{ip}")).arg("exit").stdin(std::process::Stdio::null());
    let out = tokio::time::timeout(std::time::Duration::from_secs(25), o.output()).await;
    let log = match out {
        Ok(r) => String::from_utf8_lossy(&r.map_err(|e| format!("ssh اجرا نشد (OpenSSH Client ویندوز نصب است؟) {e}"))?.stderr).into_owned(),
        Err(_) => "timed out".into(),
    };
    let (clean, verdict) = classify_ssh(&log);
    let banner = log.lines().find(|l| l.contains("Remote protocol version")).map(|l| l.replace("debug1: ", ""));
    let auth = log.lines().find(|l| l.contains("Authentications that can continue")).map(|l| l.replace("debug1: ", ""));
    let key = log.lines().find(|l| l.contains("Server host key:")).map(|l| l.replace("debug1: ", ""));
    Ok(json!({ "clean": clean, "verdict": verdict, "key": key, "banner": banner, "auth": auth, "time": crate::net::ms(t), "log": log }))
}
fn classify_ssh(log: &str) -> (bool, &'static str) {
    if log.contains("Server host key:") { (true, "تمیز: تا مرحله‌ی تأیید کلید رسید") }
    else if log.contains("Connection refused") { (false, "پورت SSH بسته است") }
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
    WebviewWindowBuilder::new(&app, label, WebviewUrl::External(u)).title("NetScope").inner_size(1100.0, 760.0)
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
