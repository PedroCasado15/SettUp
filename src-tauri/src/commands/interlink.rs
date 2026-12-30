use crate::commands::personalization::{
    find_rainmeter_install_dir, find_windhawk_exe, hex_to_rgb_csv, is_valid_windhawk_mod_id,
    parse_rainmeter_active_configs, patch_ini_key, read_ini_value, resolve_rainmeter_ini_path,
    resolve_rainmeter_skins_dir, rgb_csv_to_hex, scan_rainmeter_configs_rec,
    windhawk_curated_lookup,
};
use crate::commands::system::check_is_admin;
use crate::storage::append_history;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashSet;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

// =========================================================================
// 1. Detecção de processos em execução (uma única chamada tasklist CSV)
// =========================================================================

pub fn parse_tasklist_csv_names(csv: &str) -> HashSet<String> {
    let mut set = HashSet::new();
    for line in csv.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        let first_col = if let Some(rest) = trimmed.strip_prefix('"') {
            rest.split_once('"').map(|(name, _)| name).unwrap_or("")
        } else {
            trimmed.split(',').next().unwrap_or("")
        };
        let normalized = first_col.trim().to_ascii_lowercase();
        if normalized.ends_with(".exe") {
            set.insert(normalized);
        }
    }
    set
}

#[cfg(target_os = "windows")]
pub fn get_running_process_names() -> HashSet<String> {
    let mut cmd = Command::new("tasklist");
    cmd.args(["/FO", "CSV", "/NH"]);
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd.output()
        .map(|o| {
            let txt = String::from_utf8_lossy(&o.stdout);
            parse_tasklist_csv_names(&txt)
        })
        .unwrap_or_default()
}

#[cfg(not(target_os = "windows"))]
pub fn get_running_process_names() -> HashSet<String> {
    HashSet::new()
}

