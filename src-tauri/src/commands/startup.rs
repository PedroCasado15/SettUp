use crate::storage::append_history;
use serde::{Deserialize, Serialize};
use std::path::{Path, PathBuf};

const RUN_PATH: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const APPROVED_PATH: &str = r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";

const EXECUTABLE_EXTENSIONS: &[&str] = &[
    ".exe", ".bat", ".cmd", ".com", ".vbs", ".ps1", ".lnk", ".msc",
];

#[derive(Debug, Clone, Serialize)]
pub struct StartupItem {
    pub scope: String, // "user" | "machine"
    pub name: String,
    pub command: String,
    pub enabled: bool,
    pub requires_admin: bool,
    pub target_missing: bool,
    pub resolved_path: Option<String>,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct StartupRestorePayload {
    pub command: String,
    pub enabled: bool,
}

pub fn decode_startup_approved(bytes: Option<&[u8]>) -> bool {
    match bytes {
        Some(data) if !data.is_empty() => data[0] % 2 == 0,
        _ => true,
    }
}

pub fn encode_startup_approved(enabled: bool) -> [u8; 12] {
    let mut bytes = [0u8; 12];
    bytes[0] = if enabled { 0x02 } else { 0x03 };
    bytes
}

pub fn expand_env_vars_with<F>(input: &str, lookup: F) -> String
where
    F: Fn(&str) -> Option<String>,
{
    let mut result = String::with_capacity(input.len());
    let chars: Vec<char> = input.chars().collect();
    let mut i = 0;
    while i < chars.len() {
        if chars[i] == '%' {
            if let Some(rel_end) = chars[i + 1..].iter().position(|&c| c == '%') {
                let end = i + 1 + rel_end;
                let var_name: String = chars[i + 1..end].iter().collect();
                if !var_name.is_empty() {
                    if let Some(val) = lookup(&var_name) {
                        result.push_str(&val);
                        i = end + 1;
                        continue;
                    }
                }
            }
        }
        result.push(chars[i]);
        i += 1;
    }
    result
}

pub fn expand_env_vars(input: &str) -> String {
    expand_env_vars_with(input, |name| std::env::var(name).ok())
}

pub fn extract_executable_path(command: &str) -> Option<String> {
    let trimmed = command.trim();
    if trimmed.is_empty() {
        return None;
    }

    if let Some(after_quote) = trimmed.strip_prefix('"') {
        let end = after_quote.find('"').unwrap_or(after_quote.len());
        let path = after_quote[..end].trim();
        return if path.is_empty() {
            None
        } else {
            Some(path.to_string())
        };
    }

    if Path::new(trimmed).exists() {
        return Some(trimmed.to_string());
    }

    let lower = trimmed.to_ascii_lowercase();
    let mut best_end: Option<usize> = None;
    for ext in EXECUTABLE_EXTENSIONS {
        let mut search_from = 0;
        while let Some(pos) = lower[search_from..].find(ext) {
            let start_idx = search_from + pos;
            let end_idx = start_idx + ext.len();
            let boundary_ok = end_idx == lower.len()
                || lower[end_idx..]
                    .chars()
                    .next()
                    .map(|c| c.is_whitespace())
                    .unwrap_or(false);
            if boundary_ok {
                if best_end.map_or(true, |b| end_idx < b) {
                    best_end = Some(end_idx);
                }
                break;
            }
            search_from = end_idx;
        }
    }

    if let Some(end) = best_end {
        return Some(trimmed[..end].trim().to_string());
    }

    trimmed
        .split_whitespace()
        .next()
        .map(str::to_string)
        .filter(|s| !s.is_empty())
}

fn find_in_system_paths(exe_name: &str) -> Option<PathBuf> {
    let has_ext = Path::new(exe_name).extension().is_some();
    let mut candidates_names = vec![exe_name.to_string()];
    if !has_ext {
        candidates_names.push(format!("{}.exe", exe_name));
    }

    let mut search_dirs: Vec<PathBuf> = Vec::new();
    if let Ok(windir) = std::env::var("WINDIR") {
        let w = PathBuf::from(windir);
        search_dirs.push(w.join("System32"));
        search_dirs.push(w.join("SysWOW64"));
        search_dirs.push(w);
    }
    if let Ok(path_var) = std::env::var("PATH") {
        for dir in path_var.split(';') {
            let d = dir.trim();
            if !d.is_empty() {
                search_dirs.push(PathBuf::from(d));
            }
        }
    }

    for dir in search_dirs {
        for name in &candidates_names {
            let candidate = dir.join(name);
            if candidate.exists() {
                return Some(candidate);
            }
        }
    }
    None
}

pub fn check_target_missing(command: &str) -> (bool, Option<String>) {
    let Some(raw_exe) = extract_executable_path(command) else {
        return (false, None);
    };
    let expanded = expand_env_vars(&raw_exe);

    // Caminhos de rede (UNC) são tratados como presentes para evitar falsos positivos offline.
    if expanded.starts_with(r"\\") {
        return (false, Some(expanded));
    }

    let looks_like_path =
        expanded.contains('\\') || expanded.contains('/') || expanded.contains(':');
    if looks_like_path {
        let exists = Path::new(&expanded).exists();
        return (!exists, Some(expanded));
    }

    if let Some(found) = find_in_system_paths(&expanded) {
        (false, Some(found.to_string_lossy().to_string()))
    } else {
        (true, Some(expanded))
    }
}

#[cfg(target_os = "windows")]
fn read_hive_items(scope: &str, requires_admin: bool) -> Vec<StartupItem> {
    use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ};
    use winreg::RegKey;

