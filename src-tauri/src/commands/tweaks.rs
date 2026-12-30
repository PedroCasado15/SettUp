use crate::storage::{append_history, load_backup, save_backup_if_missing, SavedRegValue};
use serde::{Deserialize, Serialize};
use std::process::Command;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize)]
pub struct TweakItem {
    pub id: String,
    pub category: String,
    pub title: String,
    pub description: String,
    pub optimized: bool,
    pub requires_admin: bool,
    pub requires_reboot: bool,
}

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct PowerPlan {
    pub guid: String,
    pub name: String,
    pub active: bool,
    pub is_high_performance: bool,
    pub is_power_saver: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct ProfileRestorePayload {
    pub tweaks: Vec<(String, bool)>,
    pub previous_power_plan_guid: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct ProfileApplyResult {
    pub applied_tweaks: usize,
    pub power_plan_changed_to: Option<String>,
    pub is_laptop: bool,
    pub message: String,
}

#[derive(Clone, Copy)]
enum RegHive {
    Hkcu,
    Hklm,
}

#[derive(Clone, Copy)]
enum RegSpecValue {
    Dword(u32),
    Sz(&'static str),
}

struct RegEntrySpec {
    hive: RegHive,
    path: &'static str,
    name: &'static str,
    optimized: RegSpecValue,
    default: RegSpecValue,
}

struct TweakSpec {
    id: &'static str,
    category: &'static str,
    title: &'static str,
    description: &'static str,
    requires_admin: bool,
    requires_reboot: bool,
    entries: &'static [RegEntrySpec],
}

const RECOMMENDED_PROFILE_TWEAKS: &[&str] = &[
    "advertising_id",
    "start_suggestions",
    "lockscreen_tips",
    "tailored_experiences",
    "window_animations",
    "game_mode",
];

const TWEAKS: &[TweakSpec] = &[
    TweakSpec {
        id: "advertising_id",
        category: "Privacidade",
        title: "Desativar ID de publicidade",
        description: "Impede que aplicativos usem um identificador exclusivo para exibir anúncios direcionados.",
        requires_admin: false,
        requires_reboot: false,
        entries: &[RegEntrySpec {
            hive: RegHive::Hkcu,
            path: r"Software\Microsoft\Windows\CurrentVersion\AdvertisingInfo",
            name: "Enabled",
            optimized: RegSpecValue::Dword(0),
            default: RegSpecValue::Dword(1),
        }],
    },
    TweakSpec {
        id: "start_suggestions",
        category: "Privacidade",
        title: "Remover sugestões no Menu Iniciar",
        description: "Desativa dicas e recomendações de aplicativos promocionais dentro do Menu Iniciar.",
        requires_admin: false,
        requires_reboot: false,
        entries: &[
            RegEntrySpec {
                hive: RegHive::Hkcu,
                path: r"Software\Microsoft\Windows\CurrentVersion\ContentDeliveryManager",
                name: "SystemPaneSuggestionsEnabled",
                optimized: RegSpecValue::Dword(0),
                default: RegSpecValue::Dword(1),
            },
            RegEntrySpec {
                hive: RegHive::Hkcu,
                path: r"Software\Microsoft\Windows\CurrentVersion\ContentDeliveryManager",
                name: "SubscribedContent-338388Enabled",
                optimized: RegSpecValue::Dword(0),
                default: RegSpecValue::Dword(1),
            },
        ],
    },
    TweakSpec {
        id: "lockscreen_tips",
        category: "Privacidade",
        title: "Desativar dicas na tela de bloqueio",
        description: "Remove curiosidades, anúncios e sugestões sobre a imagem da tela de bloqueio.",
        requires_admin: false,
        requires_reboot: false,
        entries: &[
            RegEntrySpec {
                hive: RegHive::Hkcu,
                path: r"Software\Microsoft\Windows\CurrentVersion\ContentDeliveryManager",
                name: "RotatingLockScreenOverlayEnabled",
                optimized: RegSpecValue::Dword(0),
                default: RegSpecValue::Dword(1),
            },
            RegEntrySpec {
                hive: RegHive::Hkcu,
                path: r"Software\Microsoft\Windows\CurrentVersion\ContentDeliveryManager",
                name: "SubscribedContent-338387Enabled",
                optimized: RegSpecValue::Dword(0),
                default: RegSpecValue::Dword(1),
            },
        ],
    },
    TweakSpec {
        id: "tailored_experiences",
        category: "Privacidade",
        title: "Desativar experiências personalizadas",
        description: "Evita que o Windows use dados de diagnóstico para mostrar dicas e ofertas personalizadas.",
        requires_admin: false,
        requires_reboot: false,
        entries: &[RegEntrySpec {
            hive: RegHive::Hkcu,
            path: r"Software\Microsoft\Windows\CurrentVersion\Privacy",
            name: "TailoredExperiencesWithDiagnosticDataEnabled",
            optimized: RegSpecValue::Dword(0),
            default: RegSpecValue::Dword(1),
        }],
    },
    TweakSpec {
        id: "transparency",
        category: "Visual & Fluidez",
        title: "Desativar efeitos de transparência",
        description: "Reduz o uso leve de GPU em janelas, barra de tarefas e Menu Iniciar sem afetar a legibilidade.",
        requires_admin: false,
        requires_reboot: false,
        entries: &[RegEntrySpec {
            hive: RegHive::Hkcu,
            path: r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize",
            name: "EnableTransparency",
            optimized: RegSpecValue::Dword(0),
            default: RegSpecValue::Dword(1),
        }],
    },
    TweakSpec {
        id: "window_animations",
        category: "Visual & Fluidez",
        title: "Reduzir animações de janelas e barra",
        description: "Deixa o abrir, minimizar e alternar janelas mais instantâneo (mantendo fontes nítidas).",
        requires_admin: false,
        requires_reboot: false,
        entries: &[
            RegEntrySpec {
                hive: RegHive::Hkcu,
                path: r"Control Panel\Desktop\WindowMetrics",
                name: "MinAnimate",
                optimized: RegSpecValue::Sz("0"),
                default: RegSpecValue::Sz("1"),
            },
            RegEntrySpec {
                hive: RegHive::Hkcu,
                path: r"Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced",
                name: "TaskbarAnimations",
                optimized: RegSpecValue::Dword(0),
                default: RegSpecValue::Dword(1),
            },
        ],
    },
    TweakSpec {
        id: "game_mode",
        category: "Desempenho & Jogos",
        title: "Ativar Modo de Jogo do Windows",
        description: "Prioriza recursos do sistema para jogos e pausa tarefas de atualização em segundo plano enquanto joga.",
        requires_admin: false,
        requires_reboot: false,
        entries: &[RegEntrySpec {
            hive: RegHive::Hkcu,
            path: r"Software\Microsoft\GameBar",
            name: "AutoGameModeEnabled",
            optimized: RegSpecValue::Dword(1),
            default: RegSpecValue::Dword(0),
        }],
    },
    TweakSpec {
        id: "hags",
        category: "Desempenho & Jogos",
        title: "Agendamento de GPU acelerado (HAGS)",
        description: "Deixa a própria placa de vídeo gerenciar a fila de memória de vídeo, podendo melhorar fluidez em jogos modernos. Requer reiniciar o PC.",
        requires_admin: true,
        requires_reboot: true,
        entries: &[RegEntrySpec {
            hive: RegHive::Hklm,
            path: r"SYSTEM\CurrentControlSet\Control\GraphicsDrivers",
            name: "HwSchMode",
            optimized: RegSpecValue::Dword(2),
            default: RegSpecValue::Dword(1),
        }],
    },
];

fn backup_key(spec_id: &str, entry: &RegEntrySpec) -> String {
    format!("{}:{}|{}", spec_id, entry.path, entry.name)
}

#[cfg(target_os = "windows")]
fn root_key_for(hive: RegHive) -> winreg::RegKey {
    use winreg::enums::{HKEY_CURRENT_USER, HKEY_LOCAL_MACHINE};
    use winreg::RegKey;

    match hive {
        RegHive::Hkcu => RegKey::predef(HKEY_CURRENT_USER),
        RegHive::Hklm => RegKey::predef(HKEY_LOCAL_MACHINE),
    }
}

#[cfg(target_os = "windows")]
fn read_reg_value(entry: &RegEntrySpec) -> Option<SavedRegValue> {
    use winreg::enums::KEY_READ;

    let root = root_key_for(entry.hive);
    let key = root.open_subkey_with_flags(entry.path, KEY_READ).ok()?;
    match entry.optimized {
        RegSpecValue::Dword(_) => key.get_value::<u32, _>(entry.name).ok().map(SavedRegValue::Dword),
        RegSpecValue::Sz(_) => key.get_value::<String, _>(entry.name).ok().map(SavedRegValue::Sz),
    }
}

#[cfg(target_os = "windows")]
fn write_reg_value(entry: &RegEntrySpec, value: &SavedRegValue) -> Result<(), String> {
    use winreg::enums::KEY_SET_VALUE;

    let root = root_key_for(entry.hive);
    let (key, _) = root
        .create_subkey_with_flags(entry.path, KEY_SET_VALUE)
        .map_err(|e| format!("Não foi possível abrir '{}': {}", entry.path, e))?;
    match value {
        SavedRegValue::Dword(v) => key
            .set_value(entry.name, v)
            .map_err(|e| format!("Erro ao gravar '{}': {}", entry.name, e)),
        SavedRegValue::Sz(v) => key
            .set_value(entry.name, v)
            .map_err(|e| format!("Erro ao gravar '{}': {}", entry.name, e)),
        SavedRegValue::Binary(bytes) => {
            use winreg::enums::RegType;
            use winreg::RegValue;
            let raw = RegValue {
                bytes: bytes.clone().into(),
                vtype: RegType::REG_BINARY,
            };
            key.set_raw_value(entry.name, &raw)
                .map_err(|e| format!("Erro ao gravar '{}': {}", entry.name, e))
        }
    }
}

#[cfg(target_os = "windows")]
fn delete_reg_value(entry: &RegEntrySpec) {
    use winreg::enums::KEY_SET_VALUE;

    let root = root_key_for(entry.hive);
    if let Ok(key) = root.open_subkey_with_flags(entry.path, KEY_SET_VALUE) {
        let _ = key.delete_value(entry.name);
    }
}

fn spec_val_to_saved(val: RegSpecValue) -> SavedRegValue {
    match val {
        RegSpecValue::Dword(v) => SavedRegValue::Dword(v),
        RegSpecValue::Sz(v) => SavedRegValue::Sz(v.to_string()),
    }
}

#[cfg(target_os = "windows")]
fn read_tweak_optimized(spec: &TweakSpec) -> bool {
    spec.entries.iter().all(|entry| {
        let expected = spec_val_to_saved(entry.optimized);
        match read_reg_value(entry) {
            Some(actual) => actual == expected,
            None => false,
        }
    })
}

#[cfg(not(target_os = "windows"))]
fn read_tweak_optimized(_spec: &TweakSpec) -> bool {
    false
}

#[tauri::command]
pub fn list_tweaks() -> Result<Vec<TweakItem>, String> {
    Ok(TWEAKS
        .iter()
        .map(|spec| TweakItem {
            id: spec.id.to_string(),
            category: spec.category.to_string(),
            title: spec.title.to_string(),
            description: spec.description.to_string(),
            optimized: read_tweak_optimized(spec),
            requires_admin: spec.requires_admin,
            requires_reboot: spec.requires_reboot,
        })
        .collect())
}

pub fn apply_tweak_internal(
    id: &str,
    optimized: bool,
    record_history: bool,
) -> Result<TweakItem, String> {
    let spec = TWEAKS
        .iter()
        .find(|s| s.id == id)
        .ok_or_else(|| format!("Ajuste desconhecido: {}", id))?;

    if spec.requires_admin && !crate::commands::system::check_is_admin() {
        return Err(
            "Este ajuste altera HKLM e exige privilégios de Administrador. Reinicie o SettUp como Admin."
                .to_string(),
        );
    }

    #[cfg(target_os = "windows")]
    {
        let prev_optimized = read_tweak_optimized(spec);
        for entry in spec.entries {
            let current = read_reg_value(entry);
            let _ = save_backup_if_missing(&backup_key(spec.id, entry), current);
            let target_value = if optimized {
                spec_val_to_saved(entry.optimized)
            } else {
                spec_val_to_saved(entry.default)
            };
            write_reg_value(entry, &target_value)?;
        }

        if record_history {
            let _ = append_history(
                "tweaks",
                spec.title,
                if optimized {
                    "Alterado para Otimizado"
                } else {
                    "Alterado para Padrão"
                },
                true,
                Some("tweak"),
                Some(spec.id),
                Some(if prev_optimized { "true" } else { "false" }),
            );
        }

        Ok(TweakItem {
            id: spec.id.to_string(),
            category: spec.category.to_string(),
            title: spec.title.to_string(),
            description: spec.description.to_string(),
            optimized: read_tweak_optimized(spec),
            requires_admin: spec.requires_admin,
            requires_reboot: spec.requires_reboot,
        })
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (spec, optimized, record_history);
        Err("Disponível apenas no Windows.".to_string())
    }
}

#[tauri::command]
pub fn apply_tweak(id: String, optimized: bool) -> Result<TweakItem, String> {
    apply_tweak_internal(&id, optimized, true)
}

#[tauri::command]
pub fn restore_all_tweaks() -> Result<Vec<TweakItem>, String> {
    #[cfg(target_os = "windows")]
    {
        let is_admin = crate::commands::system::check_is_admin();
        let backup = load_backup().unwrap_or_default();
        for spec in TWEAKS {
            if spec.requires_admin && !is_admin {
                continue;
            }
            for entry in spec.entries {
                let key = backup_key(spec.id, entry);
                match backup.get(&key) {
                    Some(Some(saved)) => {
                        let _ = write_reg_value(entry, saved);
                    }
                    Some(None) => {
                        delete_reg_value(entry);
                    }
                    None => {
                        let _ = write_reg_value(entry, &spec_val_to_saved(entry.default));
                    }
                }
            }
        }
        let _ = append_history(
            "tweaks",
            "Todos os ajustes restaurados",
            "Valores originais ou padrões do Windows aplicados",
            false,
            None,
            None,
            None,
        );
        list_tweaks()
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Disponível apenas no Windows.".to_string())
    }
}

pub fn apply_recommended_profile_blocking() -> Result<ProfileApplyResult, String> {
    #[cfg(target_os = "windows")]
    {
        let (is_laptop, _, _) = crate::commands::system::get_power_status();
        let mut previous_tweaks: Vec<(String, bool)> = Vec::new();
        let mut applied_count = 0usize;

        for id in RECOMMENDED_PROFILE_TWEAKS {
            if let Some(spec) = TWEAKS.iter().find(|s| s.id == *id) {
                let prev = read_tweak_optimized(spec);
                previous_tweaks.push((id.to_string(), prev));
                if !prev {
                    let _ = apply_tweak_internal(id, true, false)?;
                    applied_count += 1;
                }
            }
        }

        let plans = list_power_plans_blocking().unwrap_or_default();
        let current_plan = plans.iter().find(|p| p.active);
        let desired_plan = if is_laptop {
            plans
                .iter()
                .find(|p| !p.is_high_performance && !p.is_power_saver)
        } else {
            plans.iter().find(|p| p.is_high_performance)
        };

        let mut previous_power_plan_guid: Option<String> = None;
        let mut power_plan_changed_to: Option<String> = None;

        if let Some(target_plan) = desired_plan {
            let already_active = current_plan
                .map(|c| c.guid == target_plan.guid)
                .unwrap_or(false);
            if !already_active {
                previous_power_plan_guid = current_plan.map(|c| c.guid.clone());
                let _ = set_power_plan_internal(&target_plan.guid, false)?;
                power_plan_changed_to = Some(target_plan.name.clone());
            }
        }

        let payload = ProfileRestorePayload {
            tweaks: previous_tweaks,
            previous_power_plan_guid,
        };
        let payload_json = serde_json::to_string(&payload)
            .map_err(|e| format!("Falha ao salvar snapshot do perfil: {}", e))?;

        let device_label = if is_laptop { "Notebook" } else { "PC de Mesa" };
        let details = format!(
            "Perfil {} aplicado ({} ajuste(s) alterado(s){}). Reversível em 1 clique.",
            device_label,
            applied_count,
            power_plan_changed_to
                .as_deref()
                .map(|n| format!(" • Energia: {}", n))
                .unwrap_or_default()
        );

        let _ = append_history(
            "tweaks",
            &format!("Perfil Recomendado ({})", device_label),
            &details,
            true,
            Some("profile_restore"),
            Some("recommended"),
            Some(&payload_json),
        );

        Ok(ProfileApplyResult {
            applied_tweaks: applied_count,
            power_plan_changed_to,
            is_laptop,
            message: details,
        })
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Disponível apenas no Windows.".to_string())
    }
}

#[tauri::command]
pub async fn apply_recommended_profile() -> Result<ProfileApplyResult, String> {
    tauri::async_runtime::spawn_blocking(apply_recommended_profile_blocking)
        .await
        .map_err(|e| format!("Falha interna ao aplicar perfil: {}", e))?
}

fn is_valid_guid(guid: &str) -> bool {
    let parts: Vec<&str> = guid.split('-').collect();
    if parts.len() != 5 {
        return false;
    }
    let expected_lens = [8, 4, 4, 4, 12];
    parts
        .iter()
        .zip(expected_lens.iter())
        .all(|(part, len)| part.len() == *len && part.chars().all(|c| c.is_ascii_hexdigit()))
}

pub fn parse_powercfg_list(output: &str) -> Vec<PowerPlan> {
    let mut plans = Vec::new();
    for line in output.lines() {
        let trimmed = line.trim();
        let Some(colon_idx) = trimmed.find(':') else {
            continue;
        };
        let rest = trimmed[colon_idx + 1..].trim();
        let Some(guid) = rest.split_whitespace().next() else {
            continue;
        };
        if !is_valid_guid(guid) {
            continue;
        }
        let open_paren = match rest.find('(') {
            Some(i) => i,
            None => continue,
        };
        let close_paren = match rest.rfind(')') {
            Some(i) if i > open_paren => i,
            _ => continue,
        };
        let name = rest[open_paren + 1..close_paren].trim().to_string();
        let active = rest[close_paren + 1..].contains('*');
        let guid_lower = guid.to_ascii_lowercase();
        let is_high_performance = guid_lower == "8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c"
            || guid_lower == "e9a42b02-d5df-448d-aa00-03f14749eb61"
            || name.to_lowercase().contains("alto desempenho")
            || name.to_lowercase().contains("high performance")
            || name.to_lowercase().contains("desempenho máximo")
            || name.to_lowercase().contains("ultimate performance");
        let is_power_saver = guid_lower == "a1841308-3541-4fab-bc81-f71556f20b4a"
            || name.to_lowercase().contains("economia de energia")
            || name.to_lowercase().contains("power saver");

        plans.push(PowerPlan {
            guid: guid_lower,
            name,
            active,
            is_high_performance,
            is_power_saver,
        });
    }
    plans
}

fn run_powercfg(args: &[&str]) -> Result<String, String> {
    let mut cmd = Command::new("powercfg");
    cmd.args(args);
    #[cfg(target_os = "windows")]
    cmd.creation_flags(CREATE_NO_WINDOW);

    let out = cmd
        .output()
        .map_err(|e| format!("Falha ao executar powercfg: {}", e))?;
    if !out.status.success() {
        let stderr = String::from_utf8_lossy(&out.stderr).trim().to_string();
        return Err(if stderr.is_empty() {
            "O comando powercfg retornou um erro.".to_string()
        } else {
            stderr
        });
    }
    Ok(String::from_utf8_lossy(&out.stdout).to_string())
}

pub fn list_power_plans_blocking() -> Result<Vec<PowerPlan>, String> {
    #[cfg(target_os = "windows")]
    {
        let out = run_powercfg(&["/list"])?;
        Ok(parse_powercfg_list(&out))
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(Vec::new())
    }
}

#[tauri::command]
pub async fn list_power_plans() -> Result<Vec<PowerPlan>, String> {
    tauri::async_runtime::spawn_blocking(list_power_plans_blocking)
        .await
        .map_err(|e| format!("Falha interna ao listar planos de energia: {}", e))?
}

pub fn set_power_plan_internal(guid: &str, record_history: bool) -> Result<Vec<PowerPlan>, String> {
    let normalized = guid.trim().to_ascii_lowercase();
    if !is_valid_guid(&normalized) {
        return Err("GUID do plano de energia inválido.".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        let previous = list_power_plans_blocking()
            .ok()
            .and_then(|plans| plans.into_iter().find(|p| p.active));
        run_powercfg(&["/setactive", &normalized])?;
        let updated = list_power_plans_blocking()?;

        if record_history {
            let new_name = updated
                .iter()
                .find(|p| p.guid == normalized)
                .map(|p| p.name.clone())
                .unwrap_or_else(|| normalized.clone());
            let _ = append_history(
                "power",
                "Plano de energia alterado",
                &format!("Ativo agora: {}", new_name),
                previous.is_some(),
                Some("power_plan"),
                Some(&normalized),
                previous.as_ref().map(|p| p.guid.as_str()),
            );
        }
        Ok(updated)
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (normalized, record_history);
        Err("Disponível apenas no Windows.".to_string())
    }
}

#[tauri::command]
pub async fn set_power_plan(guid: String) -> Result<Vec<PowerPlan>, String> {
    tauri::async_runtime::spawn_blocking(move || set_power_plan_internal(&guid, true))
        .await
        .map_err(|e| format!("Falha interna ao alterar plano de energia: {}", e))?
}

#[cfg(test)]
mod tests {
    use super::{is_valid_guid, parse_powercfg_list};

    #[test]
    fn parses_portuguese_powercfg_output() {
        let sample = r#"
Esquemas de Energia Existentes (* Ativo)
-----------------------------------
GUID do Esquema de Energia: 381b4222-f694-41f0-9685-ff5bb260df2e  (Equilibrado) *
GUID do Esquema de Energia: 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (Alto desempenho)
GUID do Esquema de Energia: a1841308-3541-4fab-bc81-f71556f20b4a  (Economia de energia)
"#;
        let plans = parse_powercfg_list(sample);
        assert_eq!(plans.len(), 3);
        assert_eq!(plans[0].name, "Equilibrado");
        assert!(plans[0].active);
        assert!(!plans[0].is_high_performance);
        assert_eq!(plans[1].name, "Alto desempenho");
        assert!(!plans[1].active);
        assert!(plans[1].is_high_performance);
        assert!(plans[2].is_power_saver);
    }

    #[test]
    fn parses_english_powercfg_output() {
        let sample = r#"
Existing Power Schemes (* Active)
-----------------------------------
Power Scheme GUID: 381b4222-f694-41f0-9685-ff5bb260df2e  (Balanced)
Power Scheme GUID: 8c5e7fda-e8bf-4a96-9a85-a6e23a8c635c  (High performance) *
"#;
        let plans = parse_powercfg_list(sample);
        assert_eq!(plans.len(), 2);
        assert!(!plans[0].active);
        assert!(plans[1].active);
        assert!(plans[1].is_high_performance);
    }

    #[test]
    fn validates_guids_strictly() {
        assert!(is_valid_guid("381b4222-f694-41f0-9685-ff5bb260df2e"));
        assert!(!is_valid_guid("invalid-guid"));
        assert!(!is_valid_guid("381b4222-f694-41f0-9685-ff5bb260df2e;calc"));
    }
}