// =========================================================================
// 2. Windhawk — Interligação em tempo real e sincronização dinâmica de mods
// =========================================================================

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct WindhawkModSettingEntry {
    pub key: String,
    pub value_type: String, // "dword" | "string"
    pub value: String,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WindhawkModPreset {
    pub id: String,
    pub label: String,
    pub description: String,
    pub settings: Vec<WindhawkModSettingEntry>,
}

#[derive(Debug, Clone, Serialize)]
pub struct WindhawkInstalledMod {
    pub id: String,
    pub name: String,
    pub description: String,
    pub version: Option<String>,
    pub author: Option<String>,
    pub enabled: bool,
    pub is_curated: bool,
    pub category: String,
    pub web_url: String,
    pub settings: Vec<WindhawkModSettingEntry>,
    pub presets: Vec<WindhawkModPreset>,
}

#[derive(Debug, Clone, Serialize)]
pub struct WindhawkControlState {
    pub windhawk_installed: bool,
    pub windhawk_running: bool,
    pub version: Option<String>,
    pub is_portable: bool,
    pub can_write_settings: bool,
    pub installed_mods: Vec<WindhawkInstalledMod>,
}

#[derive(Debug, Clone)]
struct WindhawkStorage {
    is_portable: bool,
    app_data_path: PathBuf,
    registry_subkey: String, // ex: "SOFTWARE\\Windhawk"
}

fn expand_program_data(raw: &str) -> String {
    let mut out = raw.trim().to_string();
    if let Ok(pd) = std::env::var("ProgramData") {
        out = out.replace("%ProgramData%", &pd);
        out = out.replace("%PROGRAMDATA%", &pd);
        out = out.replace("%programdata%", &pd);
    } else {
        out = out.replace("%ProgramData%", r"C:\ProgramData");
    }
    out
}

fn detect_windhawk_storage(exe_path: Option<&Path>) -> WindhawkStorage {
    let default_data = PathBuf::from(r"C:\ProgramData\Windhawk");
    let default_reg = r"SOFTWARE\Windhawk".to_string();

    let Some(exe) = exe_path else {
        return WindhawkStorage {
            is_portable: false,
            app_data_path: default_data,
            registry_subkey: default_reg,
        };
    };

    let Some(install_dir) = exe.parent() else {
        return WindhawkStorage {
            is_portable: false,
            app_data_path: default_data,
            registry_subkey: default_reg,
        };
    };

    let ini_path = install_dir.join("windhawk.ini");
    let Ok(raw) = fs::read_to_string(&ini_path) else {
        return WindhawkStorage {
            is_portable: false,
            app_data_path: default_data,
            registry_subkey: default_reg,
        };
    };

    let is_portable = read_ini_value(&raw, "Portable")
        .map(|v| v.trim() == "1")
        .unwrap_or(false);

    let app_data_path = read_ini_value(&raw, "AppDataPath")
        .map(|v| {
            let expanded = expand_program_data(&v);
            let p = PathBuf::from(&expanded);
            if p.is_absolute() {
                p
            } else {
                install_dir.join(p)
            }
        })
        .unwrap_or(default_data);

    let registry_subkey = read_ini_value(&raw, "RegistryKey")
        .map(|v| {
            let trimmed = v.trim();
            trimmed
                .strip_prefix(r"HKLM\")
                .or_else(|| trimmed.strip_prefix(r"HKEY_LOCAL_MACHINE\"))
                .unwrap_or(trimmed)
                .to_string()
        })
        .filter(|s| !s.is_empty())
        .unwrap_or(default_reg);

    WindhawkStorage {
        is_portable,
        app_data_path,
        registry_subkey,
    }
}

pub fn current_windhawk_settings_change_time() -> u32 {
    let secs = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .map(|d| d.as_secs())
        .unwrap_or(0);
    (secs & 0x7FFF_FFFF) as u32
}

pub fn prettify_mod_id(id: &str) -> String {
    id.split(['-', '_'])
        .filter(|part| !part.is_empty())
        .map(|part| {
            let mut chars = part.chars();
            match chars.next() {
                Some(first) => {
                    let mut s = first.to_ascii_uppercase().to_string();
                    s.push_str(chars.as_str());
                    s
                }
                None => String::new(),
            }
        })
        .collect::<Vec<_>>()
        .join(" ")
}

/// Lê metadados do cabeçalho `// ==WindhawkMod== ... // ==/WindhawkMod==` de um `.wh.cpp`.
pub fn parse_windhawk_mod_metadata(
    source: &str,
) -> (Option<String>, Option<String>, Option<String>, Option<String>) {
    let mut in_header = false;
    let mut name: Option<String> = None;
    let mut description: Option<String> = None;
    let mut version: Option<String> = None;
    let mut author: Option<String> = None;

    for raw_line in source.lines() {
        let line = raw_line.trim();
        if line.starts_with("// ==WindhawkMod==") {
            in_header = true;
            continue;
        }
        if in_header && line.starts_with("// ==/WindhawkMod==") {
            break;
        }
        if !in_header {
            continue;
        }
        let Some(rest) = line.strip_prefix("//") else {
            continue;
        };
        let rest = rest.trim();
        if !rest.starts_with('@') {
            continue;
        }
        let Some((tag, val)) = rest.split_once(char::is_whitespace) else {
            continue;
        };
        let val = val.trim();
        if val.is_empty() {
            continue;
        }
        match tag {
            "@name" if name.is_none() => name = Some(val.to_string()),
            "@description" if description.is_none() => description = Some(val.to_string()),
            "@version" if version.is_none() => version = Some(val.to_string()),
            "@author" if author.is_none() => author = Some(val.to_string()),
            _ => {}
        }
    }

    (name, description, version, author)
}

pub fn parse_windhawk_portable_ini(
    content: &str,
) -> (bool, Option<String>, Vec<WindhawkModSettingEntry>) {
    let mut section = String::new();
    let mut disabled = false;
    let mut library: Option<String> = None;
    let mut settings = Vec::new();

    for raw in content.lines() {
        let line = raw.trim();
        if line.is_empty() || line.starts_with(';') || line.starts_with('#') {
            continue;
        }
        if line.starts_with('[') && line.ends_with(']') {
            section = line[1..line.len() - 1].trim().to_ascii_lowercase();
            continue;
        }
        let Some((k, v)) = line.split_once('=') else {
            continue;
        };
        let key = k.trim();
        let val = v.trim();
        if section == "mod" {
            if key.eq_ignore_ascii_case("Disabled") {
                disabled = val.parse::<u32>().map(|n| n != 0).unwrap_or(false);
            } else if key.eq_ignore_ascii_case("LibraryFileName") && !val.is_empty() {
                library = Some(val.to_string());
            }
        } else if section == "settings" && !key.is_empty() {
            let value_type = if val.parse::<i64>().is_ok() {
                "dword"
            } else {
                "string"
            };
            settings.push(WindhawkModSettingEntry {
                key: key.to_string(),
                value_type: value_type.to_string(),
                value: val.to_string(),
            });
        }
    }

    settings.sort_by(|a, b| a.key.cmp(&b.key));
    (disabled, library, settings)
}

fn patch_ini_section_key(content: &str, target_section: &str, key: &str, value: &str) -> String {
    let eol = if content.contains("\r\n") {
        "\r\n"
    } else {
        "\n"
    };
    let target_lower = target_section.to_ascii_lowercase();
    let key_lower = key.to_ascii_lowercase();
    let mut in_target = false;
    let mut saw_target = false;
    let mut updated = false;
    let mut out_lines: Vec<String> = Vec::new();

    for raw in content.lines() {
        let trimmed = raw.trim();
        if trimmed.starts_with('[') && trimmed.ends_with(']') {
            if in_target && !updated {
                out_lines.push(format!("{}={}", key, value));
                updated = true;
            }
            let sec = trimmed[1..trimmed.len() - 1].trim().to_ascii_lowercase();
            in_target = sec == target_lower;
            if in_target {
                saw_target = true;
            }
            out_lines.push(raw.to_string());
            continue;
        }
        if in_target {
            if let Some((k, _)) = trimmed.split_once('=') {
                if k.trim().eq_ignore_ascii_case(&key_lower) {
                    out_lines.push(format!("{}={}", key, value));
                    updated = true;
                    continue;
                }
            }
        }
        out_lines.push(raw.to_string());
    }

    if in_target && !updated {
        out_lines.push(format!("{}={}", key, value));
    } else if !saw_target {
        if !out_lines.is_empty() && !out_lines.last().map(|l| l.is_empty()).unwrap_or(true) {
            out_lines.push(String::new());
        }
        out_lines.push(format!("[{}]", target_section));
        out_lines.push(format!("{}={}", key, value));
    }

    let mut result = out_lines.join(eol);
    if content.ends_with('\n') || !result.is_empty() {
        result.push_str(eol);
    }
    result
}

pub fn patch_windhawk_portable_disabled(content: &str, disabled: bool) -> String {
    patch_ini_section_key(content, "Mod", "Disabled", if disabled { "1" } else { "0" })
}

pub fn patch_windhawk_portable_settings(
    content: &str,
    settings: &[WindhawkModSettingEntry],
    change_time: u32,
) -> String {
    let mut updated = patch_ini_section_key(
        content,
        "Mod",
        "SettingsChangeTime",
        &change_time.to_string(),
    );
    for entry in settings {
        let trimmed_key = entry.key.trim();
        if trimmed_key.is_empty() {
            continue;
        }
        updated = patch_ini_section_key(&updated, "Settings", trimmed_key, &entry.value);
    }
    updated
}

fn read_windhawk_version(app_data_path: &Path) -> Option<String> {
    let profile_path = app_data_path.join("userprofile.json");
    let raw = fs::read_to_string(profile_path).ok()?;
    let json: Value = serde_json::from_str(&raw).ok()?;
    json.get("app")
        .and_then(|a| a.get("version"))
        .and_then(|v| v.as_str())
        .map(|s| s.to_string())
}

pub fn presets_for_windhawk_mod(id: &str) -> Vec<WindhawkModPreset> {
    match id.to_ascii_lowercase().as_str() {
        "windows-11-taskbar-styler" => vec![
            WindhawkModPreset {
                id: "docklike".into(),
                label: "DockLike".into(),
                description: "Barra flutuante compacta estilo dock macOS.".into(),
                settings: vec![WindhawkModSettingEntry {
                    key: "theme".into(),
                    value_type: "string".into(),
                    value: "DockLike".into(),
                }],
            },
            WindhawkModPreset {
                id: "translucent".into(),
                label: "TranslucentTaskbar".into(),
                description: "Barra translúcida moderna.".into(),
                settings: vec![WindhawkModSettingEntry {
                    key: "theme".into(),
                    value_type: "string".into(),
                    value: "TranslucentTaskbar".into(),
                }],
            },
            WindhawkModPreset {
                id: "metro10".into(),
                label: "Windows11_Metro10".into(),
                description: "Visual minimalista inspirado no Windows 10.".into(),
                settings: vec![WindhawkModSettingEntry {
                    key: "theme".into(),
                    value_type: "string".into(),
                    value: "Windows11_Metro10".into(),
                }],
            },
            WindhawkModPreset {
                id: "squircle".into(),
                label: "Squircle".into(),
                description: "Ícones e molduras arredondados.".into(),
                settings: vec![WindhawkModSettingEntry {
                    key: "theme".into(),
                    value_type: "string".into(),
                    value: "Squircle".into(),
                }],
            },
            WindhawkModPreset {
                id: "cleanslate".into(),
                label: "CleanSlate".into(),
                description: "Visual ultra-limpo e discreto.".into(),
                settings: vec![WindhawkModSettingEntry {
                    key: "theme".into(),
                    value_type: "string".into(),
                    value: "CleanSlate".into(),
                }],
            },
        ],
        "windows-11-start-menu-styler" => vec![
            WindhawkModPreset {
                id: "metro10".into(),
                label: "Windows11_Metro10".into(),
                description: "Menu Iniciar compacto e limpo.".into(),
                settings: vec![WindhawkModSettingEntry {
                    key: "theme".into(),
                    value_type: "string".into(),
                    value: "Windows11_Metro10".into(),
                }],
            },
            WindhawkModPreset {
                id: "translucent".into(),
                label: "TranslucentStartMenu".into(),
                description: "Menu Iniciar translúcido com efeito vidro.".into(),
                settings: vec![WindhawkModSettingEntry {
                    key: "theme".into(),
                    value_type: "string".into(),
                    value: "TranslucentStartMenu".into(),
                }],
            },
            WindhawkModPreset {
                id: "sidebyside".into(),
                label: "SideBySide".into(),
                description: "Todos os apps e fixados lado a lado.".into(),
                settings: vec![WindhawkModSettingEntry {
                    key: "theme".into(),
                    value_type: "string".into(),
                    value: "SideBySide".into(),
                }],
            },
            WindhawkModPreset {
                id: "fluent2".into(),
                label: "Fluent2".into(),
                description: "Estilo Fluent Design 2 refinado.".into(),
                settings: vec![WindhawkModSettingEntry {
                    key: "theme".into(),
                    value_type: "string".into(),
                    value: "Fluent2".into(),
                }],
            },
        ],
        "taskbar-icon-size" => vec![
            WindhawkModPreset {
                id: "compact".into(),
                label: "Compacta (38px)".into(),
                description: "Mais espaço vertical na tela.".into(),
                settings: vec![
                    WindhawkModSettingEntry {
                        key: "taskbarHeight".into(),
                        value_type: "dword".into(),
                        value: "38".into(),
                    },
                    WindhawkModSettingEntry {
                        key: "iconSize".into(),
                        value_type: "dword".into(),
                        value: "20".into(),
                    },
                ],
            },
            WindhawkModPreset {
                id: "default".into(),
                label: "Padrão (48px)".into(),
                description: "Tamanho equilibrado do Windows 11.".into(),
                settings: vec![
                    WindhawkModSettingEntry {
                        key: "taskbarHeight".into(),
                        value_type: "dword".into(),
                        value: "48".into(),
                    },
                    WindhawkModSettingEntry {
                        key: "iconSize".into(),
                        value_type: "dword".into(),
                        value: "24".into(),
                    },
                ],
            },
            WindhawkModPreset {
                id: "large".into(),
                label: "Grande (56px)".into(),
                description: "Ícones maiores e fáceis de clicar.".into(),
                settings: vec![
                    WindhawkModSettingEntry {
                        key: "taskbarHeight".into(),
                        value_type: "dword".into(),
                        value: "56".into(),
                    },
                    WindhawkModSettingEntry {
                        key: "iconSize".into(),
                        value_type: "dword".into(),
                        value: "28".into(),
                    },
                ],
            },
        ],
        "taskbar-auto-hide-speed" => vec![
            WindhawkModPreset {
                id: "instant".into(),
                label: "Instantânea (0%)".into(),
                description: "Barra aparece e some sem atraso.".into(),
                settings: vec![
                    WindhawkModSettingEntry {
                        key: "showDurationPercent".into(),
                        value_type: "dword".into(),
                        value: "0".into(),
                    },
                    WindhawkModSettingEntry {
                        key: "hideDurationPercent".into(),
                        value_type: "dword".into(),
                        value: "0".into(),
                    },
                ],
            },
            WindhawkModPreset {
                id: "fast".into(),
                label: "Rápida (25%)".into(),
                description: "Transição curta e fluida.".into(),
                settings: vec![
                    WindhawkModSettingEntry {
                        key: "showDurationPercent".into(),
                        value_type: "dword".into(),
                        value: "25".into(),
                    },
                    WindhawkModSettingEntry {
                        key: "hideDurationPercent".into(),
                        value_type: "dword".into(),
                        value: "25".into(),
                    },
                ],
            },
            WindhawkModPreset {
                id: "smooth".into(),
                label: "Suave (50%)".into(),
                description: "Metade da duração padrão.".into(),
                settings: vec![
                    WindhawkModSettingEntry {
                        key: "showDurationPercent".into(),
                        value_type: "dword".into(),
                        value: "50".into(),
                    },
                    WindhawkModSettingEntry {
                        key: "hideDurationPercent".into(),
                        value_type: "dword".into(),
                        value: "50".into(),
                    },
                ],
            },
        ],
        "taskbar-clock-customization" => vec![
            WindhawkModPreset {
                id: "seconds".into(),
                label: "Hora + Segundos".into(),
                description: "Exibe HH:mm:ss no relógio da barra.".into(),
                settings: vec![WindhawkModSettingEntry {
                    key: "timeStyle.format".into(),
                    value_type: "string".into(),
                    value: "HH:mm:ss".into(),
                }],
            },
            WindhawkModPreset {
                id: "ptbr_date".into(),
                label: "Data + Hora PT-BR".into(),
                description: "Linha superior HH:mm e inferior dd/MM/yyyy.".into(),
                settings: vec![
                    WindhawkModSettingEntry {
                        key: "topLine".into(),
                        value_type: "string".into(),
                        value: "HH:mm".into(),
                    },
                    WindhawkModSettingEntry {
                        key: "bottomLine".into(),
                        value_type: "string".into(),
                        value: "dd/MM/yyyy".into(),
                    },
                ],
            },
        ],
        _ => Vec::new(),
    }
}

fn enrich_windhawk_mod(
    id: String,
    disabled: bool,
    settings: Vec<WindhawkModSettingEntry>,
    app_data_path: &Path,
) -> WindhawkInstalledMod {
    let source_path = app_data_path
        .join("ModsSource")
        .join(format!("{}.wh.cpp", id));
    let (src_name, src_desc, src_version, src_author) = fs::read_to_string(&source_path)
        .ok()
        .map(|raw| parse_windhawk_mod_metadata(&raw))
        .unwrap_or((None, None, None, None));

    let curated = windhawk_curated_lookup(&id);
    let is_curated = curated.is_some();

    let name = curated
        .map(|(n, _, _, _)| n.to_string())
        .or(src_name)
        .unwrap_or_else(|| prettify_mod_id(&id));

    let category = curated
        .map(|(_, c, _, _)| c.to_string())
        .unwrap_or_else(|| "Biblioteca Windhawk".to_string());

    let author = src_author.or_else(|| curated.map(|(_, _, a, _)| a.to_string()));

    let description = curated
        .map(|(_, _, _, d)| d.to_string())
        .or(src_desc)
        .unwrap_or_else(|| {
            "Mod instalado diretamente pela biblioteca do Windhawk e sincronizado automaticamente com o SettUp.".to_string()
        });

    let presets = presets_for_windhawk_mod(&id);

    WindhawkInstalledMod {
        web_url: format!("https://windhawk.net/mods/{}", id),
        id,
        name,
        description,
        version: src_version,
        author,
        enabled: !disabled,
        is_curated,
        category,
        settings,
        presets,
    }
}

#[cfg(target_os = "windows")]
fn read_windhawk_mods_registry(storage: &WindhawkStorage) -> Vec<WindhawkInstalledMod> {
    use winreg::enums::{RegType, HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_64KEY};
    use winreg::RegKey;

    let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
    let mods_root_path = format!(r"{}\Engine\Mods", storage.registry_subkey);
    let Ok(mods_root) =
        hklm.open_subkey_with_flags(&mods_root_path, KEY_READ | KEY_WOW64_64KEY)
    else {
        return Vec::new();
    };

    let mut result = Vec::new();
    for mod_id in mods_root.enum_keys().flatten() {
        let Ok(mod_key) = mods_root.open_subkey_with_flags(&mod_id, KEY_READ | KEY_WOW64_64KEY)
        else {
            continue;
        };
        let lib = mod_key
            .get_value::<String, _>("LibraryFileName")
            .unwrap_or_default();
        if lib.trim().is_empty() {
            continue;
        }
        let disabled = mod_key
            .get_value::<u32, _>("Disabled")
            .map(|v| v != 0)
            .unwrap_or(false);

        let mut settings = Vec::new();
        if let Ok(settings_key) =
            mod_key.open_subkey_with_flags("Settings", KEY_READ | KEY_WOW64_64KEY)
        {
            for (k, raw_val) in settings_key.enum_values().flatten() {
                match raw_val.vtype {
                    RegType::REG_DWORD => {
                        if raw_val.bytes.len() >= 4 {
                            let num = u32::from_le_bytes([
                                raw_val.bytes[0],
                                raw_val.bytes[1],
                                raw_val.bytes[2],
                                raw_val.bytes[3],
                            ]);
                            settings.push(WindhawkModSettingEntry {
                                key: k,
                                value_type: "dword".to_string(),
                                value: num.to_string(),
                            });
                        }
                    }
                    RegType::REG_SZ | RegType::REG_EXPAND_SZ => {
                        if let Ok(s) = settings_key.get_value::<String, _>(&k) {
                            settings.push(WindhawkModSettingEntry {
                                key: k,
                                value_type: "string".to_string(),
                                value: s,
                            });
                        }
                    }
                    _ => {}
                }
            }
        }
        settings.sort_by(|a, b| a.key.cmp(&b.key));
        result.push(enrich_windhawk_mod(
            mod_id,
            disabled,
            settings,
            &storage.app_data_path,
        ));
    }

    result
}

#[cfg(not(target_os = "windows"))]
fn read_windhawk_mods_registry(_storage: &WindhawkStorage) -> Vec<WindhawkInstalledMod> {
    Vec::new()
}

fn read_windhawk_mods_portable(storage: &WindhawkStorage) -> Vec<WindhawkInstalledMod> {
    let mods_dir = storage.app_data_path.join("Engine").join("Mods");
    let Ok(entries) = fs::read_dir(&mods_dir) else {
        return Vec::new();
    };
    let mut result = Vec::new();
    for entry in entries.flatten() {
        let path = entry.path();
        if !path.is_file() {
            continue;
        }
        let is_ini = path
            .extension()
            .and_then(|e| e.to_str())
            .map(|e| e.eq_ignore_ascii_case("ini"))
            .unwrap_or(false);
        if !is_ini {
            continue;
        }
        let Some(mod_id) = path.file_stem().and_then(|s| s.to_str()).map(|s| s.to_string())
        else {
            continue;
        };
        let Ok(raw) = fs::read_to_string(&path) else {
            continue;
        };
        let (disabled, lib, settings) = parse_windhawk_portable_ini(&raw);
        if lib.is_none() {
            continue;
        }
        result.push(enrich_windhawk_mod(
            mod_id,
            disabled,
            settings,
            &storage.app_data_path,
        ));
    }
    result
}

pub fn get_windhawk_control_state_blocking() -> Result<WindhawkControlState, String> {
    let exe = find_windhawk_exe();
    let windhawk_installed = exe.is_some();
    let running_set = get_running_process_names();
    let windhawk_running = windhawk_installed && running_set.contains("windhawk.exe");
    let storage = detect_windhawk_storage(exe.as_deref());
    let version = if windhawk_installed {
        read_windhawk_version(&storage.app_data_path)
    } else {
        None
    };

    let mut installed_mods = if windhawk_installed {
        if storage.is_portable {
            read_windhawk_mods_portable(&storage)
        } else {
            read_windhawk_mods_registry(&storage)
        }
    } else {
        Vec::new()
    };

    installed_mods.sort_by(|a, b| {
        b.enabled
            .cmp(&a.enabled)
            .then_with(|| a.name.to_lowercase().cmp(&b.name.to_lowercase()))
    });

    let can_write_settings = storage.is_portable || check_is_admin();

    Ok(WindhawkControlState {
        windhawk_installed,
        windhawk_running,
        version,
        is_portable: storage.is_portable,
        can_write_settings,
        installed_mods,
    })
}

#[tauri::command]
pub async fn get_windhawk_control_state() -> Result<WindhawkControlState, String> {
    tauri::async_runtime::spawn_blocking(get_windhawk_control_state_blocking)
        .await
        .map_err(|e| format!("Erro interno ao consultar Windhawk: {}", e))?
}

#[tauri::command]
pub async fn toggle_windhawk_mod(
    id: String,
    enabled: bool,
) -> Result<WindhawkControlState, String> {
    let mod_id = id.trim().to_string();
    if !is_valid_windhawk_mod_id(&mod_id) {
        return Err(format!("ID de mod do Windhawk inválido: {}", id));
    }

    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            let exe = find_windhawk_exe()
                .ok_or_else(|| "Windhawk não está instalado neste computador.".to_string())?;
            let storage = detect_windhawk_storage(Some(&exe));

            if storage.is_portable {
                let ini_path = storage
                    .app_data_path
                    .join("Engine")
                    .join("Mods")
                    .join(format!("{}.ini", mod_id));
                if !ini_path.exists() {
                    return Err(format!("Mod '{}' não encontrado na instalação portátil.", mod_id));
                }
                let bak = ini_path.with_extension("ini.settup.bak");
                if !bak.exists() {
                    let _ = fs::copy(&ini_path, &bak);
                }
                let raw = fs::read_to_string(&ini_path)
                    .map_err(|e| format!("Falha ao ler {}: {}", ini_path.display(), e))?;
                let patched = patch_windhawk_portable_disabled(&raw, !enabled);
                fs::write(&ini_path, patched)
                    .map_err(|e| format!("Falha ao salvar {}: {}", ini_path.display(), e))?;
            } else {
                if !check_is_admin() {
                    return Err(
                        "Reinicie o SettUp como Administrador para ativar ou desativar mods do Windhawk."
                            .to_string(),
                    );
                }
                use winreg::enums::{HKEY_LOCAL_MACHINE, KEY_SET_VALUE, KEY_WOW64_64KEY};
                use winreg::RegKey;

                let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
                let path = format!(r"{}\Engine\Mods\{}", storage.registry_subkey, mod_id);
                let key = hklm
                    .open_subkey_with_flags(&path, KEY_SET_VALUE | KEY_WOW64_64KEY)
                    .map_err(|e| format!("Falha ao abrir chave do mod '{}': {}", mod_id, e))?;
                let disabled_val: u32 = if enabled { 0 } else { 1 };
                key.set_value("Disabled", &disabled_val)
                    .map_err(|e| format!("Falha ao alterar estado do mod '{}': {}", mod_id, e))?;
            }

            let _ = append_history(
                "personalization",
                &format!("Windhawk: mod {}", mod_id),
                if enabled { "Ativado" } else { "Desativado" },
                false,
                None,
                None,
                None,
            );

            get_windhawk_control_state_blocking()
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = (mod_id, enabled);
            Err("Disponível apenas no Windows.".to_string())
        }
    })
    .await
    .map_err(|e| format!("Erro interno ao alternar mod do Windhawk: {}", e))?
}

#[tauri::command]
pub async fn save_windhawk_mod_settings(
    id: String,
    settings: Vec<WindhawkModSettingEntry>,
) -> Result<WindhawkControlState, String> {
    let mod_id = id.trim().to_string();
    if !is_valid_windhawk_mod_id(&mod_id) {
        return Err(format!("ID de mod do Windhawk inválido: {}", id));
    }

    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            let exe = find_windhawk_exe()
                .ok_or_else(|| "Windhawk não está instalado neste computador.".to_string())?;
            let storage = detect_windhawk_storage(Some(&exe));
            let change_time = current_windhawk_settings_change_time();

            if storage.is_portable {
                let ini_path = storage
                    .app_data_path
                    .join("Engine")
                    .join("Mods")
                    .join(format!("{}.ini", mod_id));
                if !ini_path.exists() {
                    return Err(format!("Mod '{}' não encontrado na instalação portátil.", mod_id));
                }
                let bak = ini_path.with_extension("ini.settup.bak");
                if !bak.exists() {
                    let _ = fs::copy(&ini_path, &bak);
                }
                let raw = fs::read_to_string(&ini_path)
                    .map_err(|e| format!("Falha ao ler {}: {}", ini_path.display(), e))?;
                let patched = patch_windhawk_portable_settings(&raw, &settings, change_time);
                fs::write(&ini_path, patched)
                    .map_err(|e| format!("Falha ao salvar {}: {}", ini_path.display(), e))?;
            } else {
                if !check_is_admin() {
                    return Err(
                        "Reinicie o SettUp como Administrador para salvar configurações de mods do Windhawk."
                            .to_string(),
                    );
                }
                use winreg::enums::{HKEY_LOCAL_MACHINE, KEY_SET_VALUE, KEY_WOW64_64KEY};
                use winreg::RegKey;

                let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
                let mod_path = format!(r"{}\Engine\Mods\{}", storage.registry_subkey, mod_id);
                let settings_path = format!(r"{}\Settings", mod_path);

                let (settings_key, _) = hklm
                    .create_subkey_with_flags(&settings_path, KEY_SET_VALUE | KEY_WOW64_64KEY)
                    .map_err(|e| {
                        format!("Falha ao abrir Settings do mod '{}': {}", mod_id, e)
                    })?;

                for entry in &settings {
                    let key_name = entry.key.trim();
                    if key_name.is_empty() {
                        continue;
                    }
                    if entry.value_type.eq_ignore_ascii_case("dword") {
                        let raw_num = entry
                            .value
                            .trim()
                            .parse::<i64>()
                            .map_err(|_| format!("Valor numérico inválido para '{}': {}", key_name, entry.value))?;
                        let dword_val = raw_num as u32;
                        settings_key
                            .set_value(key_name, &dword_val)
                            .map_err(|e| format!("Falha ao gravar '{}': {}", key_name, e))?;
                    } else {
                        settings_key
                            .set_value(key_name, &entry.value)
                            .map_err(|e| format!("Falha ao gravar '{}': {}", key_name, e))?;
                    }
                }

                let mod_key = hklm
                    .open_subkey_with_flags(&mod_path, KEY_SET_VALUE | KEY_WOW64_64KEY)
                    .map_err(|e| format!("Falha ao atualizar timestamp do mod '{}': {}", mod_id, e))?;
                mod_key
                    .set_value("SettingsChangeTime", &change_time)
                    .map_err(|e| format!("Falha ao gravar SettingsChangeTime: {}", e))?;
            }

            let _ = append_history(
                "personalization",
                &format!("Windhawk: configurações de {}", mod_id),
                &format!("{} ajuste(s) aplicado(s) com recarga ao vivo", settings.len()),
                false,
                None,
                None,
                None,
            );

            get_windhawk_control_state_blocking()
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = (mod_id, settings);
            Err("Disponível apenas no Windows.".to_string())
        }
    })
    .await
    .map_err(|e| format!("Erro interno ao salvar configurações do Windhawk: {}", e))?
}