    let root = if scope == "user" {
        RegKey::predef(HKEY_CURRENT_USER)
    } else {
        RegKey::predef(HKEY_LOCAL_MACHINE)
    };

    let Ok(run_key) = root.open_subkey_with_flags(RUN_PATH, KEY_READ) else {
        return Vec::new();
    };
    let approved_key = root.open_subkey_with_flags(APPROVED_PATH, KEY_READ).ok();

    let mut items = Vec::new();
    for entry in run_key.enum_values().flatten() {
        let (name, value) = entry;
        let command = value.to_string();
        let raw_bytes = approved_key
            .as_ref()
            .and_then(|ak| ak.get_raw_value(&name).ok())
            .map(|rv| rv.bytes);
        let enabled = decode_startup_approved(raw_bytes.as_deref());
        let (target_missing, resolved_path) = check_target_missing(&command);
        items.push(StartupItem {
            scope: scope.to_string(),
            name,
            command,
            enabled,
            requires_admin,
            target_missing,
            resolved_path,
        });
    }
    items
}

#[tauri::command]
pub fn list_startup_items() -> Result<Vec<StartupItem>, String> {
    #[cfg(target_os = "windows")]
    {
        let mut items = read_hive_items("user", false);
        items.extend(read_hive_items("machine", true));
        items.sort_by(|a, b| a.name.to_lowercase().cmp(&b.name.to_lowercase()));
        Ok(items)
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(Vec::new())
    }
}

