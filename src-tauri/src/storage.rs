use chrono::Utc;
use serde::{Deserialize, Serialize};
use std::collections::HashMap;
use std::fs;
use std::path::PathBuf;
use std::sync::atomic::{AtomicU64, Ordering};

static ID_COUNTER: AtomicU64 = AtomicU64::new(1);

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct HistoryEntry {
    pub id: String,
    pub timestamp: String,
    pub category: String,
    pub title: String,
    pub details: String,
    pub reversible: bool,
    pub revert_kind: Option<String>,
    pub revert_target: Option<String>,
    pub revert_value: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
#[serde(tag = "kind", content = "value")]
pub enum SavedRegValue {
    Dword(u32),
    Sz(String),
    Binary(Vec<u8>),
}

pub fn data_dir() -> Result<PathBuf, String> {
    let base = std::env::var_os("LOCALAPPDATA")
        .map(PathBuf::from)
        .unwrap_or_else(std::env::temp_dir);
    let dir = base.join("SettUp");
    if !dir.exists() {
        fs::create_dir_all(&dir)
            .map_err(|e| format!("Não foi possível criar pasta de dados SettUp: {}", e))?;
    }
    Ok(dir)
}

fn history_path() -> Result<PathBuf, String> {
    Ok(data_dir()?.join("history.json"))
}

fn backup_path() -> Result<PathBuf, String> {
    Ok(data_dir()?.join("backup.json"))
}

pub fn next_id() -> String {
    let seq = ID_COUNTER.fetch_add(1, Ordering::Relaxed);
    format!("{}-{}", Utc::now().timestamp_millis(), seq)
}

pub fn load_history() -> Result<Vec<HistoryEntry>, String> {
    let path = history_path()?;
    if !path.exists() {
        return Ok(Vec::new());
    }
    let raw = fs::read_to_string(&path)
        .map_err(|e| format!("Falha ao ler histórico local: {}", e))?;
    if raw.trim().is_empty() {
        return Ok(Vec::new());
    }
    serde_json::from_str(&raw).map_err(|e| format!("Histórico local inválido: {}", e))
}

pub fn save_history(entries: &[HistoryEntry]) -> Result<(), String> {
    let path = history_path()?;
    let json = serde_json::to_string_pretty(entries)
        .map_err(|e| format!("Falha ao serializar histórico: {}", e))?;
    fs::write(&path, json).map_err(|e| format!("Falha ao salvar histórico local: {}", e))
}

pub fn append_history(
    category: &str,
    title: &str,
    details: &str,
    reversible: bool,
    revert_kind: Option<&str>,
    revert_target: Option<&str>,
    revert_value: Option<&str>,
) -> Result<HistoryEntry, String> {
    let mut entries = load_history().unwrap_or_default();
    let entry = HistoryEntry {
        id: next_id(),
        timestamp: Utc::now().to_rfc3339(),
        category: category.to_string(),
        title: title.to_string(),
        details: details.to_string(),
        reversible,
        revert_kind: revert_kind.map(str::to_string),
        revert_target: revert_target.map(str::to_string),
        revert_value: revert_value.map(str::to_string),
    };
    entries.insert(0, entry.clone());
    // Limita a 200 registros para manter o arquivo sempre leve.
    if entries.len() > 200 {
        entries.truncate(200);
    }
    save_history(&entries)?;
    Ok(entry)
}

pub fn mark_history_reverted(id: &str) -> Result<(), String> {
    let mut entries = load_history()?;
    if let Some(entry) = entries.iter_mut().find(|item| item.id == id) {
        entry.reversible = false;
        entry.details = format!("{} (Revertido)", entry.details);
    }
    save_history(&entries)
}

pub fn clear_history() -> Result<(), String> {
    let path = history_path()?;
    if path.exists() {
        fs::write(&path, "[]").map_err(|e| format!("Falha ao limpar histórico: {}", e))?;
    }
    Ok(())
}

pub fn load_backup() -> Result<HashMap<String, Option<SavedRegValue>>, String> {
    let path = backup_path()?;
    if !path.exists() {
        return Ok(HashMap::new());
    }
    let raw = fs::read_to_string(&path)
        .map_err(|e| format!("Falha ao ler backup local: {}", e))?;
    if raw.trim().is_empty() {
        return Ok(HashMap::new());
    }
    serde_json::from_str(&raw).map_err(|e| format!("Backup local inválido: {}", e))
}

pub fn save_backup_if_missing(key: &str, value: Option<SavedRegValue>) -> Result<(), String> {
    let mut map = load_backup().unwrap_or_default();
    if !map.contains_key(key) {
        map.insert(key.to_string(), value);
        let path = backup_path()?;
        let json = serde_json::to_string_pretty(&map)
            .map_err(|e| format!("Falha ao serializar backup: {}", e))?;
        fs::write(&path, json).map_err(|e| format!("Falha ao gravar backup: {}", e))?;
    }
    Ok(())
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn history_entry_roundtrip_json() {
        let entry = HistoryEntry {
            id: "123-1".to_string(),
            timestamp: "2026-12-29T18:00:00Z".to_string(),
            category: "tweaks".to_string(),
            title: "ID de publicidade".to_string(),
            details: "Otimizado".to_string(),
            reversible: true,
            revert_kind: Some("tweak".to_string()),
            revert_target: Some("advertising_id".to_string()),
            revert_value: Some("false".to_string()),
        };

        let json = serde_json::to_string(&entry).expect("serialize");
        let parsed: HistoryEntry = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(parsed.id, "123-1");
        assert_eq!(parsed.category, "tweaks");
        assert!(parsed.reversible);
        assert_eq!(parsed.revert_target.as_deref(), Some("advertising_id"));
    }

    #[test]
    fn saved_reg_value_roundtrip_json() {
        let dword = SavedRegValue::Dword(1);
        let sz = SavedRegValue::Sz("0".to_string());
        let json = serde_json::to_string(&vec![dword.clone(), sz.clone()]).expect("serialize");
        let parsed: Vec<SavedRegValue> = serde_json::from_str(&json).expect("deserialize");
        assert_eq!(parsed, vec![dword, sz]);
    }
}