#[tauri::command]
pub async fn run_windhawk_action(action: String) -> Result<String, String> {
    let act = action.trim().to_ascii_lowercase();
    if !matches!(act.as_str(), "open" | "restart_tray" | "safe_mode" | "exit") {
        return Err("Ação do Windhawk não permitida.".to_string());
    }

    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            let exe = find_windhawk_exe()
                .ok_or_else(|| "Windhawk não está instalado neste computador.".to_string())?;
            let mut cmd = Command::new(&exe);
            match act.as_str() {
                "open" => {}
                "restart_tray" => {
                    cmd.args(["-restart", "-tray-only"]);
                    cmd.creation_flags(CREATE_NO_WINDOW);
                }
                "safe_mode" => {
                    cmd.arg("-safe-mode");
                }
                "exit" => {
                    cmd.arg("-exit");
                    cmd.creation_flags(CREATE_NO_WINDOW);
                }
                _ => {}
            }
            cmd.spawn()
                .map_err(|e| format!("Falha ao executar ação no Windhawk: {}", e))?;
            Ok(match act.as_str() {
                "open" => "Windhawk aberto.",
                "restart_tray" => "Windhawk reiniciado na bandeja do sistema.",
                "safe_mode" => "Windhawk reiniciado em Modo Seguro.",
                _ => "Comando de encerramento enviado ao Windhawk.",
            }
            .to_string())
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = act;
            Err("Disponível apenas no Windows.".to_string())
        }
    })
    .await
    .map_err(|e| format!("Erro interno ao controlar Windhawk: {}", e))?
}

