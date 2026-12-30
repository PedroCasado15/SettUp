use crate::storage::append_history;
use chrono::{DateTime, Utc};
use serde::{Deserialize, Serialize};
use std::fs;
use std::path::{Path, PathBuf};
use std::time::SystemTime;
use walkdir::WalkDir;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[derive(Debug, Clone, Serialize)]
pub struct CleanupCategory {
    pub id: String,
    pub name: String,
    pub description: String,
    pub path_label: String,
    pub requires_admin: bool,
    pub size_bytes: u64,
    pub file_count: u64,
    pub accessible: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct CategoryCleanupResult {
    pub id: String,
    pub name: String,
    pub freed_bytes: u64,
    pub deleted_files: u64,
    pub skipped_files: u64,
    pub error: Option<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct CleanupReport {
    pub total_freed_bytes: u64,
    pub total_deleted_files: u64,
    pub total_skipped_files: u64,
    pub results: Vec<CategoryCleanupResult>,
}

#[derive(Debug, Clone, Deserialize)]
pub struct OldFileScanRequest {
    pub folders: Vec<String>,
    pub min_age_days: u64,
    pub min_size_mb: u64,
    pub installers_only: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct OldFileItem {
    pub path: String,
    pub name: String,
    pub folder_id: String,
    pub folder_label: String,
    pub relative_path: String,
    pub size_bytes: u64,
    pub days_since_modified: u64,
    pub modified_at: String,
    pub extension: String,
    pub is_installer: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct OldFileScanResult {
    pub files: Vec<OldFileItem>,
    pub total_bytes: u64,
    pub total_count: usize,
    pub truncated: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct TrashFilesReport {
    pub moved_count: usize,
    pub freed_bytes: u64,
    pub failed: Vec<String>,
}

#[derive(Debug, Clone, Serialize)]
pub struct XrayFolderItem {
    pub name: String,
    pub path: String,
    pub size_bytes: u64,
    pub file_count: u64,
    pub share_percent: f32,
}

#[derive(Debug, Clone, Serialize)]
pub struct XrayFileItem {
    pub name: String,
    pub path: String,
    pub parent_dir: String,
    pub size_bytes: u64,
}

#[derive(Debug, Clone, Serialize)]
pub struct DiskXrayResult {
    pub scanned_path: String,
    pub parent_path: Option<String>,
    pub total_scanned_bytes: u64,
    pub total_files: u64,
    pub top_folders: Vec<XrayFolderItem>,
    pub top_files: Vec<XrayFileItem>,
    pub skipped_entries: u64,
}

struct TargetSpec {
    id: &'static str,
    name: &'static str,
    description: &'static str,
    path_label: &'static str,
    requires_admin: bool,
}

const TARGETS: &[TargetSpec] = &[
    TargetSpec {
        id: "user_temp",
        name: "Temporários do Usuário",
        description: "Arquivos temporários criados por programas abertos e instaladores.",
        path_label: "%TEMP%",
        requires_admin: false,
    },
    TargetSpec {
        id: "windows_temp",
        name: "Temporários do Windows",
        description: "Arquivos temporários do sistema operacional em C:\\Windows\\Temp.",
        path_label: "C:\\Windows\\Temp",
        requires_admin: true,
    },
    TargetSpec {
        id: "windows_update_cache",
        name: "Cache do Windows Update",
        description: "Restos de pacotes já baixados e instalados pelo Windows Update.",
        path_label: "SoftwareDistribution\\Download",
        requires_admin: true,
    },
    TargetSpec {
        id: "directx_shader_cache",
        name: "Cache de Shaders DirectX",
        description: "Shaders compilados antigos (são recriados automaticamente quando necessário).",
        path_label: "%LOCALAPPDATA%\\D3DSCache",
        requires_admin: false,
    },
    TargetSpec {
        id: "thumbnail_cache",
        name: "Cache de Miniaturas e Ícones",
        description: "Apenas arquivos thumbcache_*.db e iconcache_*.db do Explorador de Arquivos.",
        path_label: "Microsoft\\Windows\\Explorer",
        requires_admin: false,
    },
    TargetSpec {
        id: "recycle_bin",
        name: "Lixeira do Windows",
        description: "Remove definitivamente os arquivos já enviados para a Lixeira.",
        path_label: "Lixeira (todos os discos)",
        requires_admin: false,
    },
];

pub fn is_safe_thumbcache_file(file_name: &str) -> bool {
    let lower = file_name.to_ascii_lowercase();
    lower.ends_with(".db") && (lower.starts_with("thumbcache_") || lower.starts_with("iconcache_"))
}

pub fn is_installer_extension(ext: &str) -> bool {
    matches!(
        ext.trim_start_matches('.').to_ascii_lowercase().as_str(),
        "exe" | "msi" | "msix" | "zip" | "rar" | "7z" | "iso" | "cab"
    )
}

pub fn should_ignore_user_entry(name: &str, is_dir: bool) -> bool {
    let lower = name.to_ascii_lowercase();
    if is_dir {
        matches!(
            lower.as_str(),
            ".git" | "node_modules" | ".venv" | "target" | "$recycle.bin"
        )
    } else {
        matches!(lower.as_str(), "desktop.ini" | "thumbs.db" | ".ds_store")
            || lower.starts_with("~$")
    }
}

pub fn is_path_within_allowed_roots(path: &Path, allowed_roots: &[PathBuf]) -> bool {
    let Ok(canon_path) = fs::canonicalize(path) else {
        return false;
    };
    allowed_roots.iter().any(|root| {
        fs::canonicalize(root)
            .map(|canon_root| canon_path.starts_with(&canon_root) && canon_path != canon_root)
            .unwrap_or(false)
    })
}

fn target_dir(id: &str) -> Option<PathBuf> {
    let local_app_data = std::env::var_os("LOCALAPPDATA").map(PathBuf::from);
    match id {
        "user_temp" => Some(std::env::temp_dir()),
        "windows_temp" => Some(PathBuf::from(r"C:\Windows\Temp")),
        "windows_update_cache" => Some(PathBuf::from(r"C:\Windows\SoftwareDistribution\Download")),
        "directx_shader_cache" => local_app_data.map(|p| p.join("D3DSCache")),
        "thumbnail_cache" => local_app_data.map(|p| p.join("Microsoft").join("Windows").join("Explorer")),
        _ => None,
    }
}

#[cfg(target_os = "windows")]
fn read_user_shell_folder(value_name: &str) -> Option<PathBuf> {
    use winreg::enums::{HKEY_CURRENT_USER, KEY_READ};
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let key = hkcu
        .open_subkey_with_flags(
            r"Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders",
            KEY_READ,
        )
        .ok()?;
    let raw: String = key.get_value(value_name).ok()?;
    let expanded = crate::commands::startup::expand_env_vars(&raw);
    let p = PathBuf::from(expanded);
    if p.exists() {
        Some(p)
    } else {
        None
    }
}

#[cfg(not(target_os = "windows"))]
fn read_user_shell_folder(_value_name: &str) -> Option<PathBuf> {
    None
}

fn resolve_user_folder(folder_id: &str) -> Option<(PathBuf, &'static str)> {
    let home = std::env::var_os("USERPROFILE").map(PathBuf::from);
    match folder_id {
        "downloads" => {
            let path = read_user_shell_folder("{374DE290-123F-4565-9164-39C4925E467B}")
                .or_else(|| home.map(|h| h.join("Downloads")))?;
            Some((path, "Downloads"))
        }
        "desktop" => {
            let path = read_user_shell_folder("Desktop")
                .or_else(|| home.map(|h| h.join("Desktop")))?;
            Some((path, "Área de Trabalho"))
        }
        "documents" => {
            let path = read_user_shell_folder("Personal")
                .or_else(|| home.map(|h| h.join("Documents")))?;
            Some((path, "Documentos"))
        }
        _ => None,
    }
}

fn all_allowed_user_roots() -> Vec<PathBuf> {
    ["downloads", "desktop", "documents"]
        .iter()
        .filter_map(|id| resolve_user_folder(id).map(|(p, _)| p))
        .collect()
}

fn scan_directory(dir: &Path, only_thumbcache: bool) -> (u64, u64, bool) {
    if !dir.exists() {
        return (0, 0, true);
    }
    let walker = if only_thumbcache {
        WalkDir::new(dir).max_depth(1).follow_links(false)
    } else {
        WalkDir::new(dir).min_depth(1).follow_links(false)
    };

    let mut total_bytes = 0u64;
    let mut file_count = 0u64;
    let mut saw_error = false;

    for entry in walker {
        match entry {
            Ok(e) => {
                if !e.file_type().is_file() {
                    continue;
                }
                if only_thumbcache {
                    let name = e.file_name().to_string_lossy();
                    if !is_safe_thumbcache_file(&name) {
                        continue;
                    }
                }
                if let Ok(meta) = e.metadata() {
                    total_bytes = total_bytes.saturating_add(meta.len());
                    file_count = file_count.saturating_add(1);
                }
            }
            Err(_) => {
                saw_error = true;
            }
        }
    }

    (total_bytes, file_count, !saw_error || file_count > 0)
}

fn clean_directory(dir: &Path, only_thumbcache: bool) -> (u64, u64, u64) {
    if !dir.exists() {
        return (0, 0, 0);
    }

    let mut freed = 0u64;
    let mut deleted = 0u64;
    let mut skipped = 0u64;

    if only_thumbcache {
        if let Ok(read_dir) = fs::read_dir(dir) {
            for item in read_dir.flatten() {
                let path = item.path();
                if !path.is_file() {
                    continue;
                }
                let name = item.file_name().to_string_lossy().to_string();
                if !is_safe_thumbcache_file(&name) {
                    continue;
                }
                let size = item.metadata().map(|m| m.len()).unwrap_or(0);
                match fs::remove_file(&path) {
                    Ok(_) => {
                        freed = freed.saturating_add(size);
                        deleted = deleted.saturating_add(1);
                    }
                    Err(_) => {
                        skipped = skipped.saturating_add(1);
                    }
                }
            }
        }
        return (freed, deleted, skipped);
    }

    let mut dirs_to_remove: Vec<PathBuf> = Vec::new();
    for entry in WalkDir::new(dir).min_depth(1).follow_links(false).contents_first(true) {
        let Ok(e) = entry else {
            skipped = skipped.saturating_add(1);
            continue;
        };
        let path = e.path();
        if e.file_type().is_symlink() {
            continue;
        }
        if e.file_type().is_file() {
            let size = e.metadata().map(|m| m.len()).unwrap_or(0);
            match fs::remove_file(path) {
                Ok(_) => {
                    freed = freed.saturating_add(size);
                    deleted = deleted.saturating_add(1);
                }
                Err(_) => {
                    skipped = skipped.saturating_add(1);
                }
            }
        } else if e.file_type().is_dir() && path != dir {
            dirs_to_remove.push(path.to_path_buf());
        }
    }

    for sub in dirs_to_remove {
        let _ = fs::remove_dir(&sub);
    }

    (freed, deleted, skipped)
}

#[cfg(target_os = "windows")]
fn query_recycle_bin() -> (u64, u64) {
    use windows::core::PCWSTR;
    use windows::Win32::UI::Shell::{SHQueryRecycleBinW, SHQUERYRBINFO};

    unsafe {
        let mut info = SHQUERYRBINFO {
            cbSize: std::mem::size_of::<SHQUERYRBINFO>() as u32,
            i64Size: 0,
            i64NumItems: 0,
        };
        if SHQueryRecycleBinW(PCWSTR::null(), &mut info).is_ok() {
            (
                info.i64Size.max(0) as u64,
                info.i64NumItems.max(0) as u64,
            )
        } else {
            (0, 0)
        }
    }
}

#[cfg(not(target_os = "windows"))]
fn query_recycle_bin() -> (u64, u64) {
    (0, 0)
}

#[cfg(target_os = "windows")]
fn empty_recycle_bin() -> Result<(u64, u64), String> {
    use windows::core::PCWSTR;
    use windows::Win32::UI::Shell::{
        SHEmptyRecycleBinW, SHERB_NOCONFIRMATION, SHERB_NOPROGRESSUI, SHERB_NOSOUND,
    };

    let (bytes_before, items_before) = query_recycle_bin();
    if items_before == 0 && bytes_before == 0 {
        return Ok((0, 0));
    }

    let hr = unsafe {
        SHEmptyRecycleBinW(
            None,
            PCWSTR::null(),
            SHERB_NOCONFIRMATION | SHERB_NOPROGRESSUI | SHERB_NOSOUND,
        )
    };

    if hr.is_ok() {
        Ok((bytes_before, items_before))
    } else {
        let (bytes_after, items_after) = query_recycle_bin();
        if items_after < items_before || bytes_after < bytes_before {
            Ok((
                bytes_before.saturating_sub(bytes_after),
                items_before.saturating_sub(items_after),
            ))
        } else {
            Err("Não foi possível esvaziar a Lixeira (talvez já esteja vazia ou em uso).".to_string())
        }
    }
}

#[cfg(not(target_os = "windows"))]
fn empty_recycle_bin() -> Result<(u64, u64), String> {
    Err("Disponível apenas no Windows.".to_string())
}

pub fn scan_cleanup_targets_blocking() -> Result<Vec<CleanupCategory>, String> {
    let is_admin = crate::commands::system::check_is_admin();
    let mut results = Vec::with_capacity(TARGETS.len());

    for spec in TARGETS {
        let (size_bytes, file_count, accessible) = if spec.id == "recycle_bin" {
            let (b, c) = query_recycle_bin();
            (b, c, true)
        } else if spec.requires_admin && !is_admin {
            if let Some(dir) = target_dir(spec.id) {
                let (b, c, acc) = scan_directory(&dir, spec.id == "thumbnail_cache");
                (b, c, acc && is_admin)
            } else {
                (0, 0, false)
            }
        } else if let Some(dir) = target_dir(spec.id) {
            scan_directory(&dir, spec.id == "thumbnail_cache")
        } else {
            (0, 0, false)
        };

        results.push(CleanupCategory {
            id: spec.id.to_string(),
            name: spec.name.to_string(),
            description: spec.description.to_string(),
            path_label: spec.path_label.to_string(),
            requires_admin: spec.requires_admin,
            size_bytes,
            file_count,
            accessible,
        });
    }

    Ok(results)
}

#[tauri::command]
pub async fn scan_cleanup_targets() -> Result<Vec<CleanupCategory>, String> {
    tauri::async_runtime::spawn_blocking(scan_cleanup_targets_blocking)
        .await
        .map_err(|e| format!("Falha interna ao analisar limpeza: {}", e))?
}

pub fn run_cleanup_internal(
    category_ids: &[String],
    record_history: bool,
) -> Result<CleanupReport, String> {
    let is_admin = crate::commands::system::check_is_admin();
    let mut total_freed_bytes = 0u64;
    let mut total_deleted_files = 0u64;
    let mut total_skipped_files = 0u64;
    let mut results = Vec::new();

    for spec in TARGETS {
        if !category_ids.iter().any(|id| id == spec.id) {
            continue;
        }
        if spec.requires_admin && !is_admin {
            results.push(CategoryCleanupResult {
                id: spec.id.to_string(),
                name: spec.name.to_string(),
                freed_bytes: 0,
                deleted_files: 0,
                skipped_files: 0,
                error: Some("Requer privilégios de Administrador.".to_string()),
            });
            continue;
        }

        if spec.id == "recycle_bin" {
            match empty_recycle_bin() {
                Ok((freed, deleted)) => {
                    total_freed_bytes = total_freed_bytes.saturating_add(freed);
                    total_deleted_files = total_deleted_files.saturating_add(deleted);
                    results.push(CategoryCleanupResult {
                        id: spec.id.to_string(),
                        name: spec.name.to_string(),
                        freed_bytes: freed,
                        deleted_files: deleted,
                        skipped_files: 0,
                        error: None,
                    });
                }
                Err(err) => {
                    results.push(CategoryCleanupResult {
                        id: spec.id.to_string(),
                        name: spec.name.to_string(),
                        freed_bytes: 0,
                        deleted_files: 0,
                        skipped_files: 0,
                        error: Some(err),
                    });
                }
            }
            continue;
        }

        let Some(dir) = target_dir(spec.id) else {
            continue;
        };
        let (freed, deleted, skipped) = clean_directory(&dir, spec.id == "thumbnail_cache");
        total_freed_bytes = total_freed_bytes.saturating_add(freed);
        total_deleted_files = total_deleted_files.saturating_add(deleted);
        total_skipped_files = total_skipped_files.saturating_add(skipped);
        results.push(CategoryCleanupResult {
            id: spec.id.to_string(),
            name: spec.name.to_string(),
            freed_bytes: freed,
            deleted_files: deleted,
            skipped_files: skipped,
            error: None,
        });
    }

    if record_history {
        let freed_mb = (total_freed_bytes as f64) / (1024.0 * 1024.0);
        let _ = append_history(
            "cleanup",
            "Limpeza segura executada",
            &format!(
                "{:.1} MB liberados • {} removidos • {} em uso ignorados",
                freed_mb, total_deleted_files, total_skipped_files
            ),
            false,
            None,
            None,
            None,
        );
    }

    Ok(CleanupReport {
        total_freed_bytes,
        total_deleted_files,
        total_skipped_files,
        results,
    })
}

#[tauri::command]
pub async fn run_cleanup(category_ids: Vec<String>) -> Result<CleanupReport, String> {
    tauri::async_runtime::spawn_blocking(move || run_cleanup_internal(&category_ids, true))
        .await
        .map_err(|e| format!("Falha interna ao executar limpeza: {}", e))?
}

fn scan_old_files_blocking(request: OldFileScanRequest) -> Result<OldFileScanResult, String> {
    let requested_folders: Vec<String> = if request.folders.is_empty() {
        vec!["downloads".to_string()]
    } else {
        request.folders
    };

    let min_bytes = request.min_size_mb.saturating_mul(1024 * 1024);
    let now = SystemTime::now();
    let mut files: Vec<OldFileItem> = Vec::new();

    for folder_id in requested_folders {
        let Some((root, folder_label)) = resolve_user_folder(&folder_id) else {
            continue;
        };
        if !root.exists() {
            continue;
        }

        let walker = WalkDir::new(&root)
            .min_depth(1)
            .max_depth(4)
            .follow_links(false)
            .into_iter()
            .filter_entry(|e| {
                if e.depth() == 0 {
                    return true;
                }
                let name = e.file_name().to_string_lossy();
                !should_ignore_user_entry(&name, e.file_type().is_dir())
            });

        for entry in walker.flatten() {
            if !entry.file_type().is_file() {
                continue;
            }
            let name = entry.file_name().to_string_lossy().to_string();
            let path = entry.path();
            let Ok(meta) = entry.metadata() else {
                continue;
            };
            let size_bytes = meta.len();
            if size_bytes < min_bytes {
                continue;
            }

            let Ok(modified) = meta.modified() else {
                continue;
            };
            let days_since_modified = now
                .duration_since(modified)
                .map(|d| d.as_secs() / 86_400)
                .unwrap_or(0);
            if days_since_modified < request.min_age_days {
                continue;
            }

            let extension = path
                .extension()
                .map(|e| e.to_string_lossy().to_ascii_lowercase())
                .unwrap_or_default();
            let is_installer = is_installer_extension(&extension);
            if request.installers_only && !is_installer {
                continue;
            }

            let relative_path = path
                .strip_prefix(&root)
                .map(|p| p.to_string_lossy().to_string())
                .unwrap_or_else(|_| name.clone());
            let modified_at: DateTime<Utc> = modified.into();

            files.push(OldFileItem {
                path: path.to_string_lossy().to_string(),
                name,
                folder_id: folder_id.clone(),
                folder_label: folder_label.to_string(),
                relative_path,
                size_bytes,
                days_since_modified,
                modified_at: modified_at.to_rfc3339(),
                extension,
                is_installer,
            });
        }
    }

    files.sort_by(|a, b| {
        b.size_bytes
            .cmp(&a.size_bytes)
            .then_with(|| b.days_since_modified.cmp(&a.days_since_modified))
    });

    let total_count = files.len();
    let total_bytes: u64 = files.iter().map(|f| f.size_bytes).sum();
    let truncated = total_count > 300;
    if truncated {
        files.truncate(300);
    }

    Ok(OldFileScanResult {
        files,
        total_bytes,
        total_count,
        truncated,
    })
}

#[tauri::command]
pub async fn scan_old_files(request: OldFileScanRequest) -> Result<OldFileScanResult, String> {
    tauri::async_runtime::spawn_blocking(move || scan_old_files_blocking(request))
        .await
        .map_err(|e| format!("Falha interna ao buscar arquivos antigos: {}", e))?
}

fn move_files_to_trash_blocking(paths: Vec<String>) -> Result<TrashFilesReport, String> {
    if paths.is_empty() {
        return Ok(TrashFilesReport {
            moved_count: 0,
            freed_bytes: 0,
            failed: Vec::new(),
        });
    }

    let allowed_roots = all_allowed_user_roots();
    let mut moved_count = 0usize;
    let mut freed_bytes = 0u64;
    let mut failed = Vec::new();

    for raw_path in paths {
        let path = PathBuf::from(&raw_path);
        let label = path
            .file_name()
            .map(|n| n.to_string_lossy().to_string())
            .unwrap_or_else(|| raw_path.clone());

        if !path.is_file() {
            failed.push(format!("'{}' não existe ou não é um arquivo.", label));
            continue;
        }
        if !is_path_within_allowed_roots(&path, &allowed_roots) {
            failed.push(format!(
                "'{}' está fora das pastas seguras permitidas (Downloads, Área de Trabalho, Documentos).",
                label
            ));
            continue;
        }

        let size = fs::metadata(&path).map(|m| m.len()).unwrap_or(0);
        match trash::delete(&path) {
            Ok(_) => {
                moved_count += 1;
                freed_bytes = freed_bytes.saturating_add(size);
            }
            Err(err) => {
                failed.push(format!("Não foi possível mover '{}': {}", label, err));
            }
        }
    }

    if moved_count > 0 {
        let freed_mb = (freed_bytes as f64) / (1024.0 * 1024.0);
        let _ = append_history(
            "cleanup",
            "Arquivos antigos movidos para a Lixeira",
            &format!(
                "{} arquivo(s) • {:.1} MB enviados (podem ser restaurados pela Lixeira)",
                moved_count, freed_mb
            ),
            false,
            None,
            None,
            None,
        );
    }

    Ok(TrashFilesReport {
        moved_count,
        freed_bytes,
        failed,
    })
}

#[tauri::command]
pub async fn move_files_to_trash(paths: Vec<String>) -> Result<TrashFilesReport, String> {
    tauri::async_runtime::spawn_blocking(move || move_files_to_trash_blocking(paths))
        .await
        .map_err(|e| format!("Falha interna ao mover para a Lixeira: {}", e))?
}

#[tauri::command]
pub fn reveal_in_explorer(path: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    if !target.exists() {
        return Err("Arquivo não encontrado no disco.".to_string());
    }
    let allowed_roots = all_allowed_user_roots();
    if !is_path_within_allowed_roots(&target, &allowed_roots) {
        return Err("Abertura permitida apenas dentro das pastas seguras.".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        let canonical = fs::canonicalize(&target).unwrap_or(target);
        let raw_str = canonical.to_string_lossy();
        let cleaned = raw_str.strip_prefix(r"\\?\").unwrap_or(&raw_str);
        std::process::Command::new("explorer.exe")
            .raw_arg(format!("/select,\"{}\"", cleaned))
            .spawn()
            .map_err(|e| format!("Não foi possível abrir o Explorador de Arquivos: {}", e))?;
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Disponível apenas no Windows.".to_string())
    }
}

fn should_skip_xray_dir(name: &str) -> bool {
    matches!(
        name.to_ascii_lowercase().as_str(),
        "$recycle.bin" | "system volume information" | "recovery" | "msocache"
    )
}

#[tauri::command]
pub async fn scan_disk_xray(target_path: Option<String>) -> Result<DiskXrayResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        use std::collections::HashMap;

        let root = match target_path.as_deref().map(str::trim) {
            Some(p) if !p.is_empty() => PathBuf::from(p),
            _ => std::env::var_os("USERPROFILE")
                .map(PathBuf::from)
                .ok_or_else(|| "Não foi possível localizar a pasta do usuário.".to_string())?,
        };

        if !root.exists() || !root.is_dir() {
            return Err("A pasta selecionada não existe ou não é acessível.".to_string());
        }

        let parent_path = root.parent().map(|p| p.to_string_lossy().to_string());
        let mut child_totals: HashMap<PathBuf, (u64, u64)> = HashMap::new();
        let mut top_files: Vec<XrayFileItem> = Vec::new();
        let mut total_scanned_bytes = 0u64;
        let mut total_files = 0u64;
        let mut skipped_entries = 0u64;

        let walker = WalkDir::new(&root)
            .min_depth(1)
            .follow_links(false)
            .into_iter()
            .filter_entry(|e| {
                if e.depth() == 0 {
                    return true;
                }
                if e.file_type().is_dir() {
                    let name = e.file_name().to_string_lossy();
                    return !should_skip_xray_dir(&name);
                }
                true
            });

        for entry_res in walker {
            let Ok(entry) = entry_res else {
                skipped_entries = skipped_entries.saturating_add(1);
                continue;
            };
            if !entry.file_type().is_file() {
                continue;
            }
            let Ok(meta) = entry.metadata() else {
                skipped_entries = skipped_entries.saturating_add(1);
                continue;
            };

            let size = meta.len();
            total_scanned_bytes = total_scanned_bytes.saturating_add(size);
            total_files = total_files.saturating_add(1);

            let path = entry.path();
            if let Ok(rel) = path.strip_prefix(&root) {
                if let Some(first_comp) = rel.components().next() {
                    let child_path = root.join(first_comp.as_os_str());
                    let key = if rel.components().count() > 1 {
                        child_path
                    } else {
                        // Arquivos soltos diretamente na raiz são agrupados por "(Arquivos na raiz)"
                        root.join("(Arquivos soltos na raiz)")
                    };
                    let slot = child_totals.entry(key).or_insert((0, 0));
                    slot.0 = slot.0.saturating_add(size);
                    slot.1 = slot.1.saturating_add(1);
                }
            }

            // Mantém apenas candidatos relevantes para top_files (evita alocar milhões de structs)
            let min_keep = if top_files.len() >= 20 {
                top_files.last().map(|f| f.size_bytes).unwrap_or(0)
            } else {
                0
            };
            if size >= min_keep && size > 0 {
                let name = entry.file_name().to_string_lossy().to_string();
                let parent_dir = path
                    .parent()
                    .map(|p| p.to_string_lossy().to_string())
                    .unwrap_or_default();
                top_files.push(XrayFileItem {
                    name,
                    path: path.to_string_lossy().to_string(),
                    parent_dir,
                    size_bytes: size,
                });
                top_files.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
                if top_files.len() > 20 {
                    top_files.truncate(20);
                }
            }
        }

        let mut top_folders: Vec<XrayFolderItem> = child_totals
            .into_iter()
            .map(|(path, (size_bytes, file_count))| {
                let name = path
                    .file_name()
                    .map(|n| n.to_string_lossy().to_string())
                    .unwrap_or_else(|| path.to_string_lossy().to_string());
                let share_percent = if total_scanned_bytes > 0 {
                    ((size_bytes as f64 / total_scanned_bytes as f64) * 100.0) as f32
                } else {
                    0.0
                };
                let item_path = if name == "(Arquivos soltos na raiz)" {
                    root.to_string_lossy().to_string()
                } else {
                    path.to_string_lossy().to_string()
                };
                XrayFolderItem {
                    name,
                    path: item_path,
                    size_bytes,
                    file_count,
                    share_percent: (share_percent * 10.0).round() / 10.0,
                }
            })
            .collect();
        top_folders.sort_by(|a, b| b.size_bytes.cmp(&a.size_bytes));
        top_folders.truncate(15);

        Ok(DiskXrayResult {
            scanned_path: root.to_string_lossy().to_string(),
            parent_path,
            total_scanned_bytes,
            total_files,
            top_folders,
            top_files,
            skipped_entries,
        })
    })
    .await
    .map_err(|e| format!("Falha interna no Raio-X de Disco: {}", e))?
}

#[tauri::command]
pub fn open_path_in_explorer(path: String) -> Result<(), String> {
    let target = PathBuf::from(&path);
    if !target.exists() {
        return Err("Caminho não encontrado no disco.".to_string());
    }

    #[cfg(target_os = "windows")]
    {
        let canonical = fs::canonicalize(&target).unwrap_or_else(|_| target.clone());
        let raw_str = canonical.to_string_lossy();
        let cleaned = raw_str.strip_prefix(r"\\?\").unwrap_or(&raw_str);
        let arg = if target.is_file() {
            format!("/select,\"{}\"", cleaned)
        } else {
            format!("\"{}\"", cleaned)
        };
        std::process::Command::new("explorer.exe")
            .raw_arg(arg)
            .spawn()
            .map_err(|e| format!("Não foi possível abrir o Explorador de Arquivos: {}", e))?;
        Ok(())
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Disponível apenas no Windows.".to_string())
    }
}

#[cfg(test)]
mod tests {
    use super::{
        is_installer_extension, is_path_within_allowed_roots, is_safe_thumbcache_file,
        should_ignore_user_entry,
    };
    use std::fs;
    use std::time::{SystemTime, UNIX_EPOCH};

    #[test]
    fn accepts_only_thumbcache_and_iconcache_db_files() {
        assert!(is_safe_thumbcache_file("thumbcache_256.db"));
        assert!(is_safe_thumbcache_file("THUMBCACHE_96.DB"));
        assert!(is_safe_thumbcache_file("iconcache_idx.db"));
        assert!(!is_safe_thumbcache_file("explorer.exe"));
        assert!(!is_safe_thumbcache_file("thumbcache_256.bak"));
        assert!(!is_safe_thumbcache_file("notes.db"));
        assert!(!is_safe_thumbcache_file("desktop.ini"));
    }

    #[test]
    fn recognizes_installer_and_archive_extensions() {
        assert!(is_installer_extension("exe"));
        assert!(is_installer_extension(".MSI"));
        assert!(is_installer_extension("7z"));
        assert!(is_installer_extension("ISO"));
        assert!(!is_installer_extension("pdf"));
        assert!(!is_installer_extension("png"));
        assert!(!is_installer_extension(""));
    }

    #[test]
    fn ignores_noisy_directories_and_system_files() {
        assert!(should_ignore_user_entry("node_modules", true));
        assert!(should_ignore_user_entry(".GIT", true));
        assert!(should_ignore_user_entry("target", true));
        assert!(!should_ignore_user_entry("Instaladores", true));
        assert!(should_ignore_user_entry("desktop.ini", false));
        assert!(should_ignore_user_entry("Thumbs.db", false));
        assert!(should_ignore_user_entry("~$relatorio.docx", false));
        assert!(!should_ignore_user_entry("setup.exe", false));
    }

    #[test]
    fn checks_allowed_roots_safely() {
        let stamp = SystemTime::now()
            .duration_since(UNIX_EPOCH)
            .unwrap()
            .as_nanos();
        let base = std::env::temp_dir().join(format!("settup_test_{}", stamp));
        let allowed = base.join("downloads");
        let outside = base.join("outside.txt");
        let inside = allowed.join("old.zip");

        fs::create_dir_all(&allowed).unwrap();
        fs::write(&inside, b"ok").unwrap();
        fs::write(&outside, b"no").unwrap();

        let roots = vec![allowed.clone()];
        assert!(is_path_within_allowed_roots(&inside, &roots));
        assert!(!is_path_within_allowed_roots(&allowed, &roots));
        assert!(!is_path_within_allowed_roots(&outside, &roots));

        let _ = fs::remove_dir_all(&base);
    }
}
