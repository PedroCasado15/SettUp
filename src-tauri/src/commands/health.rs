use crate::storage::{append_history, data_dir};
use chrono::Utc;
use serde::Serialize;
use std::fs;
use std::net::{SocketAddr, TcpStream};
use std::process::Command;
use std::time::{Duration, Instant};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

#[derive(Debug, Clone, Serialize)]
pub struct BatteryHealthInfo {
    pub has_battery: bool,
    pub device_name: Option<String>,
    pub manufacturer: Option<String>,
    pub chemistry: Option<String>,
    pub design_capacity_mwh: Option<u64>,
    pub full_charge_capacity_mwh: Option<u64>,
    pub cycle_count: Option<u64>,
    pub health_percent: Option<f32>,
    pub wear_percent: Option<f32>,
    pub current_percent: Option<u8>,
    pub on_ac_power: Option<bool>,
}

#[derive(Debug, Clone, Default, PartialEq, Eq)]
pub struct ParsedBatteryXml {
    pub device_name: Option<String>,
    pub manufacturer: Option<String>,
    pub chemistry: Option<String>,
    pub design_capacity_mwh: Option<u64>,
    pub full_charge_capacity_mwh: Option<u64>,
    pub cycle_count: Option<u64>,
}

#[derive(Debug, Clone, Serialize)]
pub struct CommandOutputResult {
    pub success: bool,
    pub title: String,
    pub output: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct DnsLatencyResult {
    pub name: String,
    pub ip: String,
    pub latency_ms: Option<u64>,
    pub reachable: bool,
    pub fastest: bool,
}

fn extract_xml_tag(block: &str, tag: &str) -> Option<String> {
    let open = format!("<{}>", tag);
    let close = format!("</{}>", tag);
    let start = block.find(&open)? + open.len();
    let end = start + block[start..].find(&close)?;
    let val = block[start..end].trim();
    if val.is_empty() {
        None
    } else {
        Some(val.to_string())
    }
}

pub fn parse_battery_report_xml(xml: &str) -> ParsedBatteryXml {
    let block = match (xml.find("<Battery>"), xml.find("</Battery>")) {
        (Some(s), Some(e)) if e > s => &xml[s..e + "</Battery>".len()],
        _ => xml,
    };

    let parse_num = |tag: &str| -> Option<u64> {
        let raw = extract_xml_tag(block, tag)?;
        let digits: String = raw.chars().filter(|c| c.is_ascii_digit()).collect();
        digits.parse::<u64>().ok().filter(|&v| v > 0)
    };

    ParsedBatteryXml {
        device_name: extract_xml_tag(block, "Id"),
        manufacturer: extract_xml_tag(block, "Manufacturer"),
        chemistry: extract_xml_tag(block, "Chemistry"),
        design_capacity_mwh: parse_num("DesignCapacity"),
        full_charge_capacity_mwh: parse_num("FullChargeCapacity"),
        cycle_count: parse_num("CycleCount"),
    }
}

pub fn decode_windows_cmd_output(bytes: &[u8]) -> String {
    if bytes.is_empty() {
        return String::new();
    }

    // BOM UTF-16LE
    if bytes.len() >= 2 && bytes[0] == 0xFF && bytes[1] == 0xFE {
        let units: Vec<u16> = bytes[2..]
            .chunks_exact(2)
            .map(|c| u16::from_le_bytes([c[0], c[1]]))
            .collect();
        return String::from_utf16_lossy(&units)
            .replace('\0', "")
            .trim()
            .to_string();
    }

    // Heurística para saída UTF-16LE sem BOM (ex.: sfc.exe)
    if bytes.len() >= 8 && bytes.len() % 2 == 0 {
        let sample_len = bytes.len().min(200);
        let odd_zeros = bytes[1..sample_len]
            .iter()
            .step_by(2)
            .filter(|&&b| b == 0)
            .count();
        let odd_total = (sample_len / 2).max(1);
        if odd_zeros * 10 >= odd_total * 6 {
            let units: Vec<u16> = bytes
                .chunks_exact(2)
                .map(|c| u16::from_le_bytes([c[0], c[1]]))
                .collect();
            return String::from_utf16_lossy(&units)
                .replace('\0', "")
                .trim()
                .to_string();
        }
    }

    String::from_utf8_lossy(bytes)
        .replace('\0', "")
        .trim()
        .to_string()
}

#[tauri::command]
pub async fn get_battery_health() -> Result<BatteryHealthInfo, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let (is_laptop, current_percent, on_ac_power) =
            crate::commands::system::get_power_status();
        if !is_laptop {
            return Ok(BatteryHealthInfo {
                has_battery: false,
                device_name: None,
                manufacturer: None,
                chemistry: None,
                design_capacity_mwh: None,
                full_charge_capacity_mwh: None,
                cycle_count: None,
                health_percent: None,
                wear_percent: None,
                current_percent: None,
                on_ac_power,
            });
        }

