use crate::commands::apps::list_winget_upgrades_blocking;
use crate::commands::cleaner::run_cleanup_internal;
use crate::commands::health::flush_dns_blocking;
use crate::storage::{append_history, data_dir};
use chrono::{DateTime, Duration, Utc};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};

const AUTORUN_REG_PATH: &str = r"Software\Microsoft\Windows\CurrentVersion\Run";
const AUTORUN_APPROVED_PATH: &str =
    r"Software\Microsoft\Windows\CurrentVersion\Explorer\StartupApproved\Run";
const AUTORUN_REG_NAME: &str = "SettUpAutorun";

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct AutomationConfig {
    pub enabled: bool,
    pub run_on_app_open: bool,
    pub run_on_windows_startup: bool,
    pub frequency: String, // "always" | "daily" | "weekly"
    pub clean_user_temp: bool,
    pub clean_shaders_and_thumbs: bool,
    pub flush_dns: bool,
    pub check_winget_updates: bool,
    pub empty_recycle_bin: bool,
    pub last_run_at: Option<String>,
    pub last_run_trigger: Option<String>,
    pub last_run_summary: Option<String>,
    pub last_winget_count: Option<usize>,
}

impl Default for AutomationConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            run_on_app_open: true,
            run_on_windows_startup: false,
            frequency: "daily".to_string(),
            clean_user_temp: true,
            clean_shaders_and_thumbs: true,
            flush_dns: false,
            check_winget_updates: true,
            empty_recycle_bin: false,
            last_run_at: None,
            last_run_trigger: None,
            last_run_summary: None,
            last_winget_count: None,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct AutomationStatus {
    pub config: AutomationConfig,
    pub startup_registered: bool,
    pub startup_path_matches_current_exe: bool,
    pub current_exe_path: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct AutomationRunResult {
    pub ran: bool,
    pub skipped_reason: Option<String>,
    pub trigger: String,
    pub freed_bytes: u64,
    pub deleted_files: u64,
    pub dns_flushed: bool,
    pub winget_updates_count: Option<usize>,
    pub summary: String,
    pub status: AutomationStatus,
}

pub fn is_valid_frequency(freq: &str) -> bool {
    matches!(freq, "always" | "daily" | "weekly")
}

pub fn should_run_for_frequency(
    frequency: &str,
    last_run_at: Option<&str>,
    now: DateTime<Utc>,
) -> bool {
    if frequency == "always" {
        return true;
    }
    let Some(last_str) = last_run_at else {
        return true;
    };
    let Ok(last_dt) = DateTime::parse_from_rfc3339(last_str) else {
        return true;
    };
    let elapsed = now.signed_duration_since(last_dt.with_timezone(&Utc));
    match frequency {
        "daily" => elapsed >= Duration::hours(24),
        "weekly" => elapsed >= Duration::days(7),
        _ => false,
    }
}

pub fn build_autorun_command(exe_path: &Path) -> String {
    format!("\"{}\" --autorun", exe_path.to_string_lossy())
}

fn config_path() -> Result<PathBuf, String> {
    Ok(data_dir()?.join("automation.json"))
}

pub fn load_automation_config() -> AutomationConfig {
    let Ok(path) = config_path() else {
        return AutomationConfig::default();
    };
    if !path.exists() {
        return AutomationConfig::default();
    }
    let Ok(raw) = fs::read_to_string(&path) else {
        return AutomationConfig::default();
    };
    serde_json::from_str(&raw).unwrap_or_default()
}

pub fn persist_automation_config(config: &AutomationConfig) -> Result<(), String> {
    let path = config_path()?;
    let json = serde_json::to_string_pretty(config)
        .map_err(|e| format!("Falha ao serializar configurações de automação: {}", e))?;
    fs::write(&path, json).map_err(|e| format!("Falha ao salvar automation.json: {}", e))
}

fn current_exe_string() -> String {
    std::env::current_exe()
        .map(|p| p.to_string_lossy().to_string())
        .unwrap_or_default()
}

#[cfg(target_os = "windows")]
fn inspect_windows_startup_entry() -> (bool, bool, String) {
    use winreg::enums::{HKEY_CURRENT_USER, KEY_READ};
    use winreg::RegKey;

    let current_exe = current_exe_string();
    let expected_cmd = if current_exe.is_empty() {
        String::new()
    } else {
        build_autorun_command(Path::new(&current_exe))
    };

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let Ok(run_key) = hkcu.open_subkey_with_flags(AUTORUN_REG_PATH, KEY_READ) else {
        return (false, false, current_exe);
    };

    match run_key.get_value::<String, _>(AUTORUN_REG_NAME) {
        Ok(val) => {
            let matches = !expected_cmd.is_empty()
                && val.trim().eq_ignore_ascii_case(expected_cmd.trim());
            (true, matches, current_exe)
        }
        Err(_) => (false, false, current_exe),
    }
}

#[cfg(not(target_os = "windows"))]
fn inspect_windows_startup_entry() -> (bool, bool, String) {
    (false, false, current_exe_string())
}

#[cfg(target_os = "windows")]
fn sync_windows_startup_entry(enable: bool) -> Result<(), String> {
    use winreg::enums::{HKEY_CURRENT_USER, KEY_SET_VALUE};
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    if enable {
        let exe = std::env::current_exe()
            .map_err(|e| format!("Não foi possível localizar o executável atual: {}", e))?;
        let cmd = build_autorun_command(&exe);
        let (run_key, _) = hkcu
            .create_subkey_with_flags(AUTORUN_REG_PATH, KEY_SET_VALUE)
            .map_err(|e| format!("Não foi possível registrar inicialização automática: {}", e))?;
        run_key
            .set_value(AUTORUN_REG_NAME, &cmd)
            .map_err(|e| format!("Falha ao gravar entrada SettUpAutorun: {}", e))?;
    } else {
        if let Ok(run_key) = hkcu.open_subkey_with_flags(AUTORUN_REG_PATH, KEY_SET_VALUE) {
            let _ = run_key.delete_value(AUTORUN_REG_NAME);
        }
        if let Ok(approved_key) =
            hkcu.open_subkey_with_flags(AUTORUN_APPROVED_PATH, KEY_SET_VALUE)
        {
            let _ = approved_key.delete_value(AUTORUN_REG_NAME);
        }
    }
    Ok(())
}

#[cfg(not(target_os = "windows"))]
fn sync_windows_startup_entry(_enable: bool) -> Result<(), String> {
    Ok(())
}

fn build_status(config: AutomationConfig) -> AutomationStatus {
    let (startup_registered, startup_path_matches_current_exe, current_exe_path) =
        inspect_windows_startup_entry();
    AutomationStatus {
        config,
        startup_registered,
        startup_path_matches_current_exe,
        current_exe_path,
    }
}

fn trigger_label(trigger: &str) -> &'static str {
    match trigger {
        "windows_startup" => "ao ligar o Windows",
        "app_open" => "ao abrir o SettUp",
        _ => "execução manual",
    }
}