pub fn set_startup_enabled_internal(
    scope: &str,
    name: &str,
    enabled: bool,
    record_history: bool,
) -> Result<StartupItem, String> {
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::RegType::REG_BINARY;
        use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_SET_VALUE};
        use winreg::{RegKey, RegValue};

        if scope != "user" && scope != "machine" {
            return Err("Escopo de inicialização inválido.".to_string());
        }
        if scope == "machine" && !crate::commands::system::check_is_admin() {
            return Err(
                "Este item pertence à máquina (HKLM). Reinicie o SettUp como Administrador para alterá-lo."
                    .to_string(),
            );
        }

        let root = if scope == "user" {
            RegKey::predef(HKEY_CURRENT_USER)
        } else {
            RegKey::predef(HKEY_LOCAL_MACHINE)
        };

        let run_key = root
            .open_subkey_with_flags(RUN_PATH, KEY_READ)
            .map_err(|e| format!("Não foi possível abrir a chave Run: {}", e))?;
        let command: String = run_key
            .get_value(name)
            .map_err(|_| format!("Programa '{}' não encontrado na inicialização.", name))?;

        let (approved_key, _) = root
            .create_subkey_with_flags(APPROVED_PATH, KEY_READ | KEY_SET_VALUE)
            .map_err(|e| format!("Permissão negada em StartupApproved: {}", e))?;

        let prev_enabled = approved_key
            .get_raw_value(name)
            .ok()
            .map(|rv| decode_startup_approved(Some(&rv.bytes)))
            .unwrap_or(true);

        let payload = encode_startup_approved(enabled);
        let reg_value = RegValue {
            bytes: payload.to_vec().into(),
            vtype: REG_BINARY,
        };
        approved_key
            .set_raw_value(name, &reg_value)
            .map_err(|e| format!("Falha ao atualizar inicialização de '{}': {}", name, e))?;

        if record_history {
            let state_label = if enabled { "Ativado" } else { "Desativado" };
            let target = format!("{}:{}", scope, name);
            let _ = append_history(
                "startup",
                &format!("Inicialização: {}", name),
                &format!("{} na inicialização do Windows", state_label),
                true,
                Some("startup"),
                Some(&target),
                Some(if prev_enabled { "true" } else { "false" }),
            );
        }

        let (target_missing, resolved_path) = check_target_missing(&command);
        Ok(StartupItem {
            scope: scope.to_string(),
            name: name.to_string(),
            command,
            enabled,
            requires_admin: scope == "machine",
            target_missing,
            resolved_path,
        })
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (scope, name, enabled, record_history);
        Err("Disponível apenas no Windows.".to_string())
    }
}

#[tauri::command]
pub fn toggle_startup_item(
    scope: String,
    name: String,
    enabled: bool,
) -> Result<StartupItem, String> {
    set_startup_enabled_internal(&scope, &name, enabled, true)
}

#[tauri::command]
pub fn remove_orphan_startup_item(scope: String, name: String) -> Result<String, String> {
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_READ, KEY_SET_VALUE};
        use winreg::RegKey;

        if scope != "user" && scope != "machine" {
            return Err("Escopo de inicialização inválido.".to_string());
        }
        if scope == "machine" && !crate::commands::system::check_is_admin() {
            return Err(
                "Este item pertence à máquina (HKLM). Reinicie o SettUp como Administrador para removê-lo."
                    .to_string(),
            );
        }

        let root = if scope == "user" {
            RegKey::predef(HKEY_CURRENT_USER)
        } else {
            RegKey::predef(HKEY_LOCAL_MACHINE)
        };

        let run_key = root
            .open_subkey_with_flags(RUN_PATH, KEY_READ | KEY_SET_VALUE)
            .map_err(|e| format!("Não foi possível abrir a chave Run para edição: {}", e))?;

        let command: String = run_key
            .get_value(&name)
            .map_err(|_| format!("Programa '{}' não encontrado na inicialização.", name))?;

        let (target_missing, _) = check_target_missing(&command);
        if !target_missing {
            return Err(
                "Este item aponta para um arquivo existente e não é uma entrada órfã.".to_string(),
            );
        }

        let enabled = root
            .open_subkey_with_flags(APPROVED_PATH, KEY_READ)
            .ok()
            .and_then(|ak| ak.get_raw_value(&name).ok())
            .map(|rv| decode_startup_approved(Some(&rv.bytes)))
            .unwrap_or(true);

        run_key
            .delete_value(&name)
            .map_err(|e| format!("Falha ao remover '{}' do Registro: {}", name, e))?;

        if let Ok(approved_key) = root.open_subkey_with_flags(APPROVED_PATH, KEY_SET_VALUE) {
            let _ = approved_key.delete_value(&name);
        }

        let payload_json = serde_json::to_string(&StartupRestorePayload { command, enabled })
            .map_err(|e| format!("Falha ao preparar backup para reversão: {}", e))?;
        let target = format!("{}:{}", scope, name);
        let scope_label = if scope == "machine" { "HKLM" } else { "HKCU" };
        let _ = append_history(
            "startup",
            &format!("Entrada órfã removida: {}", name),
            &format!("Removida do Registro ({})", scope_label),
            true,
            Some("startup_restore"),
            Some(&target),
            Some(&payload_json),
        );

        Ok(format!(
            "Entrada órfã '{}' removida com sucesso. Você pode restaurá-la pelo Histórico se precisar.",
            name
        ))
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (scope, name);
        Err("Disponível apenas no Windows.".to_string())
    }
}