        #[cfg(target_os = "windows")]
        {
            let temp_xml = std::env::temp_dir().join(format!(
                "settup_battery_{}.xml",
                Utc::now().timestamp_millis()
            ));

            let mut cmd = Command::new("powercfg");
            cmd.args(["/batteryreport", "/xml", "/output"])
                .arg(&temp_xml);
            cmd.creation_flags(CREATE_NO_WINDOW);

            let out = cmd
                .output()
                .map_err(|e| format!("Falha ao gerar relatório de bateria: {}", e))?;

            let parsed = if out.status.success() && temp_xml.exists() {
                let raw = fs::read(&temp_xml).unwrap_or_default();
                let _ = fs::remove_file(&temp_xml);
                let text = decode_windows_cmd_output(&raw);
                parse_battery_report_xml(&text)
            } else {
                let _ = fs::remove_file(&temp_xml);
                ParsedBatteryXml::default()
            };

            let (health_percent, wear_percent) = match (
                parsed.design_capacity_mwh,
                parsed.full_charge_capacity_mwh,
            ) {
                (Some(design), Some(full)) if design > 0 => {
                    let ratio = ((full as f32 / design as f32) * 100.0).clamp(0.0, 100.0);
                    let rounded_health = (ratio * 10.0).round() / 10.0;
                    let rounded_wear = ((100.0 - rounded_health).max(0.0) * 10.0).round() / 10.0;
                    (Some(rounded_health), Some(rounded_wear))
                }
                _ => (None, None),
            };

            Ok(BatteryHealthInfo {
                has_battery: true,
                device_name: parsed.device_name,
                manufacturer: parsed.manufacturer,
                chemistry: parsed.chemistry,
                design_capacity_mwh: parsed.design_capacity_mwh,
                full_charge_capacity_mwh: parsed.full_charge_capacity_mwh,
                cycle_count: parsed.cycle_count,
                health_percent,
                wear_percent,
                current_percent,
                on_ac_power,
            })
        }
        #[cfg(not(target_os = "windows"))]
        {
            Ok(BatteryHealthInfo {
                has_battery: false,
                device_name: None,
                manufacturer: None,
                chemistry: None,
                design_capacity_mwh: None,
                full_charge_capacity_mwh: None,
                cycle_count: None,
                health_percent: None,
                wear_percent: None,
                current_percent,
                on_ac_power,
            })
        }
    })
    .await
    .map_err(|e| format!("Falha interna ao ler saúde da bateria: {}", e))?
}

#[tauri::command]
pub async fn open_battery_report() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| {
        #[cfg(target_os = "windows")]
        {
            let report_path = data_dir()?.join("battery-report.html");
            let mut cmd = Command::new("powercfg");
            cmd.args(["/batteryreport", "/output"]).arg(&report_path);
            cmd.creation_flags(CREATE_NO_WINDOW);

            let out = cmd
                .output()
                .map_err(|e| format!("Falha ao gerar relatório HTML da bateria: {}", e))?;
            if !out.status.success() || !report_path.exists() {
                let err = decode_windows_cmd_output(&out.stderr);
                return Err(if err.is_empty() {
                    "Não foi possível gerar o relatório completo da bateria.".to_string()
                } else {
                    err
                });
            }

            let path_str = report_path.to_string_lossy().to_string();
            let mut open_cmd = Command::new("cmd");
            open_cmd.args(["/C", "start", "", &path_str]);
            open_cmd.creation_flags(CREATE_NO_WINDOW);
            open_cmd
                .spawn()
                .map_err(|e| format!("Relatório gerado, mas não foi possível abrir: {}", e))?;

            Ok(path_str)
        }
        #[cfg(not(target_os = "windows"))]
        {
            Err("Disponível apenas no Windows.".to_string())
        }
    })
    .await
    .map_err(|e| format!("Falha interna ao abrir relatório: {}", e))?
}