pub fn execute_automation_blocking(
    trigger: &str,
    force: bool,
) -> Result<AutomationRunResult, String> {
    let mut config = load_automation_config();

    if !force {
        if !config.enabled {
            return Ok(AutomationRunResult {
                ran: false,
                skipped_reason: Some("Automações desativadas.".to_string()),
                trigger: trigger.to_string(),
                freed_bytes: 0,
                deleted_files: 0,
                dns_flushed: false,
                winget_updates_count: None,
                summary: "Ignorado: automações desativadas.".to_string(),
                status: build_status(config),
            });
        }
        if trigger == "app_open" && !config.run_on_app_open {
            return Ok(AutomationRunResult {
                ran: false,
                skipped_reason: Some("Execução ao abrir o app está desativada.".to_string()),
                trigger: trigger.to_string(),
                freed_bytes: 0,
                deleted_files: 0,
                dns_flushed: false,
                winget_updates_count: None,
                summary: "Ignorado.".to_string(),
                status: build_status(config),
            });
        }
        if trigger == "windows_startup" && !config.run_on_windows_startup {
            return Ok(AutomationRunResult {
                ran: false,
                skipped_reason: Some("Execução ao iniciar o Windows está desativada.".to_string()),
                trigger: trigger.to_string(),
                freed_bytes: 0,
                deleted_files: 0,
                dns_flushed: false,
                winget_updates_count: None,
                summary: "Ignorado.".to_string(),
                status: build_status(config),
            });
        }
        if !should_run_for_frequency(
            &config.frequency,
            config.last_run_at.as_deref(),
            Utc::now(),
        ) {
            return Ok(AutomationRunResult {
                ran: false,
                skipped_reason: Some("Já executado dentro da frequência configurada.".to_string()),
                trigger: trigger.to_string(),
                freed_bytes: 0,
                deleted_files: 0,
                dns_flushed: false,
                winget_updates_count: None,
                summary: "Ignorado: frequência ainda não atingida.".to_string(),
                status: build_status(config),
            });
        }
    }

    let mut categories: Vec<String> = Vec::new();
    if config.clean_user_temp {
        categories.push("user_temp".to_string());
    }
    if config.clean_shaders_and_thumbs {
        categories.push("directx_shader_cache".to_string());
        categories.push("thumbnail_cache".to_string());
    }
    if config.empty_recycle_bin {
        categories.push("recycle_bin".to_string());
    }

    let mut freed_bytes = 0u64;
    let mut deleted_files = 0u64;
    let mut summary_parts: Vec<String> = Vec::new();

    if !categories.is_empty() {
        if let Ok(report) = run_cleanup_internal(&categories, false) {
            freed_bytes = report.total_freed_bytes;
            deleted_files = report.total_deleted_files;
            let freed_mb = (freed_bytes as f64) / (1024.0 * 1024.0);
            summary_parts.push(format!(
                "{:.1} MB liberados ({} arquivos)",
                freed_mb, deleted_files
            ));
        }
    }

    let mut dns_flushed = false;
    if config.flush_dns {
        if let Ok(res) = flush_dns_blocking(false) {
            if res.success {
                dns_flushed = true;
                summary_parts.push("DNS limpo".to_string());
            }
        }
    }

    let mut winget_updates_count: Option<usize> = None;
    if config.check_winget_updates {
        if let Ok(res) = list_winget_upgrades_blocking() {
            if res.available {
                let count = res.apps.len();
                winget_updates_count = Some(count);
                config.last_winget_count = Some(count);
                summary_parts.push(format!("{} atualização(ões) WinGet", count));
            }
        }
    }

    let summary = if summary_parts.is_empty() {
        "Nenhuma tarefa selecionada para executar.".to_string()
    } else {
        summary_parts.join(" • ")
    };

    config.last_run_at = Some(Utc::now().to_rfc3339());
    config.last_run_trigger = Some(trigger.to_string());
    config.last_run_summary = Some(summary.clone());
    let _ = persist_automation_config(&config);

    let _ = append_history(
        "automation",
        &format!("Automação executada ({})", trigger_label(trigger)),
        &summary,
        false,
        None,
        None,
        None,
    );

    Ok(AutomationRunResult {
        ran: true,
        skipped_reason: None,
        trigger: trigger.to_string(),
        freed_bytes,
        deleted_files,
        dns_flushed,
        winget_updates_count,
        summary,
        status: build_status(config),
    })
}

