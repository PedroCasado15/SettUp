use crate::commands::health::decode_windows_cmd_output;
use crate::storage::append_history;
use serde::Serialize;
use std::process::Command;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize, PartialEq, Eq)]
pub struct WingetApp {
    pub name: String,
    pub id: String,
    pub installed_version: String,
    pub available_version: String,
    pub source: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct WingetListResult {
    pub available: bool,
    pub winget_version: Option<String>,
    pub apps: Vec<WingetApp>,
    pub message: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct WingetUpgradeResult {
    pub id: String,
    pub success: bool,
    pub message: String,
}

pub fn is_valid_winget_id(id: &str) -> bool {
    let s = id.trim();
    if s.is_empty() || s.len() > 128 {
        return false;
    }
    s.chars()
        .all(|c| c.is_ascii_alphanumeric() || matches!(c, '.' | '-' | '_' | '+'))
}

fn find_column_starts(header: &str) -> Vec<usize> {
    let chars: Vec<char> = header.chars().collect();
    let mut starts = Vec::new();
    let mut in_word = false;
    for (idx, ch) in chars.iter().enumerate() {
        if ch.is_whitespace() {
            in_word = false;
        } else if !in_word {
            // Evita quebrar cabeçalhos compostos como "Version Available" só quando há 2+ espaços
            if idx == 0 || chars[idx - 1].is_whitespace() {
                if starts.is_empty() {
                    starts.push(idx);
                } else {
                    let gap = idx > 1 && chars[idx - 1].is_whitespace() && chars[idx - 2].is_whitespace();
                    if gap {
                        starts.push(idx);
                    }
                }
            }
            in_word = true;
        }
    }
    starts
}

fn slice_chars(chars: &[char], start: usize, end: usize) -> String {
    if start >= chars.len() {
        return String::new();
    }
    let clamped_end = end.min(chars.len());
    if start >= clamped_end {
        return String::new();
    }
    chars[start..clamped_end]
        .iter()
        .collect::<String>()
        .trim()
        .to_string()
}

pub fn parse_winget_upgrade_table(raw: &str) -> Vec<WingetApp> {
    let cleaned_lines: Vec<&str> = raw
        .lines()
        .map(|line| {
            let after_cr = line.rsplit('\r').next().unwrap_or(line);
            after_cr
        })
        .collect();

    let sep_idx = cleaned_lines.iter().position(|line| {
        let t = line.trim();
        t.len() >= 20 && t.chars().all(|c| c == '-')
    });

    let Some(sep_idx) = sep_idx else {
        return Vec::new();
    };
    if sep_idx == 0 {
        return Vec::new();
    }

    let header = cleaned_lines[sep_idx - 1];
    let col_starts = find_column_starts(header);
    if col_starts.len() < 4 {
        return Vec::new();
    }

    let mut apps = Vec::new();
    for line in &cleaned_lines[sep_idx + 1..] {
        let trimmed = line.trim();
        if trimmed.is_empty() {
            continue;
        }
        // Ignora rodapé resumo ("13 upgrades available.", "13 atualizações disponíveis.")
        if trimmed.starts_with("The following packages")
            || trimmed.starts_with("Os seguintes pacotes")
        {
            break;
        }

        let chars: Vec<char> = line.chars().collect();
        let name = slice_chars(&chars, col_starts[0], col_starts[1]);
        let id = slice_chars(&chars, col_starts[1], col_starts[2]);
        let installed_version = slice_chars(&chars, col_starts[2], col_starts[3]);
        let (available_version, source) = if col_starts.len() >= 5 {
            (
                slice_chars(&chars, col_starts[3], col_starts[4]),
                slice_chars(&chars, col_starts[4], chars.len()),
            )
        } else {
            (
                slice_chars(&chars, col_starts[3], chars.len()),
                "winget".to_string(),
            )
        };

        if name.is_empty()
            || !is_valid_winget_id(&id)
            || !id.contains('.')
            || available_version.is_empty()
        {
            continue;
        }

        apps.push(WingetApp {
            name,
            id,
            installed_version,
            available_version,
            source: if source.is_empty() {
                "winget".to_string()
            } else {
                source
            },
        });
    }

    apps
}

#[cfg(target_os = "windows")]
fn run_winget(args: &[&str]) -> Result<std::process::Output, String> {
    let mut cmd = Command::new("winget");
    cmd.args(args);
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd.output()
        .map_err(|e| format!("Falha ao executar winget: {}", e))
}

pub fn list_winget_upgrades_blocking() -> Result<WingetListResult, String> {
    #[cfg(target_os = "windows")]
    {
        let version_out = match run_winget(&["--version"]) {
            Ok(out) if out.status.success() => decode_windows_cmd_output(&out.stdout),
            _ => {
                return Ok(WingetListResult {
                    available: false,
                    winget_version: None,
                    apps: Vec::new(),
                    message: Some(
                        "O WinGet não foi encontrado neste computador. Instale o 'Instalador de Aplicativos' pela Microsoft Store."
                            .to_string(),
                    ),
                });
            }
        };

        let out = run_winget(&[
            "upgrade",
            "--accept-source-agreements",
            "--disable-interactivity",
        ])?;
        let text = decode_windows_cmd_output(&out.stdout);
        let apps = parse_winget_upgrade_table(&text);

        let message = if apps.is_empty() {
            Some("Todos os seus aplicativos reconhecidos pelo WinGet estão atualizados.".to_string())
        } else {
            None
        };

        Ok(WingetListResult {
            available: true,
            winget_version: Some(version_out),
            apps,
            message,
        })
    }
    #[cfg(not(target_os = "windows"))]
    {
        Ok(WingetListResult {
            available: false,
            winget_version: None,
            apps: Vec::new(),
            message: Some("Disponível apenas no Windows.".to_string()),
        })
    }
}

#[tauri::command]
pub async fn list_winget_upgrades() -> Result<WingetListResult, String> {
    tauri::async_runtime::spawn_blocking(list_winget_upgrades_blocking)
        .await
        .map_err(|e| format!("Falha interna ao listar atualizações: {}", e))?
}

fn upgrade_single_blocking(id: &str) -> WingetUpgradeResult {
    if !is_valid_winget_id(id) {
        return WingetUpgradeResult {
            id: id.to_string(),
            success: false,
            message: "ID de pacote WinGet inválido.".to_string(),
        };
    }

    #[cfg(target_os = "windows")]
    {
        match run_winget(&[
            "upgrade",
            "--id",
            id,
            "--exact",
            "--silent",
            "--accept-package-agreements",
            "--accept-source-agreements",
            "--disable-interactivity",
        ]) {
            Ok(out) => {
                if out.status.success() {
                    WingetUpgradeResult {
                        id: id.to_string(),
                        success: true,
                        message: "Atualizado com sucesso.".to_string(),
                    }
                } else {
                    let text = decode_windows_cmd_output(&out.stdout);
                    let err = decode_windows_cmd_output(&out.stderr);
                    let detail = if !err.is_empty() {
                        err
                    } else {
                        text.lines()
                            .rev()
                            .find(|l| !l.trim().is_empty())
                            .unwrap_or("Falha ao atualizar o pacote.")
                            .to_string()
                    };
                    WingetUpgradeResult {
                        id: id.to_string(),
                        success: false,
                        message: detail,
                    }
                }
            }
            Err(e) => WingetUpgradeResult {
                id: id.to_string(),
                success: false,
                message: e,
            },
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        WingetUpgradeResult {
            id: id.to_string(),
            success: false,
            message: "Disponível apenas no Windows.".to_string(),
        }
    }
}

#[tauri::command]
pub async fn upgrade_winget_app(id: String) -> Result<WingetUpgradeResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let res = upgrade_single_blocking(&id);
        if res.success {
            let _ = append_history(
                "apps",
                &format!("App atualizado: {}", id),
                "Atualizado via WinGet oficial",
                false,
                None,
                None,
                None,
            );
        }
        Ok(res)
    })
    .await
    .map_err(|e| format!("Falha interna ao atualizar app: {}", e))?
}