pub fn flush_dns_blocking(record_history: bool) -> Result<CommandOutputResult, String> {
    if !crate::commands::system::check_is_admin() {
        return Err(
            "Limpar o cache DNS (ipconfig /flushdns) exige privilégios de Administrador no Windows 11. Reinicie o SettUp como Admin."
                .to_string(),
        );
    }

    #[cfg(target_os = "windows")]
    {
        let mut cmd = Command::new("ipconfig");
        cmd.arg("/flushdns");
        cmd.creation_flags(CREATE_NO_WINDOW);
        let out = cmd
            .output()
            .map_err(|e| format!("Falha ao executar ipconfig /flushdns: {}", e))?;

        let stdout = decode_windows_cmd_output(&out.stdout);
        let stderr = decode_windows_cmd_output(&out.stderr);
        let combined = if stderr.is_empty() {
            stdout
        } else if stdout.is_empty() {
            stderr
        } else {
            format!("{}\n{}", stdout, stderr)
        };

        let success = out.status.success();
        if success && record_history {
            let _ = append_history(
                "safety",
                "Cache DNS limpo",
                "ipconfig /flushdns executado com sucesso",
                false,
                None,
                None,
                None,
            );
        }
        Ok(CommandOutputResult {
            success,
            title: "Limpeza de Cache DNS".to_string(),
            output: if combined.is_empty() {
                "Cache DNS liberado.".to_string()
            } else {
                combined
            },
        })
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = record_history;
        Err("Disponível apenas no Windows.".to_string())
    }
}

#[tauri::command]
pub async fn flush_dns() -> Result<CommandOutputResult, String> {
    tauri::async_runtime::spawn_blocking(|| flush_dns_blocking(true))
        .await
        .map_err(|e| format!("Falha interna ao limpar DNS: {}", e))?
}

#[tauri::command]
pub async fn test_dns_latency() -> Result<Vec<DnsLatencyResult>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        let servers = [
            ("Cloudflare", "1.1.1.1"),
            ("Google DNS", "8.8.8.8"),
            ("Quad9", "9.9.9.9"),
            ("OpenDNS", "208.67.222.222"),
        ];

        let handles: Vec<_> = servers
            .iter()
            .map(|&(name, ip)| {
                let name = name.to_string();
                let ip = ip.to_string();
                std::thread::spawn(move || {
                    let addr_str = format!("{}:53", ip);
                    let Ok(addr) = addr_str.parse::<SocketAddr>() else {
                        return DnsLatencyResult {
                            name,
                            ip,
                            latency_ms: None,
                            reachable: false,
                            fastest: false,
                        };
                    };

                    let mut samples = Vec::new();
                    for _ in 0..3 {
                        let start = Instant::now();
                        if TcpStream::connect_timeout(&addr, Duration::from_millis(1500)).is_ok() {
                            samples.push(start.elapsed().as_millis() as u64);
                        }
                    }

                    if samples.is_empty() {
                        DnsLatencyResult {
                            name,
                            ip,
                            latency_ms: None,
                            reachable: false,
                            fastest: false,
                        }
                    } else {
                        let avg = samples.iter().sum::<u64>() / samples.len() as u64;
                        DnsLatencyResult {
                            name,
                            ip,
                            latency_ms: Some(avg.max(1)),
                            reachable: true,
                            fastest: false,
                        }
                    }
                })
            })
            .collect();

        let mut results: Vec<DnsLatencyResult> = handles
            .into_iter()
            .filter_map(|h| h.join().ok())
            .collect();

        if let Some(min_idx) = results
            .iter()
            .enumerate()
            .filter(|(_, r)| r.reachable && r.latency_ms.is_some())
            .min_by_key(|(_, r)| r.latency_ms.unwrap_or(u64::MAX))
            .map(|(idx, _)| idx)
        {
            results[min_idx].fastest = true;
        }

        Ok(results)
    })
    .await
    .map_err(|e| format!("Falha interna ao testar latência DNS: {}", e))?
}

