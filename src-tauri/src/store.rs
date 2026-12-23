use rusqlite::{params, Connection, OptionalExtension};
use std::sync::Mutex;
use tauri::State;

pub struct Db(Mutex<Connection>);

impl Db {
    pub fn open(path: &std::path::Path) -> rusqlite::Result<Self> {
        let c = Connection::open(path)?;
        c.execute_batch("CREATE TABLE IF NOT EXISTS kv(k TEXT PRIMARY KEY, v TEXT NOT NULL);
            CREATE TABLE IF NOT EXISTS history(id INTEGER PRIMARY KEY, ts INTEGER NOT NULL DEFAULT (unixepoch()), kind TEXT NOT NULL, data TEXT NOT NULL);")?;
        Ok(Db(Mutex::new(c)))
    }
}
fn s<E: ToString>(e: E) -> String { e.to_string() }

#[tauri::command]
pub fn kv_get(db: State<Db>, key: String) -> Result<Option<String>, String> {
    db.0.lock().map_err(s)?.query_row("SELECT v FROM kv WHERE k=?1", [key], |r| r.get(0)).optional().map_err(s)
}
#[tauri::command]
pub fn kv_set(db: State<Db>, key: String, value: String) -> Result<(), String> {
    db.0.lock().map_err(s)?.execute("INSERT INTO kv VALUES(?1,?2) ON CONFLICT(k) DO UPDATE SET v=?2", params![key, value]).map(|_| ()).map_err(s)
}
#[tauri::command]
pub fn history_add(db: State<Db>, kind: String, data: String) -> Result<(), String> {
    db.0.lock().map_err(s)?.execute("INSERT INTO history(kind,data) VALUES(?1,?2)", [kind, data]).map(|_| ()).map_err(s)
}
#[derive(serde::Serialize)]
pub struct Row { ts: i64, kind: String, data: String }
#[tauri::command]
pub fn history_list(db: State<Db>, limit: u32) -> Result<Vec<Row>, String> {
    let c = db.0.lock().map_err(s)?;
    let mut q = c.prepare("SELECT ts,kind,data FROM history ORDER BY id DESC LIMIT ?1").map_err(s)?;
    let rows = q.query_map([limit], |r| Ok(Row { ts: r.get(0)?, kind: r.get(1)?, data: r.get(2)? })).map_err(s)?;
    rows.collect::<Result<_, _>>().map_err(s)
}
#[tauri::command]
pub fn history_clear(db: State<Db>) -> Result<(), String> {
    db.0.lock().map_err(s)?.execute("DELETE FROM history", []).map(|_| ()).map_err(s)
}