// =========================================================================
// 3. Rainmeter Multi-Skin — Variáveis editáveis de qualquer pack ativo
// =========================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct RainmeterSkinVar {
    pub key: String,
    pub label: String,
    pub kind: String, // "color" | "number" | "text"
    pub value: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct RainmeterActivePackVars {
    pub pack: String,
    pub file_path: String,
    pub file_label: String,
    pub variables: Vec<RainmeterSkinVar>,
}

const RAINMETER_NUMERIC_KEYS: &[&str] = &[
    "scale",
    "fontsize",
    "barcount",
    "barwidth",
    "bargap",
    "barheight",
    "width",
    "height",
    "speed",
    "opacity",
    "radius",
    "sensitivity",
    "fftattack",
    "fftdecay",
];

const RAINMETER_TEXT_KEYS: &[&str] = &[
    "language",
    "player",
    "playername",
    "format",
    "location",
    "unit",
    "fontface",
    "font",
    "theme",
    "style",
];

fn humanize_var_key(key: &str) -> String {
    let mut out = String::with_capacity(key.len() + 4);
    for (i, ch) in key.chars().enumerate() {
        if i > 0 && ch.is_ascii_uppercase() {
            out.push(' ');
        }
        if ch == '_' || ch == '-' {
            out.push(' ');
        } else {
            out.push(ch);
        }
    }
    out
}

pub fn extract_editable_rainmeter_vars(ini_content: &str) -> Vec<RainmeterSkinVar> {
    let has_sections = ini_content
        .lines()
        .map(str::trim)
        .any(|l| l.starts_with('[') && l.ends_with(']'));

    let mut in_vars = !has_sections;
    let mut vars = Vec::new();
    let mut seen = HashSet::new();

    for raw in ini_content.lines() {
        if vars.len() >= 12 {
            break;
        }
        let line = raw.trim();
        if line.is_empty() || line.starts_with(';') {
            continue;
        }
        if line.starts_with('[') && line.ends_with(']') {
            let sec = line[1..line.len() - 1].trim();
            in_vars = sec.eq_ignore_ascii_case("Variables");
            continue;
        }
        if !in_vars {
            continue;
        }
        let Some((k, v)) = line.split_once('=') else {
            continue;
        };
        let key = k.trim();
        let val = v.trim();
        if key.is_empty() || val.is_empty() || val.contains('#') || val.contains('\\') {
            continue;
        }
        let key_lower = key.to_ascii_lowercase();
        if seen.contains(&key_lower) {
            continue;
        }

        if key_lower.contains("color") || key_lower.contains("colour") {
            if let Some(hex) = rgb_csv_to_hex(val) {
                seen.insert(key_lower);
                vars.push(RainmeterSkinVar {
                    key: key.to_string(),
                    label: humanize_var_key(key),
                    kind: "color".to_string(),
                    value: hex,
                });
            }
        } else if RAINMETER_NUMERIC_KEYS.contains(&key_lower.as_str()) {
            if val.parse::<f32>().map(|n| n.is_finite()).unwrap_or(false) {
                seen.insert(key_lower);
                vars.push(RainmeterSkinVar {
                    key: key.to_string(),
                    label: humanize_var_key(key),
                    kind: "number".to_string(),
                    value: val.to_string(),
                });
            }
        } else if RAINMETER_TEXT_KEYS.contains(&key_lower.as_str()) && val.len() <= 60 {
            seen.insert(key_lower);
            vars.push(RainmeterSkinVar {
                key: key.to_string(),
                label: humanize_var_key(key),
                kind: "text".to_string(),
                value: val.to_string(),
            });
        }
    }

    vars
}

pub fn get_active_rainmeter_pack_vars_blocking() -> Result<Vec<RainmeterActivePackVars>, String> {
    let running_set = get_running_process_names();
    if !running_set.contains("rainmeter.exe") {
        return Ok(Vec::new());
    }

    let Some(skins_dir) = resolve_rainmeter_skins_dir() else {
        return Ok(Vec::new());
    };
    if !skins_dir.exists() {
        return Ok(Vec::new());
    }

    let active_set = resolve_rainmeter_ini_path()
        .and_then(|p| fs::read_to_string(p).ok())
        .map(|raw| parse_rainmeter_active_configs(&raw))
        .unwrap_or_default();

    let mut configs = Vec::new();
    scan_rainmeter_configs_rec(&skins_dir, &skins_dir, 0, &active_set, &mut configs);

    let mut seen_packs = HashSet::new();
    let mut results = Vec::new();

    for cfg in configs.into_iter().filter(|c| c.active) {
        let pack_lower = cfg.pack.to_ascii_lowercase();
        if pack_lower == "mond" || seen_packs.contains(&pack_lower) {
            continue;
        }
        seen_packs.insert(pack_lower);

        let pack_root = skins_dir.join(&cfg.pack);
        let candidates = [
            (
                pack_root.join("@Resources").join("Variables.inc"),
                "@Resources\\Variables.inc".to_string(),
            ),
            (pack_root.join("Variables.inc"), "Variables.inc".to_string()),
            (
                pack_root.join("@Resources").join("Settings.inc"),
                "@Resources\\Settings.inc".to_string(),
            ),
            (
                skins_dir.join(&cfg.config_name).join(&cfg.ini_file),
                cfg.ini_file.clone(),
            ),
        ];

        for (candidate_path, label) in candidates {
            if !candidate_path.exists() {
                continue;
            }
            let Ok(raw) = fs::read_to_string(&candidate_path) else {
                continue;
            };
            let vars = extract_editable_rainmeter_vars(&raw);
            if !vars.is_empty() {
                results.push(RainmeterActivePackVars {
                    pack: cfg.pack.clone(),
                    file_path: candidate_path.to_string_lossy().to_string(),
                    file_label: label,
                    variables: vars,
                });
                break;
            }
        }
    }

    results.sort_by(|a, b| a.pack.to_lowercase().cmp(&b.pack.to_lowercase()));
    Ok(results)
}