#[tauri::command]
pub async fn run_system_integrity_check(mode: String) -> Result<CommandOutputResult, String> {
    if !crate::commands::system::check_is_admin() {
        return Err(
            "Os comandos de integridade do Windows (DISM/SFC) exigem privilégios de Administrador."
                .to_string(),
        );
    }

    let (title, exe, args): (&str, &str, &[&str]) = match mode.as_str() {
        "dism_check" => (
            "DISM — Verificação rápida da imagem",
            "dism.exe",
            &["/Online", "/Cleanup-Image", "/CheckHealth"],
        ),
        "sfc_verify" => (
            "SFC — Verificar arquivos do sistema",
            "sfc.exe",
            &["/verifyonly"],
        ),
        "sfc_scan" => (
            "SFC — Verificar e reparar arquivos",
            "sfc.exe",
            &["/scannow"],
        ),
        _ => return Err("Modo de diagnóstico inválido.".to_string()),
    };

    let title_owned = title.to_string();
    let exe_owned = exe.to_string();
    let args_owned: Vec<String> = args.iter().map(|s| s.to_string()).collect();

    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            let mut cmd = Command::new(&exe_owned);
            cmd.args(&args_owned);
            cmd.creation_flags(CREATE_NO_WINDOW);

            let out = cmd
                .output()
                .map_err(|e| format!("Falha ao executar {}: {}", exe_owned, e))?;

            let stdout = decode_windows_cmd_output(&out.stdout);
            let stderr = decode_windows_cmd_output(&out.stderr);
            let combined = if stderr.is_empty() {
                stdout
            } else if stdout.is_empty() {
                stderr
            } else {
                format!("{}\n\n{}", stdout, stderr)
            };

            let success = out.status.success();
            let _ = append_history(
                "safety",
                &title_owned,
                if success {
                    "Concluído sem erros críticos"
                } else {
                    "Concluído com alertas (verifique a saída na aba Saúde & Rede)"
                },
                false,
                None,
                None,
                None,
            );

            Ok(CommandOutputResult {
                success,
                title: title_owned,
                output: if combined.is_empty() {
                    "Comando finalizado sem saída adicional.".to_string()
                } else {
                    combined
                },
            })
        }
        #[cfg(not(target_os = "windows"))]
        {
            Err("Disponível apenas no Windows.".to_string())
        }
    })
    .await
    .map_err(|e| format!("Falha interna ao executar verificação: {}", e))?
}

#[cfg(test)]
mod tests {
    use super::{decode_windows_cmd_output, parse_battery_report_xml};

    #[test]
    fn parses_battery_report_xml_fields() {
        let sample = r#"<?xml version="1.0" encoding="utf-8"?>
<BatteryReport>
  <Batteries>
    <Battery>
      <Id>ASUS Battery</Id>
      <Manufacturer>ASUSTeK</Manufacturer>
      <Chemistry>LIon</Chemistry>
      <DesignCapacity>48000</DesignCapacity>
      <FullChargeCapacity>39259</FullChargeCapacity>
      <CycleCount>35</CycleCount>
    </Battery>
  </Batteries>
</BatteryReport>"#;
        let parsed = parse_battery_report_xml(sample);
        assert_eq!(parsed.device_name.as_deref(), Some("ASUS Battery"));
        assert_eq!(parsed.manufacturer.as_deref(), Some("ASUSTeK"));
        assert_eq!(parsed.chemistry.as_deref(), Some("LIon"));
        assert_eq!(parsed.design_capacity_mwh, Some(48000));
        assert_eq!(parsed.full_charge_capacity_mwh, Some(39259));
        assert_eq!(parsed.cycle_count, Some(35));
    }

    #[test]
    fn decodes_utf8_and_utf16le_outputs() {
        let utf8 = "Configuração liberada".as_bytes();
        assert_eq!(decode_windows_cmd_output(utf8), "Configuração liberada");

        let mut utf16_bom = vec![0xFF, 0xFE];
        for unit in "Windows OK".encode_utf16() {
            utf16_bom.extend_from_slice(&unit.to_le_bytes());
        }
        assert_eq!(decode_windows_cmd_output(&utf16_bom), "Windows OK");

        let mut utf16_no_bom = Vec::new();
        for unit in "Verification 100% complete.".encode_utf16() {
            utf16_no_bom.extend_from_slice(&unit.to_le_bytes());
        }
        assert_eq!(
            decode_windows_cmd_output(&utf16_no_bom),
            "Verification 100% complete."
        );
    }
}
