use rusqlite::{params, Connection, OptionalExtension};
use std::sync::Mutex;
use tauri::{AppHandle, Manager, State};

pub struct Db(Mutex<Connection>);

/// Schema versions are applied in order and recorded in `user_version`.
const MIGRATIONS: &[&str] = &[
    "CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT NOT NULL);
     CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY, ts INTEGER NOT NULL DEFAULT (unixepoch()), kind TEXT NOT NULL, data TEXT NOT NULL);",
    "CREATE INDEX IF NOT EXISTS history_ts ON history(ts);
     CREATE INDEX IF NOT EXISTS history_kind ON history(kind, ts);
     CREATE TABLE events(id INTEGER PRIMARY KEY, ts INTEGER NOT NULL DEFAULT (unixepoch()), monitor TEXT NOT NULL, up INTEGER NOT NULL, detail TEXT NOT NULL);
     CREATE INDEX events_ts ON events(ts);",
];

pub fn migrate(c: &mut Connection) -> rusqlite::Result<()> {
    let v: usize = c.query_row("PRAGMA user_version", [], |r| r.get(0))?;
    for (i, sql) in MIGRATIONS.iter().enumerate().skip(v) {
        let tx = c.transaction()?;
        tx.execute_batch(sql)?;
        tx.pragma_update(None, "user_version", i + 1)?;
        tx.commit()?;
    }
    Ok(())
}

impl Db {
    pub fn open(path: &std::path::Path) -> rusqlite::Result<Self> {
        let mut c = Connection::open(path)?;
        migrate(&mut c)?;
        Ok(Db(Mutex::new(c)))
    }
    pub fn get(&self, key: &str) -> Option<String> {
        self.0.lock().ok()?.query_row("SELECT v FROM kv WHERE k=?1", [key], |r| r.get(0)).optional().ok()?
    }
    pub fn event(&self, monitor: &str, up: bool, detail: &str) {
        if let Ok(c) = self.0.lock() { let _ = c.execute("INSERT INTO events(monitor,up,detail) VALUES(?1,?2,?3)", params![monitor, up, detail]); }
    }
}
fn s<E: ToString>(e: E) -> String { e.to_string() }

#[tauri::command]
pub fn kv_get(db: State<Db>, key: String) -> Option<String> { db.get(&key) }
#[tauri::command]
pub fn kv_set(db: State<Db>, key: String, value: String) -> Result<(), String> {
    db.0.lock().map_err(s)?.execute("INSERT INTO kv VALUES(?1,?2) ON CONFLICT(k) DO UPDATE SET v=?2", params![key, value]).map(|_| ()).map_err(s)
}
#[tauri::command]
pub fn history_add(db: State<Db>, kind: String, data: String) -> Result<(), String> {
    db.0.lock().map_err(s)?.execute("INSERT INTO history(kind,data) VALUES(?1,?2)", [kind, data]).map(|_| ()).map_err(s)
}
#[derive(serde::Serialize)]
pub struct Row { id: i64, ts: i64, kind: String, data: String }
#[tauri::command]
pub fn history_list(db: State<Db>, limit: u32) -> Result<Vec<Row>, String> {
    let c = db.0.lock().map_err(s)?;
    let mut q = c.prepare("SELECT id,ts,kind,data FROM history ORDER BY id DESC LIMIT ?1").map_err(s)?;
    let rows = q.query_map([limit], |r| Ok(Row { id: r.get(0)?, ts: r.get(1)?, kind: r.get(2)?, data: r.get(3)? })).map_err(s)?;
    rows.collect::<Result<_, _>>().map_err(s)
}
#[tauri::command]
pub fn history_delete(db: State<Db>, ids: Vec<i64>) -> Result<(), String> {
    let mut c = db.0.lock().map_err(s)?;
    let tx = c.transaction().map_err(s)?;
    for id in ids { tx.execute("DELETE FROM history WHERE id=?1", [id]).map_err(s)?; }
    tx.commit().map_err(s)
}
#[tauri::command]
pub fn history_prune(db: State<Db>, days: u32) -> Result<(), String> {
    if days == 0 { return Ok(()); }
    let c = db.0.lock().map_err(s)?;
    for t in ["history", "events"] {
        c.execute(&format!("DELETE FROM {t} WHERE ts < unixepoch() - ?1"), [i64::from(days) * 86400]).map_err(s)?;
    }
    Ok(())
}
#[derive(serde::Serialize)]
pub struct Event { ts: i64, monitor: String, up: bool, detail: String }
#[tauri::command]
pub fn events_list(db: State<Db>, limit: u32) -> Result<Vec<Event>, String> {
    let c = db.0.lock().map_err(s)?;
    let mut q = c.prepare("SELECT ts,monitor,up,detail FROM events ORDER BY id DESC LIMIT ?1").map_err(s)?;
    let rows = q.query_map([limit], |r| Ok(Event { ts: r.get(0)?, monitor: r.get(1)?, up: r.get(2)?, detail: r.get(3)? })).map_err(s)?;
    rows.collect::<Result<_, _>>().map_err(s)
}

pub fn safe_name(n: &str) -> String {
    n.chars().filter(|c| c.is_alphanumeric() || " ._-".contains(*c)).collect::<String>().trim_start_matches(['.', ' ']).to_string()
}
/// Writes into the Downloads folder and returns the full path; never overwrites.
#[tauri::command]
pub fn export_file(app: AppHandle, name: String, content: String) -> Result<String, String> {
    let dir = app.path().download_dir().map_err(s)?;
    let name = safe_name(&name);
    if name.is_empty() { return Err("نام فایل نامعتبر".into()); }
    let mut path = dir.join(&name);
    let mut i = 1;
    while path.exists() { path = dir.join(format!("{i}-{name}")); i += 1; }
    std::fs::write(&path, content).map_err(s)?;
    Ok(path.display().to_string())
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn migrates_a_v01_database_without_losing_data() {
        let mut c = Connection::open_in_memory().unwrap();
        c.execute_batch(MIGRATIONS[0]).unwrap();
        c.execute("INSERT INTO kv VALUES('a','1')", []).unwrap();
        migrate(&mut c).unwrap();
        migrate(&mut c).unwrap();
        let v: String = c.query_row("SELECT v FROM kv WHERE k='a'", [], |r| r.get(0)).unwrap();
        assert_eq!(v, "1");
        c.execute("INSERT INTO events(monitor,up,detail) VALUES('m',0,'x')", []).unwrap();
    }
    #[test]
    fn export_names_cannot_escape() { assert_eq!(safe_name("../..\\a b.csv"), "a b.csv"); }
}