#[tauri::command]
pub async fn get_active_rainmeter_pack_vars() -> Result<Vec<RainmeterActivePackVars>, String> {
    tauri::async_runtime::spawn_blocking(get_active_rainmeter_pack_vars_blocking)
        .await
        .map_err(|e| format!("Erro interno ao ler variáveis das skins ativas: {}", e))?
}

#[tauri::command]
pub async fn save_rainmeter_pack_vars(
    pack: String,
    file_path: String,
    updates: Vec<RainmeterSkinVar>,
) -> Result<Vec<RainmeterActivePackVars>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            let skins_dir = resolve_rainmeter_skins_dir()
                .ok_or_else(|| "Pasta de skins do Rainmeter não encontrada.".to_string())?;
            let canonical_root = fs::canonicalize(&skins_dir)
                .map_err(|e| format!("Falha ao validar pasta de skins: {}", e))?;
            let canonical_target = fs::canonicalize(&file_path)
                .map_err(|e| format!("Arquivo de skin não encontrado: {}", e))?;
            if !canonical_target.starts_with(&canonical_root) {
                return Err("Caminho de arquivo fora da pasta oficial de skins do Rainmeter.".to_string());
            }

            let bak_path = PathBuf::from(format!("{}.settup.bak", canonical_target.display()));
            if !bak_path.exists() {
                let _ = fs::copy(&canonical_target, &bak_path);
            }

            let mut content = fs::read_to_string(&canonical_target)
                .map_err(|e| format!("Falha ao ler arquivo da skin: {}", e))?;
            let mut applied = 0usize;
            for item in &updates {
                let key = item.key.trim();
                if key.is_empty() {
                    continue;
                }
                let final_val = if item.kind == "color" {
                    match hex_to_rgb_csv(&item.value) {
                        Some(csv) => csv,
                        None => continue,
                    }
                } else {
                    item.value.trim().to_string()
                };
                if final_val.is_empty() {
                    continue;
                }
                content = patch_ini_key(&content, key, &final_val);
                applied += 1;
            }

            fs::write(&canonical_target, content)
                .map_err(|e| format!("Falha ao gravar arquivo da skin: {}", e))?;

            if let Some(rm_dir) = find_rainmeter_install_dir() {
                let exe = rm_dir.join("Rainmeter.exe");
                if exe.exists() {
                    let mut cmd = Command::new(exe);
                    cmd.arg("!RefreshApp");
                    cmd.creation_flags(CREATE_NO_WINDOW);
                    let _ = cmd.spawn();
                }
            }

            let _ = append_history(
                "personalization",
                &format!("Rainmeter: skin {} atualizada", pack),
                &format!("{} variável(is) ajustada(s) com backup automático", applied),
                false,
                None,
                None,
                None,
            );

            std::thread::sleep(std::time::Duration::from_millis(250));
            get_active_rainmeter_pack_vars_blocking()
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = (pack, file_path, updates);
            Err("Disponível apenas no Windows.".to_string())
        }
    })
    .await
    .map_err(|e| format!("Erro interno ao salvar variáveis da skin: {}", e))?
}

// =========================================================================
// 4. Controles Universais do Hub (SOMENTE apps rodando/ativos)
// =========================================================================

#[derive(Debug, Clone, Serialize)]
pub struct HubRainmeterSummary {
    pub active_skins: usize,
    pub total_skins: usize,
}

