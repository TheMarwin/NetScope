#![cfg_attr(not(debug_assertions), windows_subsystem = "windows")]
mod net;
mod store;
mod system;
mod vpn;

use tauri::Manager;

fn main() {
    tauri::Builder::default()
        .setup(|app| {
            let dir = app.path().app_data_dir()?;
            std::fs::create_dir_all(&dir)?;
            app.manage(store::Db::open(&dir.join("radar.db"))?);
            Ok(())
        })
        .invoke_handler(tauri::generate_handler![
            net::dns_test, net::ping, net::tcp_ping, net::http_check, net::http_get, net::speed_test,
            net::checkhost, net::subdomains, net::tls_probe,
            vpn::parse_config, vpn::xray_test, vpn::stability,
            system::adapters, system::dns_set, system::dns_reset, system::tz_get, system::tz_set, system::ssh_test, system::open_site,
            store::kv_get, store::kv_set, store::history_add, store::history_list, store::history_clear,
        ])
        .run(tauri::generate_context!())
        .expect("failed to start Network Radar");
}
