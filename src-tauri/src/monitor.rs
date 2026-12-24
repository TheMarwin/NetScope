//! Background monitoring runs in Rust so a minimised or hidden window cannot throttle it.
use crate::{net, store::Db};
use serde::Deserialize;
use std::{collections::HashMap, sync::Arc, time::{Duration, Instant}};
use tauri::{AppHandle, Emitter, Manager};
use tauri_plugin_notification::NotificationExt;
use tokio::sync::{Mutex, Semaphore};

#[derive(Deserialize, Clone)]
pub struct Monitor { id: String, name: String, kind: String, target: String, interval: u64, fails: u32, enabled: bool }

#[derive(Default)]
struct State { last: Option<Instant>, streak: u32, down: bool, busy: bool }

/// Returns Some(up) only when the reported state flips.
fn step(streak: &mut u32, down: &mut bool, ok: bool, threshold: u32) -> Option<bool> {
    if ok {
        *streak = 0;
        if std::mem::replace(down, false) { return Some(true); }
    } else {
        *streak += 1;
        if !*down && *streak >= threshold.max(1) { *down = true; return Some(false); }
    }
    None
}

async fn check(m: &Monitor) -> (bool, String) {
    match m.kind.as_str() {
        "tcp" => {
            let (h, p) = m.target.rsplit_once(':').unwrap_or((&m.target, "443"));
            match net::tcp_ping(h.trim_matches(['[', ']']).into(), p.parse().unwrap_or(443)).await { Ok(t) => (true, format!("{t} ms")), Err(e) => (false, e) }
        }
        "http" => match net::http_check(m.target.clone(), "system".into()).await {
            Ok(r) => (r.ok, format!("{} {}", r.status.map_or(String::new(), |s| s.to_string()), r.verdict)),
            Err(e) => (false, e),
        },
        "dns" => match net::dns_probe(m.target.clone(), "www.google.com".into()).await { Ok(t) => (true, format!("{t} ms")), Err(e) => (false, e) },
        _ => match net::ping(m.target.clone(), 2, m.target.contains(':')).await {
            Ok(p) => (p.received > 0, p.avg.map_or("بی‌پاسخ".into(), |a| format!("{a} ms"))),
            Err(e) => (false, e),
        },
    }
}

pub async fn run(app: AppHandle) {
    let states: Arc<Mutex<HashMap<String, State>>> = Default::default();
    let limit = Arc::new(Semaphore::new(3));
    loop {
        tokio::time::sleep(Duration::from_secs(3)).await;
        let db = app.state::<Db>();
        if db.get("monitoring.paused").as_deref() == Some("true") { continue; }
        let list: Vec<Monitor> = db.get("monitors").and_then(|v| serde_json::from_str(&v).ok()).unwrap_or_default();
        for m in list.into_iter().filter(|m| m.enabled).take(50) {
            {
                let mut all = states.lock().await;
                let st = all.entry(m.id.clone()).or_default();
                if st.busy || st.last.is_some_and(|t| t.elapsed().as_secs() < m.interval.max(15)) { continue; }
                st.busy = true;
                st.last = Some(Instant::now());
            }
            let (app, states, limit) = (app.clone(), states.clone(), limit.clone());
            tauri::async_runtime::spawn(async move {
                let Ok(_permit) = limit.acquire().await else { return };
                let (ok, detail) = check(&m).await;
                let changed = {
                    let mut all = states.lock().await;
                    let st = all.entry(m.id.clone()).or_default();
                    st.busy = false;
                    step(&mut st.streak, &mut st.down, ok, m.fails)
                };
                let _ = app.emit("monitor", serde_json::json!({ "id": m.id, "ok": ok, "detail": detail, "changed": changed }));
                if let Some(up) = changed {
                    app.state::<Db>().event(&m.name, up, &detail);
                    tracing::warn!(monitor = %m.name, up, "state changed");
                    if app.state::<Db>().get("notify").as_deref() != Some("false") {
                        let title = if up { format!("{} دوباره وصل شد", m.name) } else { format!("{} قطع شد", m.name) };
                        let _ = app.notification().builder().title(title).body(detail).show();
                    }
                }
            });
        }
    }
}

#[cfg(test)]
mod tests {
    #[test]
    fn alerts_once_after_threshold_and_once_on_recovery() {
        let (mut s, mut d) = (0, false);
        let got: Vec<_> = [false, false, false, false, true, true].iter().map(|&ok| super::step(&mut s, &mut d, ok, 3)).collect();
        assert_eq!(got, [None, None, Some(false), None, Some(true), None]);
    }
}