#[derive(Debug, Clone, Serialize)]
pub struct HubWindhawkSummary {
    pub installed_mods: usize,
    pub active_mods: usize,
    pub version: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct TranslucentTbLiveState {
    pub accent: String,
    pub show_line: bool,
    pub config_path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct NilesoftShellLiveState {
    pub theme: String,
    pub config_path: String,
    pub can_reload_directly: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct SeelenUiLiveState {
    pub fancy_toolbar: bool,
    pub dock_weg: bool,
    pub config_path: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct YasbLiveState {
    pub config_dir: Option<String>,
    pub has_config_yaml: bool,
    pub has_styles_css: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct HubLiveState {
    pub running_ids: Vec<String>,
    pub rainmeter: Option<HubRainmeterSummary>,
    pub windhawk: Option<HubWindhawkSummary>,
    pub translucent_tb: Option<TranslucentTbLiveState>,
    pub nilesoft_shell: Option<NilesoftShellLiveState>,
    pub seelen_ui: Option<SeelenUiLiveState>,
    pub yasb: Option<YasbLiveState>,
}

// --- TranslucentTB JSON helpers ---

pub fn parse_translucent_tb_json(raw: &str) -> (String, bool) {
    let Ok(json) = serde_json::from_str::<Value>(raw) else {
        return ("clear".to_string(), false);
    };
    let desktop = json.get("desktop_appearance");
    let accent = desktop
        .and_then(|d| d.get("accent"))
        .and_then(|a| a.as_str())
        .unwrap_or("clear")
        .to_string();
    let show_line = desktop
        .and_then(|d| d.get("show_line"))
        .and_then(|v| v.as_bool())
        .unwrap_or(false);
    (accent, show_line)
}

pub fn patch_translucent_tb_json(
    raw: &str,
    accent: &str,
    show_line: bool,
) -> Result<String, String> {
    let mut root: Value = if raw.trim().is_empty() {
        serde_json::json!({})
    } else {
        serde_json::from_str(raw)
            .map_err(|e| format!("settings.json do TranslucentTB inválido: {}", e))?
    };

    if !root.is_object() {
        root = serde_json::json!({});
    }
    let obj = root
        .as_object_mut()
        .ok_or_else(|| "JSON raiz inválido.".to_string())?;
    let desktop = obj
        .entry("desktop_appearance")
        .or_insert_with(|| serde_json::json!({}));
    if !desktop.is_object() {
        *desktop = serde_json::json!({});
    }
    if let Some(d_obj) = desktop.as_object_mut() {
        d_obj.insert("accent".to_string(), Value::String(accent.to_string()));
        d_obj.insert("show_line".to_string(), Value::Bool(show_line));
    }

    serde_json::to_string_pretty(&root).map_err(|e| format!("Falha ao serializar JSON: {}", e))
}

fn find_translucent_tb_settings_path() -> Option<PathBuf> {
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        let pkg_root = PathBuf::from(&local).join("Packages");
        if let Ok(entries) = fs::read_dir(&pkg_root) {
            for entry in entries.flatten() {
                let name = entry.file_name().to_string_lossy().to_string();
                if name.contains("TranslucentTB") {
                    let candidate = entry.path().join("RoamingState").join("settings.json");
                    if candidate.exists() || entry.path().join("RoamingState").exists() {
                        return Some(candidate);
                    }
                }
            }
        }
        let portable = PathBuf::from(&local)
            .join("Programs")
            .join("TranslucentTB")
            .join("settings.json");
        if portable.exists() {
            return Some(portable);
        }
    }
    let pf = PathBuf::from(r"C:\Program Files\TranslucentTB\settings.json");
    if pf.exists() {
        return Some(pf);
    }
    None
}

// --- Nilesoft Shell NSS helpers ---

pub fn parse_nilesoft_theme_nss(raw: &str) -> String {
    let lower = raw.to_ascii_lowercase();
    for line in lower.lines() {
        let t = line.trim();
        if t.starts_with("//") || !t.starts_with("name") {
            continue;
        }
        if let Some((_, rhs)) = t.split_once('=') {
            let clean = rhs
                .trim()
                .trim_matches('"')
                .trim_matches('\'')
                .trim_start_matches("theme.");
            if matches!(clean, "dark" | "light" | "modern" | "classic" | "acrylic") {
                return clean.to_string();
            }
        }
    }
    "modern".to_string()
}

pub fn patch_nilesoft_theme_nss(raw: &str, theme: &str) -> String {
    let eol = if raw.contains("\r\n") { "\r\n" } else { "\n" };
    let mut updated = false;
    let mut out_lines: Vec<String> = Vec::new();

    for line in raw.lines() {
        let trimmed = line.trim();
        let trimmed_lower = trimmed.to_ascii_lowercase();
        if !updated && !trimmed_lower.starts_with("//") && trimmed_lower.starts_with("name") {
            if let Some((lhs, _)) = trimmed.split_once('=') {
                if lhs.trim().eq_ignore_ascii_case("name") {
                    let indent: String = line.chars().take_while(|c| c.is_whitespace()).collect();
                    out_lines.push(format!("{}name = theme.{}", indent, theme));
                    updated = true;
                    continue;
                }
            }
        }
        out_lines.push(line.to_string());
    }

    if !updated {
        out_lines.push("theme".to_string());
        out_lines.push("{".to_string());
        out_lines.push(format!("\tname = theme.{}", theme));
        out_lines.push("}".to_string());
    }

    let mut res = out_lines.join(eol);
    if raw.ends_with('\n') {
        res.push_str(eol);
    }
    res
}

fn find_nilesoft_dir() -> Option<PathBuf> {
    let mut candidates = vec![
        PathBuf::from(r"C:\Program Files\Nilesoft Shell"),
        PathBuf::from(r"C:\Program Files (x86)\Nilesoft Shell"),
    ];
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        candidates.push(PathBuf::from(local).join("Programs").join("Nilesoft Shell"));
    }
    candidates
        .into_iter()
        .find(|d| d.join("shell.exe").exists() || d.join("shell.nss").exists())
}

#[cfg(target_os = "windows")]
fn is_nilesoft_registered() -> bool {
    use winreg::enums::{HKEY_CLASSES_ROOT, HKEY_LOCAL_MACHINE, KEY_READ};
    use winreg::RegKey;

    if RegKey::predef(HKEY_CLASSES_ROOT)
        .open_subkey_with_flags(
            r"CLSID\{BAE3934B-8A6A-4BFB-81BD-3FC599A1BAF1}",
            KEY_READ,
        )
        .is_ok()
    {
        return true;
    }
    RegKey::predef(HKEY_LOCAL_MACHINE)
        .open_subkey_with_flags(r"SOFTWARE\Nilesoft Shell", KEY_READ)
        .is_ok()
}

#[cfg(not(target_os = "windows"))]
fn is_nilesoft_registered() -> bool {
    false
}

// --- Seelen UI JSON helpers ---

pub fn parse_seelen_settings_json(raw: &str) -> (bool, bool) {
    let Ok(json) = serde_json::from_str::<Value>(raw) else {
        return (true, true);
    };
    let fancy = json
        .get("fancyToolbar")
        .and_then(|v| v.get("enabled"))
        .and_then(|b| b.as_bool())
        .unwrap_or(true);
    let weg = json
        .get("weg")
        .and_then(|v| v.get("enabled"))
        .and_then(|b| b.as_bool())
        .unwrap_or(true);
    (fancy, weg)
}

pub fn patch_seelen_settings_json(
    raw: &str,
    fancy_toolbar: bool,
    dock_weg: bool,
) -> Result<String, String> {
    let mut root: Value = if raw.trim().is_empty() {
        serde_json::json!({})
    } else {
        serde_json::from_str(raw)
            .map_err(|e| format!("settings.json do Seelen UI inválido: {}", e))?
    };

    if !root.is_object() {
        root = serde_json::json!({});
    }
    let obj = root
        .as_object_mut()
        .ok_or_else(|| "JSON raiz inválido.".to_string())?;

    let ft = obj
        .entry("fancyToolbar")
        .or_insert_with(|| serde_json::json!({}));
    if !ft.is_object() {
        *ft = serde_json::json!({});
    }
    if let Some(ft_obj) = ft.as_object_mut() {
        ft_obj.insert("enabled".to_string(), Value::Bool(fancy_toolbar));
    }

    let weg = obj.entry("weg").or_insert_with(|| serde_json::json!({}));
    if !weg.is_object() {
        *weg = serde_json::json!({});
    }
    if let Some(weg_obj) = weg.as_object_mut() {
        weg_obj.insert("enabled".to_string(), Value::Bool(dock_weg));
    }

    serde_json::to_string_pretty(&root).map_err(|e| format!("Falha ao serializar JSON: {}", e))
}

fn find_seelen_settings_path() -> Option<PathBuf> {
    let mut candidates = Vec::new();
    if let Ok(profile) = std::env::var("USERPROFILE") {
        candidates.push(
            PathBuf::from(profile)
                .join(".config")
                .join("seelen-ui")
                .join("settings.json"),
        );
    }
    if let Ok(appdata) = std::env::var("APPDATA") {
        candidates.push(
            PathBuf::from(appdata)
                .join("com.seelen.seelen-ui")
                .join("settings.json"),
        );
    }
    candidates.into_iter().find(|p| p.exists())
}

fn find_yasb_config_dir() -> Option<PathBuf> {
    let profile = std::env::var("USERPROFILE").ok()?;
    let dir = PathBuf::from(profile).join(".config").join("yasb");
    if dir.exists() {
        Some(dir)
    } else {
        None
    }
}

pub fn get_hub_live_controls_blocking() -> Result<HubLiveState, String> {
    let running = get_running_process_names();
    let mut running_ids = Vec::new();

    // 1. Rainmeter (somente se Rainmeter.exe estiver rodando)
    let rainmeter = if running.contains("rainmeter.exe") {
        running_ids.push("Rainmeter.Rainmeter".to_string());
        let active_set = resolve_rainmeter_ini_path()
            .and_then(|p| fs::read_to_string(p).ok())
            .map(|raw| parse_rainmeter_active_configs(&raw))
            .unwrap_or_default();
        let mut total_skins = 0usize;
        let mut active_skins = 0usize;
        if let Some(dir) = resolve_rainmeter_skins_dir() {
            let mut configs = Vec::new();
            scan_rainmeter_configs_rec(&dir, &dir, 0, &active_set, &mut configs);
            total_skins = configs.len();
            active_skins = configs.iter().filter(|c| c.active).count();
        }
        Some(HubRainmeterSummary {
            active_skins,
            total_skins,
        })
    } else {
        None
    };

    // 2. Windhawk (somente se windhawk.exe estiver rodando)
    let windhawk = if running.contains("windhawk.exe") {
        running_ids.push("RamenSoftware.Windhawk".to_string());
        let wh_state = get_windhawk_control_state_blocking().ok();
        let installed_mods = wh_state
            .as_ref()
            .map(|s| s.installed_mods.len())
            .unwrap_or(0);
        let active_mods = wh_state
            .as_ref()
            .map(|s| s.installed_mods.iter().filter(|m| m.enabled).count())
            .unwrap_or(0);
        let version = wh_state.and_then(|s| s.version);
        Some(HubWindhawkSummary {
            installed_mods,
            active_mods,
            version,
        })
    } else {
        None
    };

    // 3. TranslucentTB (somente se TranslucentTB.exe estiver rodando)
    let translucent_tb = if running.contains("translucenttb.exe") {
        running_ids.push("CharlesMilette.TranslucentTB".to_string());
        let cfg_path = find_translucent_tb_settings_path();
        let (accent, show_line) = cfg_path
            .as_ref()
            .and_then(|p| fs::read_to_string(p).ok())
            .map(|raw| parse_translucent_tb_json(&raw))
            .unwrap_or_else(|| ("clear".to_string(), false));
        Some(TranslucentTbLiveState {
            accent,
            show_line,
            config_path: cfg_path.map(|p| p.to_string_lossy().to_string()),
        })
    } else {
        None
    };

    // 4. Nilesoft Shell (somente se instalado & registrado no Explorador)
    let nilesoft_shell = if let Some(dir) = find_nilesoft_dir() {
        if is_nilesoft_registered() {
            running_ids.push("Nilesoft.Shell".to_string());
            let theme_path = dir.join("imports").join("theme.nss");
            let theme = fs::read_to_string(&theme_path)
                .map(|raw| parse_nilesoft_theme_nss(&raw))
                .unwrap_or_else(|_| "modern".to_string());
            Some(NilesoftShellLiveState {
                theme,
                config_path: dir.join("shell.nss").to_string_lossy().to_string(),
                can_reload_directly: check_is_admin(),
            })
        } else {
            None
        }
    } else {
        None
    };

    // 5. Seelen UI (somente se seelen-ui.exe estiver rodando)
    let seelen_ui = if running.contains("seelen-ui.exe") || running.contains("seelen ui.exe") {
        running_ids.push("Seelen.SeelenUI".to_string());
        let cfg_path = find_seelen_settings_path();
        let (fancy_toolbar, dock_weg) = cfg_path
            .as_ref()
            .and_then(|p| fs::read_to_string(p).ok())
            .map(|raw| parse_seelen_settings_json(&raw))
            .unwrap_or((true, true));
        Some(SeelenUiLiveState {
            fancy_toolbar,
            dock_weg,
            config_path: cfg_path.map(|p| p.to_string_lossy().to_string()),
        })
    } else {
        None
    };

    // 6. YASB (somente se yasb.exe estiver rodando)
    let yasb = if running.contains("yasb.exe") {
        running_ids.push("AmN.yasb".to_string());
        let dir = find_yasb_config_dir();
        let has_config_yaml = dir
            .as_ref()
            .map(|d| d.join("config.yaml").exists())
            .unwrap_or(false);
        let has_styles_css = dir
            .as_ref()
            .map(|d| d.join("styles.css").exists())
            .unwrap_or(false);
        Some(YasbLiveState {
            config_dir: dir.map(|d| d.to_string_lossy().to_string()),
            has_config_yaml,
            has_styles_css,
        })
    } else {
        None
    };

    Ok(HubLiveState {
        running_ids,
        rainmeter,
        windhawk,
        translucent_tb,
        nilesoft_shell,
        seelen_ui,
        yasb,
    })
}

#[tauri::command]
pub async fn get_hub_live_controls() -> Result<HubLiveState, String> {
    tauri::async_runtime::spawn_blocking(get_hub_live_controls_blocking)
        .await
        .map_err(|e| format!("Erro interno ao consultar controles do Hub: {}", e))?
}

#[tauri::command]
pub async fn apply_translucent_tb_style(
    accent: String,
    show_line: bool,
) -> Result<HubLiveState, String> {
    let acc = accent.trim().to_ascii_lowercase();
    if !matches!(acc.as_str(), "clear" | "acrylic" | "blur" | "opaque" | "normal") {
        return Err("Estilo do TranslucentTB inválido.".to_string());
    }

    tauri::async_runtime::spawn_blocking(move || {
        let cfg_path = find_translucent_tb_settings_path().ok_or_else(|| {
            "Arquivo settings.json do TranslucentTB não foi encontrado.".to_string()
        })?;
        if cfg_path.exists() {
            let bak = cfg_path.with_extension("json.settup.bak");
            if !bak.exists() {
                let _ = fs::copy(&cfg_path, &bak);
            }
        }
        let raw = fs::read_to_string(&cfg_path).unwrap_or_default();
        let patched = patch_translucent_tb_json(&raw, &acc, show_line)?;
        if let Some(parent) = cfg_path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        fs::write(&cfg_path, patched)
            .map_err(|e| format!("Falha ao salvar settings.json do TranslucentTB: {}", e))?;

        let _ = append_history(
            "personalization",
            "TranslucentTB atualizado",
            &format!(
                "Efeito: {} • Linha superior: {}",
                acc,
                if show_line { "visível" } else { "oculta" }
            ),
            false,
            None,
            None,
            None,
        );

        get_hub_live_controls_blocking()
    })
    .await
    .map_err(|e| format!("Erro interno ao atualizar TranslucentTB: {}", e))?
}

#[tauri::command]
pub async fn apply_nilesoft_theme(theme: String) -> Result<HubLiveState, String> {
    let th = theme.trim().to_ascii_lowercase();
    if !matches!(th.as_str(), "dark" | "light" | "modern" | "classic" | "acrylic") {
        return Err("Tema do Nilesoft Shell inválido.".to_string());
    }

    tauri::async_runtime::spawn_blocking(move || {
        let dir = find_nilesoft_dir()
            .ok_or_else(|| "Nilesoft Shell não encontrado neste computador.".to_string())?;
        let theme_path = dir.join("imports").join("theme.nss");
        if let Some(parent) = theme_path.parent() {
            let _ = fs::create_dir_all(parent);
        }
        if theme_path.exists() {
            let bak = PathBuf::from(format!("{}.settup.bak", theme_path.display()));
            if !bak.exists() {
                let _ = fs::copy(&theme_path, &bak);
            }
        }
        let raw = fs::read_to_string(&theme_path).unwrap_or_default();
        let patched = patch_nilesoft_theme_nss(&raw, &th);
        fs::write(&theme_path, patched)
            .map_err(|e| format!("Falha ao salvar theme.nss: {}", e))?;

        #[cfg(target_os = "windows")]
        if check_is_admin() {
            let shell_exe = dir.join("shell.exe");
            if shell_exe.exists() {
                let mut cmd = Command::new(shell_exe);
                cmd.args(["-register", "-restart"]);
                cmd.creation_flags(CREATE_NO_WINDOW);
                let _ = cmd.spawn();
            }
        }

        let _ = append_history(
            "personalization",
            "Nilesoft Shell: tema alterado",
            &format!("Tema aplicado: {}", th),
            false,
            None,
            None,
            None,
        );

        get_hub_live_controls_blocking()
    })
    .await
    .map_err(|e| format!("Erro interno ao atualizar Nilesoft Shell: {}", e))?
}

#[tauri::command]
pub async fn apply_seelen_ui_toggles(
    fancy_toolbar: bool,
    dock_weg: bool,
) -> Result<HubLiveState, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let cfg_path = find_seelen_settings_path()
            .ok_or_else(|| "Arquivo settings.json do Seelen UI não encontrado.".to_string())?;
        let bak = cfg_path.with_extension("json.settup.bak");
        if !bak.exists() {
            let _ = fs::copy(&cfg_path, &bak);
        }
        let raw = fs::read_to_string(&cfg_path).unwrap_or_default();
        let patched = patch_seelen_settings_json(&raw, fancy_toolbar, dock_weg)?;
        fs::write(&cfg_path, patched)
            .map_err(|e| format!("Falha ao salvar settings.json do Seelen UI: {}", e))?;

        let _ = append_history(
            "personalization",
            "Seelen UI atualizado",
            &format!(
                "Barra superior: {} • Dock: {}",
                if fancy_toolbar { "ativo" } else { "oculto" },
                if dock_weg { "ativo" } else { "oculto" }
            ),
            false,
            None,
            None,
            None,
        );

        get_hub_live_controls_blocking()
    })
    .await
    .map_err(|e| format!("Erro interno ao atualizar Seelen UI: {}", e))?
}