pub fn restore_startup_item_internal(
    scope: &str,
    name: &str,
    command: &str,
    enabled: bool,
) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE, KEY_SET_VALUE};
        use winreg::RegKey;

        if scope != "user" && scope != "machine" {
            return Err("Escopo de inicialização inválido.".to_string());
        }
        if scope == "machine" && !crate::commands::system::check_is_admin() {
            return Err(
                "Reinicie o SettUp como Administrador para restaurar este item de sistema (HKLM)."
                    .to_string(),
            );
        }

        let root = if scope == "user" {
            RegKey::predef(HKEY_CURRENT_USER)
        } else {
            RegKey::predef(HKEY_LOCAL_MACHINE)
        };

        let (run_key, _) = root
            .create_subkey_with_flags(RUN_PATH, KEY_SET_VALUE)
            .map_err(|e| format!("Falha ao abrir chave Run para restauração: {}", e))?;
        run_key
            .set_value(name, &command)
            .map_err(|e| format!("Falha ao restaurar '{}': {}", name, e))?;

        let _ = set_startup_enabled_internal(scope, name, enabled, false)?;
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (scope, name, command, enabled);
        Err("Disponível apenas no Windows.".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::{
        check_target_missing, decode_startup_approved, encode_startup_approved,
        expand_env_vars_with, extract_executable_path,
    };

    #[test]
    fn decodes_startup_approved_flags() {
        assert!(decode_startup_approved(None));
        assert!(decode_startup_approved(Some(&[])));
        assert!(decode_startup_approved(Some(&[0x02, 0, 0, 0])));
        assert!(decode_startup_approved(Some(&[0x06, 0, 0, 0])));
        assert!(!decode_startup_approved(Some(&[0x03, 0, 0, 0])));
        assert!(!decode_startup_approved(Some(&[0x01, 0, 0, 0])));
    }

    #[test]
    fn encodes_startup_approved_bytes() {
        let on = encode_startup_approved(true);
        let off = encode_startup_approved(false);
        assert_eq!(on.len(), 12);
        assert_eq!(on[0], 0x02);
        assert_eq!(off.len(), 12);
        assert_eq!(off[0], 0x03);
        assert!(decode_startup_approved(Some(&on)));
        assert!(!decode_startup_approved(Some(&off)));
    }

    #[test]
    fn extracts_quoted_and_unquoted_executable_paths() {
        assert_eq!(
            extract_executable_path(r#""C:\Program Files\Discord\Update.exe" --processStart Discord.exe"#),
            Some(r"C:\Program Files\Discord\Update.exe".to_string())
        );
        assert_eq!(
            extract_executable_path(r"C:\Program Files\My App\launcher.exe --minimized"),
            Some(r"C:\Program Files\My App\launcher.exe".to_string())
        );
        assert_eq!(
            extract_executable_path("SecurityHealthSystray.exe"),
            Some("SecurityHealthSystray.exe".to_string())
        );
        assert_eq!(
            extract_executable_path(r"C:\OldTool\script.vbs /silent"),
            Some(r"C:\OldTool\script.vbs".to_string())
        );
        assert_eq!(extract_executable_path("   "), None);
    }

    #[test]
    fn expands_environment_variables() {
        let expanded = expand_env_vars_with(r"%LOCALAPPDATA%\App\app.exe", |var| {
            if var == "LOCALAPPDATA" {
                Some(r"C:\Users\Teste\AppData\Local".to_string())
            } else {
                None
            }
        });
        assert_eq!(expanded, r"C:\Users\Teste\AppData\Local\App\app.exe");
    }

    #[test]
    fn treats_unc_paths_as_non_missing() {
        let (missing, resolved) = check_target_missing(r#""\\server\share\tool.exe" --bg"#);
        assert!(!missing);
        assert_eq!(resolved.as_deref(), Some(r"\\server\share\tool.exe"));
    }
}