pub fn run_autorun_headless() {
    let _ = execute_automation_blocking("windows_startup", false);
}

#[tauri::command]
pub fn get_automation_status() -> Result<AutomationStatus, String> {
    let config = load_automation_config();
    Ok(build_status(config))
}

#[tauri::command]
pub fn save_automation_config(mut config: AutomationConfig) -> Result<AutomationStatus, String> {
    if !is_valid_frequency(&config.frequency) {
        return Err("Frequência de automação inválida.".to_string());
    }

    let previous = load_automation_config();
    let prev_boot = previous.enabled && previous.run_on_windows_startup;
    let next_boot = config.enabled && config.run_on_windows_startup;

    // Preserva metadados da última execução gerenciados pelo backend.
    config.last_run_at = previous.last_run_at;
    config.last_run_trigger = previous.last_run_trigger;
    config.last_run_summary = previous.last_run_summary;
    config.last_winget_count = previous.last_winget_count;

    sync_windows_startup_entry(next_boot)?;
    persist_automation_config(&config)?;

    if prev_boot != next_boot {
        let _ = append_history(
            "automation",
            "Automação no boot do Windows",
            if next_boot {
                "Registrada em HKCU\\...\\Run (modo silencioso --autorun)"
            } else {
                "Removida da inicialização automática do Windows"
            },
            false,
            None,
            None,
            None,
        );
    }

    Ok(build_status(config))
}

