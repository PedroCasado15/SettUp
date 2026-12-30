use crate::storage::{self, append_history, HistoryEntry};
use serde::Serialize;
use std::process::Command;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize)]
pub struct RestorePointResult {
    pub success: bool,
    pub message: String,
    pub description: String,
}

fn sanitize_description(input: Option<String>) -> String {
    let raw = input
        .unwrap_or_else(|| "SettUp - Ponto de Restauracao".to_string())
        .trim()
        .to_string();
    let cleaned: String = raw
        .chars()
        .filter(|c| c.is_alphanumeric() || " -_.,()/".contains(*c))
        .take(64)
        .collect();
    if cleaned.trim().is_empty() {
        "SettUp - Ponto de Restauracao".to_string()
    } else {
        cleaned.trim().to_string()
    }
}

fn create_restore_point_blocking(
    description: Option<String>,
) -> Result<RestorePointResult, String> {
    if !crate::commands::system::check_is_admin() {
        return Err(
            "Para criar um Ponto de Restauração do Windows, reinicie o SettUp como Administrador."
                .to_string(),
        );
    }

    let desc = sanitize_description(description);

    #[cfg(target_os = "windows")]
    {
        let script = format!(
            "Checkpoint-Computer -Description '{}' -RestorePointType 'MODIFY_SETTINGS' -ErrorAction Stop",
            desc
        );
        let mut cmd = Command::new("powershell");
        cmd.args([
            "-NoProfile",
            "-NonInteractive",
            "-ExecutionPolicy",
            "Bypass",
            "-Command",
            &script,
        ]);
        cmd.creation_flags(CREATE_NO_WINDOW);

        let output = cmd
            .output()
            .map_err(|e| format!("Falha ao acionar o PowerShell: {}", e))?;

        if output.status.success() {
            let msg = format!("Ponto de Restauração '{}' criado com sucesso.", desc);
            let _ = append_history("safety", "Ponto de Restauração criado", &desc, false, None, None, None);
            Ok(RestorePointResult {
                success: true,
                message: msg,
                description: desc,
            })
        } else {
            let stderr = String::from_utf8_lossy(&output.stderr).to_lowercase();
            let stdout = String::from_utf8_lossy(&output.stdout).to_lowercase();
            let combined = format!("{} {}", stderr, stdout);

            let friendly = if combined.contains("1058")
                || combined.contains("disabled")
                || combined.contains("desativada")
            {
                "A Proteção do Sistema parece estar desativada neste disco. Ative-a em 'Criar um ponto de restauração' nas configurações do Windows e tente novamente."
                    .to_string()
            } else if combined.contains("1440")
                || combined.contains("24")
                || combined.contains("frequency")
                || combined.contains("already been created")
            {
                "O Windows limita a criação automática a 1 Ponto de Restauração a cada 24 horas (e já existe um recente)."
                    .to_string()
            } else {
                format!(
                    "Não foi possível criar o ponto de restauração: {}",
                    String::from_utf8_lossy(&output.stderr).trim()
                )
            };
            Err(friendly)
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = desc;
        Err("Disponível apenas no Windows.".to_string())
    }
}

#[tauri::command]
pub async fn create_restore_point(
    description: Option<String>,
) -> Result<RestorePointResult, String> {
    tauri::async_runtime::spawn_blocking(move || create_restore_point_blocking(description))
        .await
        .map_err(|e| format!("Falha interna ao criar ponto de restauração: {}", e))?
}

#[tauri::command]
pub fn get_history() -> Result<Vec<HistoryEntry>, String> {
    storage::load_history()
}

#[tauri::command]
pub fn revert_history_entry(id: String) -> Result<String, String> {
    let entries = storage::load_history()?;
    let entry = entries
        .into_iter()
        .find(|e| e.id == id)
        .ok_or_else(|| "Registro de histórico não encontrado.".to_string())?;

    if !entry.reversible {
        return Err("Esta ação não é reversível.".to_string());
    }

    let kind = entry
        .revert_kind
        .as_deref()
        .ok_or_else(|| "Tipo de reversão ausente.".to_string())?;
    let target = entry
        .revert_target
        .as_deref()
        .ok_or_else(|| "Alvo de reversão ausente.".to_string())?;
    let prev_val = entry
        .revert_value
        .as_deref()
        .ok_or_else(|| "Valor anterior ausente.".to_string())?;

    match kind {
        "tweak" => {
            let optimized = prev_val == "true";
            let item = crate::commands::tweaks::apply_tweak_internal(target, optimized, false)?;
            storage::mark_history_reverted(&id)?;
            let _ = append_history(
                "safety",
                &format!("Revertido: {}", item.title),
                if optimized {
                    "Restaurado para Otimizado"
                } else {
                    "Restaurado para Padrão"
                },
                false,
                None,
                None,
                None,
            );
            Ok(format!("Ajuste '{}' revertido com sucesso.", item.title))
        }
        "startup" => {
            let (scope, name) = target
                .split_once(':')
                .ok_or_else(|| "Alvo de inicialização inválido.".to_string())?;
            let enabled = prev_val == "true";
            let item = crate::commands::startup::set_startup_enabled_internal(
                scope, name, enabled, false,
            )?;
            storage::mark_history_reverted(&id)?;
            let _ = append_history(
                "safety",
                &format!("Revertido: {}", item.name),
                if enabled {
                    "Reativado na inicialização"
                } else {
                    "Desativado novamente na inicialização"
                },
                false,
                None,
                None,
                None,
            );
            Ok(format!("Inicialização de '{}' revertida.", item.name))
        }
        "startup_restore" => {
            let (scope, name) = target
                .split_once(':')
                .ok_or_else(|| "Alvo de inicialização inválido.".to_string())?;
            let payload: crate::commands::startup::StartupRestorePayload =
                serde_json::from_str(prev_val)
                    .map_err(|_| "Dados de backup da inicialização inválidos.".to_string())?;
            crate::commands::startup::restore_startup_item_internal(
                scope,
                name,
                &payload.command,
                payload.enabled,
            )?;
            storage::mark_history_reverted(&id)?;
            let _ = append_history(
                "safety",
                &format!("Restaurado: {}", name),
                "Entrada recriada no Registro de inicialização",
                false,
                None,
                None,
                None,
            );
            Ok(format!("Entrada '{}' restaurada na inicialização.", name))
        }
        "profile_restore" => {
            let payload: crate::commands::tweaks::ProfileRestorePayload =
                serde_json::from_str(prev_val)
                    .map_err(|_| "Dados de snapshot do perfil inválidos.".to_string())?;
            for (tweak_id, was_optimized) in payload.tweaks {
                let _ = crate::commands::tweaks::apply_tweak_internal(
                    &tweak_id,
                    was_optimized,
                    false,
                );
            }
            if let Some(prev_guid) = payload.previous_power_plan_guid {
                let _ = crate::commands::tweaks::set_power_plan_internal(&prev_guid, false);
            }
            storage::mark_history_reverted(&id)?;
            let _ = append_history(
                "safety",
                "Perfil Recomendado desfeito",
                "Todos os ajustes e plano de energia retornaram ao estado anterior",
                false,
                None,
                None,
                None,
            );
            Ok("Perfil Recomendado desfeito com sucesso.".to_string())
        }
        "personalization" => {
            let enabled = prev_val == "true";
            let item = crate::commands::personalization::apply_personalization_internal(
                target, enabled, false,
            )?;
            storage::mark_history_reverted(&id)?;
            let _ = append_history(
                "safety",
                &format!("Revertido: {}", item.title),
                if enabled { "Reativado" } else { "Restaurado para padrão" },
                false,
                None,
                None,
                None,
            );
            Ok(format!("Personalização '{}' revertida.", item.title))
        }
        "accent_color" => {
            let _ = crate::commands::personalization::set_accent_internal(prev_val, false)?;
            storage::mark_history_reverted(&id)?;
            let _ = append_history(
                "safety",
                "Cor de destaque revertida",
                &format!("Retornada para {}", prev_val.to_uppercase()),
                false,
                None,
                None,
                None,
            );
            Ok("Cor de destaque do Windows revertida.".to_string())
        }
        "power_plan" => {
            crate::commands::tweaks::set_power_plan_internal(prev_val, false)?;
            storage::mark_history_reverted(&id)?;
            let _ = append_history(
                "safety",
                "Plano de energia revertido",
                "Retornado ao plano anterior",
                false,
                None,
                None,
                None,
            );
            Ok("Plano de energia revertido com sucesso.".to_string())
        }
        _ => Err("Tipo de reversão não suportado.".to_string()),
    }
}

#[tauri::command]
pub fn clear_history() -> Result<(), String> {
    storage::clear_history()
}