#[cfg(target_os = "windows")]
fn open_in_shell(path: &Path) -> Result<(), String> {
    Command::new("explorer.exe")
        .arg(path)
        .spawn()
        .map_err(|e| format!("Falha ao abrir '{}': {}", path.display(), e))?;
    Ok(())
}

#[cfg(target_os = "windows")]
fn kill_process_image(image_name: &str) -> Result<(), String> {
    let mut cmd = Command::new("taskkill");
    cmd.args(["/IM", image_name, "/F"]);
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd.output()
        .map_err(|e| format!("Falha ao encerrar {}: {}", image_name, e))?;
    Ok(())
}

#[tauri::command]
pub async fn run_hub_app_action(app_id: String, action: String) -> Result<String, String> {
    let id = app_id.trim().to_string();
    let act = action.trim().to_ascii_lowercase();
    if !matches!(
        act.as_str(),
        "launch" | "open_config" | "open_styles" | "reload" | "quit"
    ) {
        return Err("Ação não permitida.".to_string());
    }

    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            match id.as_str() {
                "Rainmeter.Rainmeter" => {
                    let dir = find_rainmeter_install_dir()
                        .ok_or_else(|| "Rainmeter não encontrado.".to_string())?;
                    let exe = dir.join("Rainmeter.exe");
                    match act.as_str() {
                        "launch" => {
                            Command::new(&exe)
                                .spawn()
                                .map_err(|e| format!("Falha ao abrir Rainmeter: {}", e))?;
                            Ok("Rainmeter iniciado.".to_string())
                        }
                        "reload" => {
                            let mut cmd = Command::new(&exe);
                            cmd.arg("!RefreshApp");
                            cmd.creation_flags(CREATE_NO_WINDOW);
                            let _ = cmd.spawn();
                            Ok("Skins do Rainmeter recarregadas!".to_string())
                        }
                        "quit" => {
                            let mut cmd = Command::new(&exe);
                            cmd.arg("!Quit");
                            cmd.creation_flags(CREATE_NO_WINDOW);
                            let _ = cmd.spawn();
                            Ok("Rainmeter encerrado.".to_string())
                        }
                        "open_config" => {
                            let skins = resolve_rainmeter_skins_dir()
                                .ok_or_else(|| "Pasta de skins não encontrada.".to_string())?;
                            open_in_shell(&skins)?;
                            Ok("Pasta de skins do Rainmeter aberta.".to_string())
                        }
                        _ => Err("Ação inválida para Rainmeter.".to_string()),
                    }
                }
                "RamenSoftware.Windhawk" => {
                    let exe = find_windhawk_exe()
                        .ok_or_else(|| "Windhawk não encontrado.".to_string())?;
                    match act.as_str() {
                        "launch" => {
                            Command::new(&exe)
                                .spawn()
                                .map_err(|e| format!("Falha ao abrir Windhawk: {}", e))?;
                            Ok("Windhawk iniciado.".to_string())
                        }
                        "reload" => {
                            let mut cmd = Command::new(&exe);
                            cmd.args(["-restart", "-tray-only"]);
                            cmd.creation_flags(CREATE_NO_WINDOW);
                            let _ = cmd.spawn();
                            Ok("Windhawk reiniciado na bandeja.".to_string())
                        }
                        "quit" => {
                            let mut cmd = Command::new(&exe);
                            cmd.arg("-exit");
                            cmd.creation_flags(CREATE_NO_WINDOW);
                            let _ = cmd.spawn();
                            Ok("Windhawk encerrado.".to_string())
                        }
                        "open_config" => {
                            let data = detect_windhawk_storage(Some(&exe)).app_data_path;
                            open_in_shell(&data)?;
                            Ok("Pasta de dados do Windhawk aberta.".to_string())
                        }
                        _ => Err("Ação inválida para Windhawk.".to_string()),
                    }
                }
                "CharlesMilette.TranslucentTB" => match act.as_str() {
                    "launch" => {
                        let mut cmd = Command::new("cmd");
                        cmd.args([
                            "/C",
                            "start",
                            "",
                            r"shell:AppsFolder\28017CharlesMilette.TranslucentTB_v826wp6bftszj!TranslucentTB",
                        ]);
                        cmd.creation_flags(CREATE_NO_WINDOW);
                        cmd.spawn()
                            .map_err(|e| format!("Falha ao iniciar TranslucentTB: {}", e))?;
                        Ok("TranslucentTB iniciado.".to_string())
                    }
                    "open_config" => {
                        let p = find_translucent_tb_settings_path()
                            .ok_or_else(|| "Pasta de configuração do TranslucentTB não encontrada.".to_string())?;
                        let folder = p.parent().unwrap_or(&p);
                        open_in_shell(folder)?;
                        Ok("Pasta de configuração do TranslucentTB aberta.".to_string())
                    }
                    "quit" => {
                        kill_process_image("TranslucentTB.exe")?;
                        Ok("TranslucentTB encerrado.".to_string())
                    }
                    _ => Err("Ação inválida para TranslucentTB.".to_string()),
                },
                "Nilesoft.Shell" => {
                    let dir = find_nilesoft_dir()
                        .ok_or_else(|| "Nilesoft Shell não encontrado.".to_string())?;
                    match act.as_str() {
                        "open_config" | "launch" => {
                            let shell_nss = dir.join("shell.nss");
                            if shell_nss.exists() {
                                open_in_shell(&shell_nss)?;
                            } else {
                                open_in_shell(&dir)?;
                            }
                            Ok("Arquivo de configuração do Nilesoft Shell aberto.".to_string())
                        }
                        "reload" => {
                            if !check_is_admin() {
                                return Ok("Pressione Ctrl + Botão Direito na área de trabalho para recarregar o Nilesoft Shell (ou reinicie o SettUp como Admin).".to_string());
                            }
                            let exe = dir.join("shell.exe");
                            let mut cmd = Command::new(exe);
                            cmd.args(["-register", "-restart"]);
                            cmd.creation_flags(CREATE_NO_WINDOW);
                            let _ = cmd.spawn();
                            Ok("Nilesoft Shell recarregado!".to_string())
                        }
                        _ => Err("Ação inválida para Nilesoft Shell.".to_string()),
                    }
                }
                "Seelen.SeelenUI" => match act.as_str() {
                    "launch" => {
                        let mut cmd = Command::new("cmd");
                        cmd.args(["/C", "start", "", "seelen-ui:"]);
                        cmd.creation_flags(CREATE_NO_WINDOW);
                        cmd.spawn()
                            .map_err(|e| format!("Falha ao iniciar Seelen UI: {}", e))?;
                        Ok("Seelen UI iniciado.".to_string())
                    }
                    "open_config" => {
                        let p = find_seelen_settings_path()
                            .ok_or_else(|| "Pasta de configuração do Seelen UI não encontrada.".to_string())?;
                        let folder = p.parent().unwrap_or(&p);
                        open_in_shell(folder)?;
                        Ok("Pasta de configuração do Seelen UI aberta.".to_string())
                    }
                    "quit" => {
                        kill_process_image("seelen-ui.exe")?;
                        Ok("Seelen UI encerrado.".to_string())
                    }
                    _ => Err("Ação inválida para Seelen UI.".to_string()),
                },
                "AmN.yasb" => match act.as_str() {
                    "launch" => {
                        Command::new("yasb.exe")
                            .spawn()
                            .map_err(|e| format!("Falha ao iniciar YASB: {}", e))?;
                        Ok("YASB iniciado.".to_string())
                    }
                    "reload" => {
                        let mut cmd = Command::new("yasbc");
                        cmd.arg("reload");
                        cmd.creation_flags(CREATE_NO_WINDOW);
                        if cmd.spawn().is_ok() {
                            Ok("YASB recarregado!".to_string())
                        } else {
                            let _ = kill_process_image("yasb.exe");
                            std::thread::sleep(std::time::Duration::from_millis(300));
                            let _ = Command::new("yasb.exe").spawn();
                            Ok("YASB reiniciado.".to_string())
                        }
                    }
                    "open_config" => {
                        let dir = find_yasb_config_dir()
                            .ok_or_else(|| "Pasta .config\\yasb não encontrada.".to_string())?;
                        let cfg = dir.join("config.yaml");
                        if cfg.exists() {
                            open_in_shell(&cfg)?;
                        } else {
                            open_in_shell(&dir)?;
                        }
                        Ok("Configuração do YASB aberta.".to_string())
                    }
                    "open_styles" => {
                        let dir = find_yasb_config_dir()
                            .ok_or_else(|| "Pasta .config\\yasb não encontrada.".to_string())?;
                        let css = dir.join("styles.css");
                        if css.exists() {
                            open_in_shell(&css)?;
                        } else {
                            open_in_shell(&dir)?;
                        }
                        Ok("Estilos CSS do YASB abertos.".to_string())
                    }
                    "quit" => {
                        kill_process_image("yasb.exe")?;
                        Ok("YASB encerrado.".to_string())
                    }
                    _ => Err("Ação inválida para YASB.".to_string()),
                },
                _ => Err(format!("App do Hub desconhecido: {}", id)),
            }
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = (id, act);
            Err("Disponível apenas no Windows.".to_string())
        }
    })
    .await
    .map_err(|e| format!("Erro interno ao executar ação no Hub: {}", e))?
}