#[tauri::command]
pub async fn run_automation_now(
    force: bool,
    trigger: Option<String>,
) -> Result<AutomationRunResult, String> {
    let trig = trigger.unwrap_or_else(|| "manual".to_string());
    tauri::async_runtime::spawn_blocking(move || execute_automation_blocking(&trig, force))
        .await
        .map_err(|e| format!("Falha interna ao executar automação: {}", e))?
}

#[cfg(test)]
mod tests {
    use super::{
        build_autorun_command, is_valid_frequency, should_run_for_frequency, AutomationConfig,
    };
    use chrono::{Duration, Utc};
    use std::path::Path;

    #[test]
    fn validates_allowed_frequencies() {
        assert!(is_valid_frequency("always"));
        assert!(is_valid_frequency("daily"));
        assert!(is_valid_frequency("weekly"));
        assert!(!is_valid_frequency("hourly"));
        assert!(!is_valid_frequency(""));
    }

    #[test]
    fn evaluates_frequency_cooldowns_correctly() {
        let now = Utc::now();
        assert!(should_run_for_frequency("always", None, now));
        assert!(should_run_for_frequency("daily", None, now));
        assert!(should_run_for_frequency("weekly", None, now));

        let two_hours_ago = (now - Duration::hours(2)).to_rfc3339();
        assert!(should_run_for_frequency("always", Some(&two_hours_ago), now));
        assert!(!should_run_for_frequency("daily", Some(&two_hours_ago), now));
        assert!(!should_run_for_frequency("weekly", Some(&two_hours_ago), now));

        let two_days_ago = (now - Duration::hours(48)).to_rfc3339();
        assert!(should_run_for_frequency("daily", Some(&two_days_ago), now));
        assert!(!should_run_for_frequency("weekly", Some(&two_days_ago), now));

        let eight_days_ago = (now - Duration::days(8)).to_rfc3339();
        assert!(should_run_for_frequency("weekly", Some(&eight_days_ago), now));
    }

    #[test]
    fn builds_quoted_autorun_command() {
        let path = Path::new(r"C:\Meus Programas\SettUp\settup.exe");
        assert_eq!(
            build_autorun_command(path),
            r#""C:\Meus Programas\SettUp\settup.exe" --autorun"#
        );
    }

    #[test]
    fn defaults_are_safe() {
        let cfg = AutomationConfig::default();
        assert!(!cfg.enabled);
        assert!(!cfg.run_on_windows_startup);
        assert!(!cfg.empty_recycle_bin);
        assert!(cfg.run_on_app_open);
        assert_eq!(cfg.frequency, "daily");
    }
}
