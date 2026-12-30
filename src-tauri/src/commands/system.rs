use serde::Serialize;
use std::time::Duration;
use sysinfo::{Disks, System};

#[derive(Debug, Clone, Serialize)]
pub struct DiskInfo {
    pub name: String,
    pub mount_point: String,
    pub total_bytes: u64,
    pub available_bytes: u64,
    pub file_system: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct SystemOverview {
    pub is_admin: bool,
    pub is_laptop: bool,
    pub battery_percent: Option<u8>,
    pub on_ac_power: Option<bool>,
    pub os_name: String,
    pub os_version: String,
    pub hostname: String,
    pub uptime_seconds: u64,
    pub cpu_name: String,
    pub cpu_usage_percent: f32,
    pub cpu_cores: usize,
    pub ram_total_bytes: u64,
    pub ram_used_bytes: u64,
    pub disks: Vec<DiskInfo>,
}

#[cfg(target_os = "windows")]
pub fn check_is_admin() -> bool {
    use std::ffi::c_void;
    use windows::Win32::Foundation::{CloseHandle, HANDLE};
    use windows::Win32::Security::{
        GetTokenInformation, TokenElevation, TOKEN_ELEVATION, TOKEN_QUERY,
    };
    use windows::Win32::System::Threading::{GetCurrentProcess, OpenProcessToken};

    unsafe {
        let mut token = HANDLE::default();
        if OpenProcessToken(GetCurrentProcess(), TOKEN_QUERY, &mut token).is_err() {
            return false;
        }
        let mut elevation = TOKEN_ELEVATION::default();
        let mut return_len = 0u32;
        let ok = GetTokenInformation(
            token,
            TokenElevation,
            Some(&mut elevation as *mut _ as *mut c_void),
            std::mem::size_of::<TOKEN_ELEVATION>() as u32,
            &mut return_len,
        )
        .is_ok();
        let _ = CloseHandle(token);
        ok && elevation.TokenIsElevated != 0
    }
}

#[cfg(not(target_os = "windows"))]
pub fn check_is_admin() -> bool {
    false
}

#[cfg(target_os = "windows")]
pub fn get_power_status() -> (bool, Option<u8>, Option<bool>) {
    use windows::Win32::System::Power::{GetSystemPowerStatus, SYSTEM_POWER_STATUS};

    unsafe {
        let mut status = SYSTEM_POWER_STATUS::default();
        if GetSystemPowerStatus(&mut status).is_err() {
            return (false, None, None);
        }
        let is_laptop = status.BatteryFlag != 128 && status.BatteryFlag != 255;
        let battery_percent = if is_laptop && status.BatteryLifePercent <= 100 {
            Some(status.BatteryLifePercent)
        } else {
            None
        };
        let on_ac_power = match status.ACLineStatus {
            0 => Some(false),
            1 => Some(true),
            _ => None,
        };
        (is_laptop, battery_percent, on_ac_power)
    }
}

#[cfg(not(target_os = "windows"))]
pub fn get_power_status() -> (bool, Option<u8>, Option<bool>) {
    (false, None, None)
}

pub fn get_system_overview_blocking() -> Result<SystemOverview, String> {
    let mut sys = System::new_all()
        .map_err(|e| format!("Falha ao coletar informações do sistema: {}", e))?;
    std::thread::sleep(Duration::from_millis(160));
    sys.refresh_cpu_usage();
    sys.refresh_memory();

    let cpu_name = sys
        .cpus()
        .first()
        .map(|c| c.brand().trim().to_string())
        .filter(|s| !s.is_empty())
        .unwrap_or_else(|| "Processador desconhecido".to_string());
    let cpu_usage_percent = sys.global_cpu_usage();
    let cpu_cores = sys.cpus().len();

    let disks = match Disks::new_with_refreshed_list() {
        Ok(disks_list) => disks_list
            .iter()
            .map(|d| DiskInfo {
                name: d.name().to_string_lossy().to_string(),
                mount_point: d.mount_point().to_string_lossy().to_string(),
                total_bytes: d.total_space(),
                available_bytes: d.available_space(),
                file_system: d.file_system().to_string_lossy().to_string(),
            })
            .collect(),
        Err(_) => Vec::new(),
    };

    let (is_laptop, battery_percent, on_ac_power) = get_power_status();

    Ok(SystemOverview {
        is_admin: check_is_admin(),
        is_laptop,
        battery_percent,
        on_ac_power,
        os_name: System::name().unwrap_or_else(|_| "Windows".to_string()),
        os_version: System::long_os_version()
            .or_else(|_| System::os_version())
            .unwrap_or_else(|_| "Desconhecida".to_string()),
        hostname: System::host_name().unwrap_or_else(|_| "Este Computador".to_string()),
        uptime_seconds: System::uptime().unwrap_or(0),
        cpu_name,
        cpu_usage_percent,
        cpu_cores,
        ram_total_bytes: sys.total_memory(),
        ram_used_bytes: sys.used_memory(),
        disks,
    })
}

#[tauri::command]
pub async fn get_system_overview() -> Result<SystemOverview, String> {
    tauri::async_runtime::spawn_blocking(get_system_overview_blocking)
        .await
        .map_err(|e| format!("Falha interna ao coletar visão geral: {}", e))?
}

#[tauri::command]
pub fn relaunch_as_admin(app: tauri::AppHandle) -> Result<(), String> {
    #[cfg(target_os = "windows")]
    {
        use std::os::windows::ffi::OsStrExt;
        use windows::core::PCWSTR;
        use windows::Win32::UI::Shell::ShellExecuteW;
        use windows::Win32::UI::WindowsAndMessaging::SW_SHOWNORMAL;

        let exe = std::env::current_exe()
            .map_err(|e| format!("Não foi possível localizar o executável atual: {}", e))?;

        let verb: Vec<u16> = "runas\0".encode_utf16().collect();
        let file: Vec<u16> = exe
            .as_os_str()
            .encode_wide()
            .chain(std::iter::once(0))
            .collect();

        let result = unsafe {
            ShellExecuteW(
                None,
                PCWSTR(verb.as_ptr()),
                PCWSTR(file.as_ptr()),
                PCWSTR::null(),
                PCWSTR::null(),
                SW_SHOWNORMAL,
            )
        };

        if result.0 as isize > 32 {
            app.exit(0);
            Ok(())
        } else {
            Err("Elevação para Administrador cancelada ou negada pelo Windows.".to_string())
        }
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = app;
        Err("Disponível apenas no Windows.".to_string())
    }
}