#[cfg(test)]
mod tests {
    use super::{
        extract_editable_rainmeter_vars, parse_nilesoft_theme_nss,
        parse_seelen_settings_json, parse_tasklist_csv_names, parse_translucent_tb_json,
        parse_windhawk_mod_metadata, parse_windhawk_portable_ini, patch_nilesoft_theme_nss,
        patch_seelen_settings_json, patch_translucent_tb_json, patch_windhawk_portable_disabled,
        patch_windhawk_portable_settings, prettify_mod_id,
    };
    use crate::commands::personalization::is_valid_windhawk_mod_id;

    #[test]
    fn parses_tasklist_csv_process_names() {
        let sample = "\"System Idle Process\",\"0\",\"Services\",\"0\",\"8 K\"\r\n\"windhawk.exe\",\"13888\",\"Console\",\"1\",\"42.100 K\"\r\n\"Rainmeter.exe\",\"4020\",\"Console\",\"1\",\"18.000 K\"\r\n";
        let set = parse_tasklist_csv_names(sample);
        assert!(set.contains("windhawk.exe"));
        assert!(set.contains("rainmeter.exe"));
        assert!(!set.contains("system idle process"));
        assert!(!set.contains("yasb.exe"));
    }

    #[test]
    fn validates_and_prettifies_windhawk_ids() {
        assert!(is_valid_windhawk_mod_id("windows-11-taskbar-styler"));
        assert!(is_valid_windhawk_mod_id("my_custom_mod_1"));
        assert!(!is_valid_windhawk_mod_id(""));
        assert!(!is_valid_windhawk_mod_id("../bad"));
        assert!(!is_valid_windhawk_mod_id("mod with spaces"));
        assert_eq!(
            prettify_mod_id("windows-11-taskbar_styler"),
            "Windows 11 Taskbar Styler"
        );
    }

    #[test]
    fn parses_windhawk_mod_cpp_metadata() {
        let cpp = r#"
// ==WindhawkMod==
// @id              custom-clock-mod
// @name            Custom Clock Mod
// @description     Personaliza o relógio da barra de tarefas.
// @version         1.4.2
// @author          m417z
// @include         explorer.exe
// ==/WindhawkMod==
"#;
        let (name, desc, ver, author) = parse_windhawk_mod_metadata(cpp);
        assert_eq!(name.as_deref(), Some("Custom Clock Mod"));
        assert_eq!(
            desc.as_deref(),
            Some("Personaliza o relógio da barra de tarefas.")
        );
        assert_eq!(ver.as_deref(), Some("1.4.2"));
        assert_eq!(author.as_deref(), Some("m417z"));
    }

    #[test]
    fn parses_and_patches_windhawk_portable_ini() {
        let ini = "[Mod]\r\nLibraryFileName=test.dll\r\nDisabled=0\r\n[Settings]\r\ntaskbarHeight=48\r\ntheme=DockLike\r\n";
        let (disabled, lib, settings) = parse_windhawk_portable_ini(ini);
        assert!(!disabled);
        assert_eq!(lib.as_deref(), Some("test.dll"));
        assert_eq!(settings.len(), 2);

        let off = patch_windhawk_portable_disabled(ini, true);
        assert!(off.contains("Disabled=1"));

        let mut new_settings = settings.clone();
        new_settings[0].value = "38".to_string();
        let patched = patch_windhawk_portable_settings(&off, &new_settings, 123456);
        assert!(patched.contains("SettingsChangeTime=123456"));
        assert!(patched.contains("taskbarHeight=38"));
        assert!(patched.contains("theme=DockLike"));
    }

    #[test]
    fn extracts_editable_rainmeter_vars_safely() {
        let inc = r#"
[Variables]
TextColor=255,255,255
AccentColor=229, 169, 60
Scale=1.25
Language=Portuguese
IgnoredRef=#OtherColor#
IgnoredPath=C:\Skins\Font.ttf
BarCount=64
"#;
        let vars = extract_editable_rainmeter_vars(inc);
        assert_eq!(vars.len(), 5);
        assert_eq!(vars[0].key, "TextColor");
        assert_eq!(vars[0].kind, "color");
        assert_eq!(vars[0].value, "#ffffff");
        assert_eq!(vars[1].key, "AccentColor");
        assert_eq!(vars[1].value, "#e5a93c");
        assert_eq!(vars[2].key, "Scale");
        assert_eq!(vars[2].kind, "number");
        assert_eq!(vars[3].key, "Language");
        assert_eq!(vars[3].kind, "text");
        assert_eq!(vars[4].key, "BarCount");
        assert_eq!(vars[4].kind, "number");
    }

    #[test]
    fn parses_and_patches_translucent_tb_json() {
        let raw = r#"{"desktop_appearance":{"accent":"clear","show_line":false},"maximized_window_appearance":{"enabled":true,"accent":"opaque"}}"#;
        let (acc, line) = parse_translucent_tb_json(raw);
        assert_eq!(acc, "clear");
        assert!(!line);

        let patched = patch_translucent_tb_json(raw, "acrylic", true).expect("patch");
        let (acc2, line2) = parse_translucent_tb_json(&patched);
        assert_eq!(acc2, "acrylic");
        assert!(line2);
        assert!(patched.contains("\"maximized_window_appearance\""));
    }

    #[test]
    fn parses_and_patches_nilesoft_theme_nss() {
        let raw = "theme\r\n{\r\n\tname = theme.dark\r\n\tdark = true\r\n}\r\n";
        assert_eq!(parse_nilesoft_theme_nss(raw), "dark");
        let patched = patch_nilesoft_theme_nss(raw, "acrylic");
        assert_eq!(parse_nilesoft_theme_nss(&patched), "acrylic");
        assert!(patched.contains("\tname = theme.acrylic"));
    }

    #[test]
    fn parses_and_patches_seelen_settings_json() {
        let raw = r#"{"fancyToolbar":{"enabled":true},"weg":{"enabled":false},"other":42}"#;
        assert_eq!(parse_seelen_settings_json(raw), (true, false));
        let patched = patch_seelen_settings_json(raw, false, true).expect("patch");
        assert_eq!(parse_seelen_settings_json(&patched), (false, true));
        assert!(patched.contains("\"other\": 42"));
    }
}