#[tauri::command]
pub async fn upgrade_all_winget_apps(ids: Vec<String>) -> Result<Vec<WingetUpgradeResult>, String> {
    tauri::async_runtime::spawn_blocking(move || {
        let mut results = Vec::with_capacity(ids.len());
        let mut ok_count = 0usize;
        for id in ids {
            let res = upgrade_single_blocking(&id);
            if res.success {
                ok_count += 1;
            }
            results.push(res);
        }

        if ok_count > 0 {
            let _ = append_history(
                "apps",
                "Atualização em lote (WinGet)",
                &format!("{} de {} app(s) atualizado(s) com sucesso", ok_count, results.len()),
                false,
                None,
                None,
                None,
            );
        }
        Ok(results)
    })
    .await
    .map_err(|e| format!("Falha interna na atualização em lote: {}", e))?
}

#[cfg(test)]
mod tests {
    use super::{is_valid_winget_id, parse_winget_upgrade_table};

    #[test]
    fn validates_winget_ids_strictly() {
        assert!(is_valid_winget_id("Microsoft.VisualStudioCode"));
        assert!(is_valid_winget_id("Microsoft.VCRedist.2015+.x64"));
        assert!(is_valid_winget_id("7zip.7zip"));
        assert!(!is_valid_winget_id(""));
        assert!(!is_valid_winget_id("App.Name; calc"));
        assert!(!is_valid_winget_id("App Name"));
    }

    #[test]
    fn parses_winget_table_with_spinners_and_utf8() {
        let raw = "\r- \r\\ \r| \rName                                   Id                             Version        Available      Source\r\n----------------------------------------------------------------------------------------------------------\r\nClaude                                 Anthropic.Claude               6.28899.6.0    19.56994.1     winget\r\nAplicação Teste…                       Example.App.Test               1.0.0          1.2.0          winget\r\n2 upgrades available.\r\n";
        let apps = parse_winget_upgrade_table(raw);
        assert_eq!(apps.len(), 2);
        assert_eq!(apps[0].name, "Claude");
        assert_eq!(apps[0].id, "Anthropic.Claude");
        assert_eq!(apps[0].installed_version, "6.28899.6.0");
        assert_eq!(apps[0].available_version, "19.56994.1");
        assert_eq!(apps[0].source, "winget");
        assert_eq!(apps[1].name, "Aplicação Teste…");
        assert_eq!(apps[1].id, "Example.App.Test");
    }

    #[test]
    fn handles_portuguese_headers() {
        let raw = "Nome                                   Id                             Versão         Disponível     Origem\n----------------------------------------------------------------------------------------------------------\nVisual Studio Code                     Microsoft.VisualStudioCode     1.148.0        1.151.1        winget\n1 atualização disponível.";
        let apps = parse_winget_upgrade_table(raw);
        assert_eq!(apps.len(), 1);
        assert_eq!(apps[0].id, "Microsoft.VisualStudioCode");
        assert_eq!(apps[0].available_version, "1.151.1");
    }
}
