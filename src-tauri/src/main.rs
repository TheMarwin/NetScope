#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod hiddify;
mod monitor;
mod net;
mod store;
mod system;
mod vpn;

use tauri::{menu::{Menu, MenuItem}, tray::TrayIconBuilder, AppHandle, Manager, WindowEvent};

fn show(app: &AppHandle) {
    if let Some(w) = app.get_webview_window("main") { let _ = w.show(); let _ = w.unminimize(); let _ = w.set_focus(); }
}

fn main() {
    tauri::Builder::default()
        .plugin(tauri_plugin_notification::init())
        .setup(|app| {
            // the identifier stays from v0.1 so saved data carries over
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            if let Ok(f) = std::fs::OpenOptions::new().create(true).append(true).open(dir.join("netscope.log")) {
                let _ = tracing_subscriber::fmt().with_ansi(false).with_writer(std::sync::Mutex::new(f)).try_init();
            }
            app.manage(store::Db::open(&dir.join("radar.db"))?);
            let menu = Menu::with_items(app, &[&MenuItem::with_id(app, "show", "نمایش NetScope", true, None::<&str>)?, &MenuItem::with_id(app, "quit", "خروج", true, None::<&str>)?])?;
            TrayIconBuilder::new().icon(app.default_window_icon().ok_or("icon")?.clone()).tooltip("NetScope").menu(&menu)
                .on_menu_event(|app, e| match e.id.as_ref() { "quit" => app.exit(0), _ => show(app) })
                .on_tray_icon_event(|t, e| if let tauri::tray::TrayIconEvent::DoubleClick { .. } = e { show(t.app_handle()) })
                .build(app)?;
            tauri::async_runtime::spawn(monitor::run(app.handle().clone()));
            tracing::info!("NetScope started");
            Ok(())
        })
        .on_window_event(|w, e| {
            if let WindowEvent::CloseRequested { api, .. } = e {
                // closing the main window keeps monitoring alive in the tray when the user asked for it
                if w.label() == "main" {
                    if w.state::<store::Db>().get("background").as_deref() == Some("true") { api.prevent_close(); let _ = w.hide(); }
                    else { w.app_handle().exit(0); }
                }
            }
        })
        .invoke_handler(tauri::generate_handler![
            net::dns_test, net::dns_probe, net::dns_records, net::ping, net::tcp_ping, net::http_check, net::http_get, net::speed_test,
            net::checkhost, net::subdomains, net::tls_probe, net::trace, net::mtu,
            vpn::parse_config, vpn::xray_test, vpn::stability,
            hiddify::share,
            system::adapters, system::dns_set, system::dns_reset, system::tz_get, system::tz_set, system::tz_list, system::toolbox, system::ssh_test, system::open_site,
            store::kv_get, store::kv_set, store::history_add, store::history_list, store::history_delete, store::history_prune, store::events_list, store::export_file,
        ])
        .run(tauri::generate_context!())
        .expect("failed to start NetScope");
}
