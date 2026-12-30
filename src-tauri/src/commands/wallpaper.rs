use crate::commands::health::decode_windows_cmd_output;
use crate::storage::{append_history, data_dir, next_id};
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::HashMap;
use std::fs;
use std::path::{Path, PathBuf};
use std::process::Command;
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::Mutex;
use std::time::Duration;
use tauri::{Emitter, Manager, WebviewUrl, WebviewWindowBuilder};

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

static MANUAL_PAUSED: AtomicBool = AtomicBool::new(false);
static MONITOR_RUNNING: AtomicBool = AtomicBool::new(false);
static CURRENT_PLAYBACK: Mutex<Option<WallpaperPlaybackState>> = Mutex::new(None);
static GH_REPO_CACHE: Mutex<Option<HashMap<String, Vec<GalleryWallpaperItem>>>> = Mutex::new(None);

const VALID_PRESETS: &[&str] = &[
    "sett-arena",
    "aurora-borealis",
    "cyber-waves",
    "deep-starfield",
    "emerald-matrix",
];

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct CustomWallpaperItem {
    pub id: String,
    pub name: String,
    pub path: String,
    pub kind: String, // "video" | "image"
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct WallpaperConfig {
    pub enabled: bool,
    pub launch_with_app: bool,
    pub source_kind: String, // "preset" | "video" | "image"
    pub preset_id: String,
    pub custom_path: Option<String>,
    pub fit_mode: String, // "cover" | "contain"
    pub muted: bool,
    pub volume: u8,         // 0..=100
    pub playback_rate: f32, // 0.5..=1.5
    pub pause_on_fullscreen: bool,
    pub pause_on_battery: bool,
    pub minimize_to_tray_on_close: bool,
    #[serde(default)]
    pub library: Vec<CustomWallpaperItem>,
}

impl Default for WallpaperConfig {
    fn default() -> Self {
        Self {
            enabled: false,
            launch_with_app: false,
            source_kind: "preset".to_string(),
            preset_id: "sett-arena".to_string(),
            custom_path: None,
            fit_mode: "cover".to_string(),
            muted: true,
            volume: 0,
            playback_rate: 1.0,
            pause_on_fullscreen: true,
            pause_on_battery: true,
            minimize_to_tray_on_close: true,
            library: Vec::new(),
        }
    }
}

#[derive(Debug, Clone, Serialize, Deserialize, PartialEq, Eq)]
pub struct WallpaperPlaybackState {
    pub paused: bool,
    pub manual_paused: bool,
    pub reason: Option<String>,
}

impl Default for WallpaperPlaybackState {
    fn default() -> Self {
        Self {
            paused: false,
            manual_paused: false,
            reason: None,
        }
    }
}

#[derive(Debug, Clone, Serialize)]
pub struct WallpaperStatus {
    pub config: WallpaperConfig,
    pub playback: WallpaperPlaybackState,
    pub raised_desktop_detected: bool,
    pub desktop_icons_hidden: bool,
}

// =========================================================================
// Galeria & Repositórios de Wallpapers (Wallhaven SFW + GitHub Curado)
// =========================================================================

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct GalleryWallpaperItem {
    pub id: String,
    pub title: String,
    pub source: String,
    pub thumb_url: String,
    pub full_url: String,
    pub page_url: String,
    pub resolution: String,
    pub width: u32,
    pub height: u32,
    pub file_size: u64,
    pub category: String,
    pub media_kind: String, // "image" | "video"
}

struct GhAnimatedSource {
    key: &'static str,
    label: &'static str,
    repo: &'static str,
    branch: &'static str,
    folders: &'static [&'static str],
    category: &'static str,
}

const GH_ANIMATED_SOURCES: &[GhAnimatedSource] = &[
    GhAnimatedSource {
        key: "gh_anim_anime",
        label: "Animados • Anime & JJK (MP4/WebM)",
        repo: "adiambassador/wallpapers",
        branch: "main",
        folders: &["jjk/", "not_yet_categorized/"],
        category: "Anime (Vídeo)",
    },
    GhAnimatedSource {
        key: "gh_anim_games",
        label: "Animados • Games & RPG (MP4/WebM)",
        repo: "adiambassador/wallpapers",
        branch: "main",
        folders: &[
            "genshin/",
            "honkai/",
            "wuthering_waves/",
            "arknight/",
            "goddess_of_victory/",
        ],
        category: "Games (Vídeo)",
    },
    GhAnimatedSource {
        key: "gh_anim_cars_scenery",
        label: "Animados • Carros & Cenários (MP4)",
        repo: "usman-369/wallpapers",
        branch: "main",
        folders: &["animated/cars/", "animated/scenery/", "animated/characters/"],
        category: "Carros & Cenários",
    },
    GhAnimatedSource {
        key: "gh_anim_abstract",
        label: "Animados • Abstrato & 4K (MP4)",
        repo: "usman-369/wallpapers",
        branch: "main",
        folders: &["animated/abstract/", "animated/misc/"],
        category: "Abstrato (Vídeo)",
    },
];

pub fn percent_encode_url_path(path: &str) -> String {
    path.split('/')
        .map(|seg| {
            let mut out = String::with_capacity(seg.len());
            for b in seg.bytes() {
                match b {
                    b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                        out.push(b as char);
                    }
                    _ => out.push_str(&format!("%{:02X}", b)),
                }
            }
            out
        })
        .collect::<Vec<_>>()
        .join("/")
}

pub fn detect_resolution_from_filename(name: &str) -> String {
    let lower = name.to_ascii_lowercase();
    if lower.contains("3840x2160") || lower.contains("3840_2160") || lower.contains("4k") {
        "4K (3840x2160)".to_string()
    } else if lower.contains("2560x1440") || lower.contains("2560_1440") || lower.contains("2k") {
        "2K (2560x1440)".to_string()
    } else if lower.contains("21x9") || lower.contains("21-9") {
        "Ultrawide (21:9)".to_string()
    } else if lower.contains("1920x1080") || lower.contains("1920_1080") || lower.contains("1080p") {
        "1920x1080".to_string()
    } else {
        "HD Vídeo".to_string()
    }
}

#[derive(Debug, Clone, Deserialize)]
pub struct GallerySearchRequest {
    pub source: String,     // "wallhaven" | "gh_dharmx_anime" | ...
    pub query: String,      // busca livre
    pub category: String,   // "anime" | "all" | "general"
    pub resolution: String, // "any" | "1080p" | "1440p" | "4k" | "ultrawide"
    pub sorting: String,    // "toplist" | "favorites" | "views" | "date_added" | "random"
    pub page: u32,
}

#[derive(Debug, Clone, Serialize)]
pub struct GallerySearchResult {
    pub items: Vec<GalleryWallpaperItem>,
    pub page: u32,
    pub last_page: u32,
    pub total: u32,
    pub source_label: String,
}

#[derive(Debug, Clone, Deserialize)]
pub struct GalleryDownloadRequest {
    pub id: String,
    pub title: String,
    pub full_url: String,
    pub target_resolution: String, // "original" | "3840x2160" | "2560x1440" | "1920x1080" | "1366x768"
    pub action: String,            // "save_only" | "apply_windows" | "add_engine"
}

#[derive(Debug, Clone, Serialize)]
pub struct GalleryDownloadResult {
    pub saved_path: String,
    pub applied_windows: bool,
    pub added_to_library: bool,
    pub message: String,
}

struct GhWallpaperSource {
    key: &'static str,
    label: &'static str,
    api_url: &'static str,
    category: &'static str,
}

const GH_WALLPAPER_SOURCES: &[GhWallpaperSource] = &[
    GhWallpaperSource {
        key: "gh_dharmx_anime",
        label: "GitHub • Anime (dharmx/walls)",
        api_url: "https://api.github.com/repos/dharmx/walls/contents/anime",
        category: "Anime",
    },
    GhWallpaperSource {
        key: "gh_dharmx_manga",
        label: "GitHub • Mangá (dharmx/walls)",
        api_url: "https://api.github.com/repos/dharmx/walls/contents/manga",
        category: "Mangá",
    },
    GhWallpaperSource {
        key: "gh_dharmx_minimal",
        label: "GitHub • Minimalista (dharmx/walls)",
        api_url: "https://api.github.com/repos/dharmx/walls/contents/minimal",
        category: "Minimalista",
    },
    GhWallpaperSource {
        key: "gh_d3ext_aesthetic",
        label: "GitHub • Aesthetic (D3Ext)",
        api_url: "https://api.github.com/repos/D3Ext/aesthetic-wallpapers/contents/images",
        category: "Aesthetic",
    },
    GhWallpaperSource {
        key: "gh_catppuccin",
        label: "GitHub • Dark Mocha (Catppuccin)",
        api_url: "https://api.github.com/repos/orangci/walls-catppuccin-mocha/contents",
        category: "Dark Mocha",
    },
    GhWallpaperSource {
        key: "gh_ml4w",
        label: "GitHub • Moderno (ML4W)",
        api_url: "https://api.github.com/repos/mylinuxforwork/wallpaper/contents",
        category: "Moderno",
    },
];

pub fn is_allowed_gallery_download_url(url: &str) -> bool {
    let trimmed = url.trim();
    trimmed.starts_with("https://w.wallhaven.cc/")
        || trimmed.starts_with("https://raw.githubusercontent.com/")
}

pub fn parse_target_resolution(res: &str) -> Option<(u32, u32)> {
    match res.trim().to_ascii_lowercase().as_str() {
        "3840x2160" | "4k" => Some((3840, 2160)),
        "2560x1440" | "2k" | "1440p" => Some((2560, 1440)),
        "1920x1080" | "fhd" | "1080p" => Some((1920, 1080)),
        "1366x768" | "hd" => Some((1366, 768)),
        _ => None,
    }
}

pub fn sanitize_filename_stem(raw: &str) -> String {
    let mut out = String::with_capacity(raw.len().min(60));
    for ch in raw.chars() {
        if ch.is_ascii_alphanumeric() || ch == '_' || ch == '-' {
            out.push(ch);
        } else if ch.is_whitespace() || ch == '.' {
            if !out.ends_with('_') && !out.is_empty() {
                out.push('_');
            }
        }
        if out.len() >= 60 {
            break;
        }
    }
    let cleaned = out.trim_matches(|c| c == '_' || c == '-').to_string();
    if cleaned.is_empty() {
        "wallpaper".to_string()
    } else {
        cleaned
    }
}

pub fn percent_encode_query(q: &str) -> String {
    let mut out = String::with_capacity(q.len() * 2);
    for b in q.trim().bytes() {
        match b {
            b'A'..=b'Z' | b'a'..=b'z' | b'0'..=b'9' | b'-' | b'_' | b'.' | b'~' => {
                out.push(b as char);
            }
            b' ' => out.push('+'),
            _ => out.push_str(&format!("%{:02X}", b)),
        }
    }
    out
}

pub fn build_wallhaven_search_url(req: &GallerySearchRequest) -> String {
    let categories = match req.category.trim().to_ascii_lowercase().as_str() {
        "anime" => "010",
        "general" => "100",
        _ => "110",
    };
    let sorting = match req.sorting.trim().to_ascii_lowercase().as_str() {
        "favorites" => "favorites",
        "views" => "views",
        "date_added" => "date_added",
        "random" => "random",
        _ => "toplist",
    };
    let page = req.page.max(1);
    let mut url = format!(
        "https://wallhaven.cc/api/v1/search?purity=100&categories={}&sorting={}&page={}",
        categories, sorting, page
    );
    match req.resolution.trim().to_ascii_lowercase().as_str() {
        "1080p" => url.push_str("&atleast=1920x1080"),
        "1440p" => url.push_str("&atleast=2560x1440"),
        "4k" => url.push_str("&atleast=3840x2160"),
        "ultrawide" => url.push_str("&atleast=2560x1080&ratios=21x9"),
        _ => {}
    }
    if !req.query.trim().is_empty() {
        url.push_str("&q=");
        url.push_str(&percent_encode_query(&req.query));
    }
    url
}

pub fn classify_wallpaper_extension(path: &str) -> Option<&'static str> {
    let ext = Path::new(path)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())?;
    match ext.as_str() {
        "mp4" | "webm" => Some("video"),
        "gif" | "webp" | "png" | "jpg" | "jpeg" => Some("image"),
        _ => None,
    }
}

pub fn sanitize_wallpaper_config(mut cfg: WallpaperConfig) -> WallpaperConfig {
    if !matches!(cfg.source_kind.as_str(), "preset" | "video" | "image") {
        cfg.source_kind = "preset".to_string();
    }
    if !VALID_PRESETS.contains(&cfg.preset_id.as_str()) {
        cfg.preset_id = "sett-arena".to_string();
    }
    if !matches!(cfg.fit_mode.as_str(), "cover" | "contain") {
        cfg.fit_mode = "cover".to_string();
    }
    cfg.volume = cfg.volume.min(100);
    if !cfg.playback_rate.is_finite() {
        cfg.playback_rate = 1.0;
    } else {
        cfg.playback_rate = cfg.playback_rate.clamp(0.5, 1.5);
    }
    cfg.custom_path = cfg
        .custom_path
        .map(|p| p.trim().to_string())
        .filter(|p| !p.is_empty());
    if cfg.source_kind != "preset" && cfg.custom_path.is_none() {
        cfg.source_kind = "preset".to_string();
    }
    cfg.library
        .retain(|item| !item.path.trim().is_empty() && classify_wallpaper_extension(&item.path).is_some());
    cfg
}

fn config_path() -> Result<PathBuf, String> {
    Ok(data_dir()?.join("wallpaper.json"))
}

pub fn load_wallpaper_config() -> WallpaperConfig {
    let Ok(path) = config_path() else {
        return WallpaperConfig::default();
    };
    if !path.exists() {
        return WallpaperConfig::default();
    }
    let Ok(raw) = fs::read_to_string(&path) else {
        return WallpaperConfig::default();
    };
    let parsed: WallpaperConfig = serde_json::from_str(&raw).unwrap_or_default();
    sanitize_wallpaper_config(parsed)
}

pub fn persist_wallpaper_config(cfg: &WallpaperConfig) -> Result<(), String> {
    let path = config_path()?;
    let json = serde_json::to_string_pretty(cfg)
        .map_err(|e| format!("Falha ao serializar wallpaper.json: {}", e))?;
    fs::write(&path, json).map_err(|e| format!("Falha ao salvar wallpaper.json: {}", e))
}

pub fn is_wallpaper_running_in_tray() -> bool {
    let cfg = load_wallpaper_config();
    cfg.enabled && cfg.minimize_to_tray_on_close
}

fn current_playback() -> WallpaperPlaybackState {
    CURRENT_PLAYBACK
        .lock()
        .ok()
        .and_then(|g| g.clone())
        .unwrap_or_default()
}

fn set_current_playback(state: WallpaperPlaybackState) {
    if let Ok(mut guard) = CURRENT_PLAYBACK.lock() {
        *guard = Some(state);
    }
}

#[cfg(target_os = "windows")]
pub fn is_raised_desktop() -> bool {
    use windows::core::{w, PCWSTR};
    use windows::Win32::UI::WindowsAndMessaging::{
        FindWindowW, GetWindowLongPtrW, GWL_EXSTYLE, WS_EX_NOREDIRECTIONBITMAP,
    };

    unsafe {
        let Ok(progman) = FindWindowW(w!("Progman"), PCWSTR::null()) else {
            return false;
        };
        if progman.0.is_null() {
            return false;
        }
        let ex_style = GetWindowLongPtrW(progman, GWL_EXSTYLE) as u32;
        (ex_style & WS_EX_NOREDIRECTIONBITMAP.0) != 0
    }
}

#[cfg(not(target_os = "windows"))]
pub fn is_raised_desktop() -> bool {
    false
}

#[cfg(target_os = "windows")]
pub fn are_desktop_icons_hidden() -> bool {
    use winreg::enums::{HKEY_CURRENT_USER, KEY_READ};
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let Ok(key) = hkcu.open_subkey_with_flags(
        r"Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced",
        KEY_READ,
    ) else {
        return false;
    };
    key.get_value::<u32, _>("HideIcons")
        .map(|v| v == 1)
        .unwrap_or(false)
}

#[cfg(not(target_os = "windows"))]
pub fn are_desktop_icons_hidden() -> bool {
    false
}

#[cfg(target_os = "windows")]
fn find_legacy_worker_w() -> Option<(windows::Win32::Foundation::HWND, windows::Win32::Foundation::HWND)> {
    use windows::core::{w, BOOL, PCWSTR};
    use windows::Win32::Foundation::{HWND, LPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{EnumWindows, FindWindowExW};

    #[derive(Default)]
    struct SearchCtx {
        worker_w: isize,
        def_view: isize,
    }

    unsafe extern "system" fn enum_cb(top_hwnd: HWND, lparam: LPARAM) -> BOOL {
        unsafe {
            if let Ok(def_view) = FindWindowExW(Some(top_hwnd), None, w!("SHELLDLL_DefView"), PCWSTR::null()) {
                if !def_view.0.is_null() {
                    let ctx = &mut *(lparam.0 as *mut SearchCtx);
                    ctx.def_view = def_view.0 as isize;
                    if let Ok(sibling) = FindWindowExW(None, Some(top_hwnd), w!("WorkerW"), PCWSTR::null()) {
                        ctx.worker_w = sibling.0 as isize;
                    }
                    return BOOL(0);
                }
            }
            BOOL(1)
        }
    }

    let mut ctx = SearchCtx::default();
    unsafe {
        let _ = EnumWindows(Some(enum_cb), LPARAM(&mut ctx as *mut SearchCtx as isize));
    }
    if ctx.worker_w != 0 {
        Some((
            HWND(ctx.worker_w as *mut std::ffi::c_void),
            HWND(ctx.def_view as *mut std::ffi::c_void),
        ))
    } else {
        None
    }
}

#[cfg(target_os = "windows")]
pub fn attach_window_to_desktop(raw_hwnd: isize) -> Result<bool, String> {
    use std::ffi::c_void;
    use windows::core::{w, PCWSTR};
    use windows::Win32::Foundation::{COLORREF, HWND, LPARAM, RECT, WPARAM};
    use windows::Win32::UI::WindowsAndMessaging::{
        FindWindowExW, FindWindowW, GetClientRect, GetSystemMetrics, GetWindowLongPtrW,
        SendMessageTimeoutW, SetLayeredWindowAttributes, SetParent, SetWindowLongPtrW,
        SetWindowPos, ShowWindow, GWL_EXSTYLE, GWL_STYLE, HWND_BOTTOM, LWA_ALPHA, SMTO_NORMAL,
        SM_CXSCREEN, SM_CYSCREEN, SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE,
        SWP_SHOWWINDOW, SW_SHOWNA, WS_BORDER, WS_CAPTION, WS_CHILD, WS_CLIPCHILDREN,
        WS_CLIPSIBLINGS, WS_EX_APPWINDOW, WS_EX_LAYERED, WS_EX_NOACTIVATE,
        WS_EX_NOREDIRECTIONBITMAP, WS_EX_TOOLWINDOW, WS_EX_WINDOWEDGE, WS_MAXIMIZEBOX,
        WS_MINIMIZEBOX, WS_POPUP, WS_SYSMENU, WS_THICKFRAME, WS_VISIBLE,
    };

    unsafe {
        let hwnd = HWND(raw_hwnd as *mut c_void);
        let progman = FindWindowW(w!("Progman"), PCWSTR::null())
            .map_err(|e| format!("Não foi possível localizar Progman: {}", e))?;
        if progman.0.is_null() {
            return Err("Janela Progman da Área de Trabalho não encontrada.".to_string());
        }

        let ex_progman = GetWindowLongPtrW(progman, GWL_EXSTYLE) as u32;
        let raised = (ex_progman & WS_EX_NOREDIRECTIONBITMAP.0) != 0;

        let mut msg_res: usize = 0;
        let _ = SendMessageTimeoutW(
            progman,
            0x052C,
            WPARAM(0x0D),
            LPARAM(0x01),
            SMTO_NORMAL,
            1000,
            Some(&mut msg_res),
        );

        let mut rect = RECT::default();
        let (width, height) = if GetClientRect(progman, &mut rect).is_ok()
            && (rect.right - rect.left) > 0
            && (rect.bottom - rect.top) > 0
        {
            (rect.right - rect.left, rect.bottom - rect.top)
        } else {
            (GetSystemMetrics(SM_CXSCREEN), GetSystemMetrics(SM_CYSCREEN))
        };

        let strip_style = WS_POPUP.0
            | WS_CAPTION.0
            | WS_THICKFRAME.0
            | WS_BORDER.0
            | WS_SYSMENU.0
            | WS_MINIMIZEBOX.0
            | WS_MAXIMIZEBOX.0;
        let style = GetWindowLongPtrW(hwnd, GWL_STYLE) as u32;
        let cleaned_style =
            (style & !strip_style) | WS_CHILD.0 | WS_CLIPSIBLINGS.0 | WS_CLIPCHILDREN.0 | WS_VISIBLE.0;
        SetWindowLongPtrW(hwnd, GWL_STYLE, cleaned_style as isize);

        if raised {
            let def_view =
                FindWindowExW(Some(progman), None, w!("SHELLDLL_DefView"), PCWSTR::null()).ok();
            let worker_w = FindWindowExW(Some(progman), None, w!("WorkerW"), PCWSTR::null()).ok();

            let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32;
            let next_ex = (ex_style & !(WS_EX_APPWINDOW.0 | WS_EX_WINDOWEDGE.0))
                | WS_EX_LAYERED.0
                | WS_EX_NOACTIVATE.0
                | WS_EX_TOOLWINDOW.0;
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, next_ex as isize);
            let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), 255, LWA_ALPHA);

            SetParent(hwnd, Some(progman))
                .map_err(|e| format!("Falha ao anexar wallpaper ao Progman (Win11 24H2+): {}", e))?;

            // Re-aplica style/exstyle após SetParent + SWP_FRAMECHANGED e ancora abaixo de SHELLDLL_DefView
            SetWindowLongPtrW(hwnd, GWL_STYLE, cleaned_style as isize);
            SetWindowLongPtrW(hwnd, GWL_EXSTYLE, next_ex as isize);
            let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), 255, LWA_ALPHA);

            let insert_after = match def_view {
                Some(dv) if !dv.0.is_null() => Some(dv),
                _ => Some(HWND_BOTTOM),
            };
            let _ = SetWindowPos(
                hwnd,
                insert_after,
                0,
                0,
                width,
                height,
                SWP_FRAMECHANGED | SWP_NOACTIVATE | SWP_SHOWWINDOW,
            );

            if let Some(ww) = worker_w {
                if !ww.0.is_null() {
                    let _ = SetWindowPos(
                        ww,
                        Some(HWND_BOTTOM),
                        0,
                        0,
                        0,
                        0,
                        SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                    );
                }
            }
            let _ = ShowWindow(hwnd, SW_SHOWNA);
            return Ok(true);
        }

        // Windows 10 / Windows 11 < 24H2 fallback (classic WorkerW sibling)
        let target_parent = find_legacy_worker_w()
            .map(|(ww, _)| ww)
            .unwrap_or(progman);

        SetParent(hwnd, Some(target_parent))
            .map_err(|e| format!("Falha ao anexar wallpaper ao WorkerW: {}", e))?;
        SetWindowLongPtrW(hwnd, GWL_STYLE, cleaned_style as isize);
        let _ = SetWindowPos(
            hwnd,
            Some(HWND_BOTTOM),
            0,
            0,
            width,
            height,
            SWP_FRAMECHANGED | SWP_NOACTIVATE | SWP_SHOWWINDOW,
        );
        let _ = ShowWindow(hwnd, SW_SHOWNA);
        Ok(false)
    }
}

#[cfg(target_os = "windows")]
fn reinforce_desktop_zorder(raw_hwnd: isize) {
    use std::ffi::c_void;
    use windows::core::{w, PCWSTR};
    use windows::Win32::Foundation::{COLORREF, HWND, RECT};
    use windows::Win32::UI::WindowsAndMessaging::{
        FindWindowExW, FindWindowW, GetClientRect, GetWindowLongPtrW, SetLayeredWindowAttributes,
        SetWindowLongPtrW, SetWindowPos, GWL_EXSTYLE, GWL_STYLE, HWND_BOTTOM, LWA_ALPHA,
        SWP_FRAMECHANGED, SWP_NOACTIVATE, SWP_NOMOVE, SWP_NOSIZE, SWP_SHOWWINDOW, WS_BORDER,
        WS_CAPTION, WS_CHILD, WS_CLIPCHILDREN, WS_CLIPSIBLINGS, WS_EX_APPWINDOW, WS_EX_LAYERED,
        WS_EX_NOACTIVATE, WS_EX_NOREDIRECTIONBITMAP, WS_EX_TOOLWINDOW, WS_EX_WINDOWEDGE,
        WS_MAXIMIZEBOX, WS_MINIMIZEBOX, WS_POPUP, WS_SYSMENU, WS_THICKFRAME, WS_VISIBLE,
    };

    unsafe {
        let hwnd = HWND(raw_hwnd as *mut c_void);
        let Ok(progman) = FindWindowW(w!("Progman"), PCWSTR::null()) else {
            return;
        };
        if progman.0.is_null() {
            return;
        }
        let ex_progman = GetWindowLongPtrW(progman, GWL_EXSTYLE) as u32;
        if (ex_progman & WS_EX_NOREDIRECTIONBITMAP.0) == 0 {
            return;
        }

        let def_view = FindWindowExW(Some(progman), None, w!("SHELLDLL_DefView"), PCWSTR::null()).ok();
        let worker_w = FindWindowExW(Some(progman), None, w!("WorkerW"), PCWSTR::null()).ok();

        let strip_style = WS_POPUP.0
            | WS_CAPTION.0
            | WS_THICKFRAME.0
            | WS_BORDER.0
            | WS_SYSMENU.0
            | WS_MINIMIZEBOX.0
            | WS_MAXIMIZEBOX.0;
        let style = GetWindowLongPtrW(hwnd, GWL_STYLE) as u32;
        let cleaned_style =
            (style & !strip_style) | WS_CHILD.0 | WS_CLIPSIBLINGS.0 | WS_CLIPCHILDREN.0 | WS_VISIBLE.0;
        SetWindowLongPtrW(hwnd, GWL_STYLE, cleaned_style as isize);

        let ex_style = GetWindowLongPtrW(hwnd, GWL_EXSTYLE) as u32;
        let next_ex = (ex_style & !(WS_EX_APPWINDOW.0 | WS_EX_WINDOWEDGE.0))
            | WS_EX_LAYERED.0
            | WS_EX_NOACTIVATE.0
            | WS_EX_TOOLWINDOW.0;
        SetWindowLongPtrW(hwnd, GWL_EXSTYLE, next_ex as isize);
        let _ = SetLayeredWindowAttributes(hwnd, COLORREF(0), 255, LWA_ALPHA);

        let mut rect = RECT::default();
        if GetClientRect(progman, &mut rect).is_ok() {
            let insert_after = match def_view {
                Some(dv) if !dv.0.is_null() => Some(dv),
                _ => Some(HWND_BOTTOM),
            };
            let _ = SetWindowPos(
                hwnd,
                insert_after,
                0,
                0,
                rect.right - rect.left,
                rect.bottom - rect.top,
                SWP_FRAMECHANGED | SWP_NOACTIVATE | SWP_SHOWWINDOW,
            );
        }

        if let Some(ww) = worker_w {
            if !ww.0.is_null() {
                let _ = SetWindowPos(
                    ww,
                    Some(HWND_BOTTOM),
                    0,
                    0,
                    0,
                    0,
                    SWP_NOMOVE | SWP_NOSIZE | SWP_NOACTIVATE,
                );
            }
        }
    }
}

#[cfg(not(target_os = "windows"))]
pub fn attach_window_to_desktop(_raw_hwnd: isize) -> Result<bool, String> {
    Err("Disponível apenas no Windows.".to_string())
}

#[cfg(target_os = "windows")]
fn is_foreground_fullscreen() -> bool {
    use windows::Win32::Foundation::RECT;
    use windows::Win32::Graphics::Gdi::{
        GetMonitorInfoW, MonitorFromWindow, MONITORINFO, MONITOR_DEFAULTTONEAREST,
    };
    use windows::Win32::UI::WindowsAndMessaging::{
        GetClassNameW, GetForegroundWindow, GetWindowRect, GetWindowThreadProcessId, IsIconic,
        IsWindowVisible,
    };

    unsafe {
        let fg = GetForegroundWindow();
        if fg.0.is_null() || !IsWindowVisible(fg).as_bool() || IsIconic(fg).as_bool() {
            return false;
        }

        let mut pid: u32 = 0;
        GetWindowThreadProcessId(fg, Some(&mut pid));
        if pid == std::process::id() {
            return false;
        }

        let mut cls_buf = [0u16; 64];
        let len = GetClassNameW(fg, &mut cls_buf) as usize;
        if len > 0 {
            let cls = String::from_utf16_lossy(&cls_buf[..len]);
            if matches!(
                cls.as_str(),
                "Progman" | "WorkerW" | "Shell_TrayWnd" | "Shell_SecondaryTrayWnd" | "Windows.UI.Core.CoreWindow"
            ) {
                return false;
            }
        }

        let mut win_rect = RECT::default();
        if GetWindowRect(fg, &mut win_rect).is_err() {
            return false;
        }

        let monitor = MonitorFromWindow(fg, MONITOR_DEFAULTTONEAREST);
        if monitor.0.is_null() {
            return false;
        }
        let mut mi = MONITORINFO {
            cbSize: std::mem::size_of::<MONITORINFO>() as u32,
            ..Default::default()
        };
        if !GetMonitorInfoW(monitor, &mut mi).as_bool() {
            return false;
        }
        let mon = mi.rcMonitor;
        win_rect.left <= mon.left + 2
            && win_rect.top <= mon.top + 2
            && win_rect.right >= mon.right - 2
            && win_rect.bottom >= mon.bottom - 2
    }
}

#[cfg(not(target_os = "windows"))]
fn is_foreground_fullscreen() -> bool {
    false
}

fn compute_playback_state(cfg: &WallpaperConfig) -> WallpaperPlaybackState {
    let manual = MANUAL_PAUSED.load(Ordering::Relaxed);
    if manual {
        return WallpaperPlaybackState {
            paused: true,
            manual_paused: true,
            reason: Some("Pausado manualmente".to_string()),
        };
    }

    if cfg.enabled && cfg.pause_on_fullscreen && is_foreground_fullscreen() {
        return WallpaperPlaybackState {
            paused: true,
            manual_paused: false,
            reason: Some("Tela cheia / jogo detectado".to_string()),
        };
    }

    if cfg.enabled && cfg.pause_on_battery {
        let (is_laptop, _pct, on_ac) = crate::commands::system::get_power_status();
        if is_laptop && matches!(on_ac, Some(false)) {
            return WallpaperPlaybackState {
                paused: true,
                manual_paused: false,
                reason: Some("Notebook na bateria".to_string()),
            };
        }
    }

    WallpaperPlaybackState {
        paused: false,
        manual_paused: false,
        reason: None,
    }
}

fn ensure_monitor_running(app: tauri::AppHandle) {
    if MONITOR_RUNNING
        .compare_exchange(false, true, Ordering::SeqCst, Ordering::SeqCst)
        .is_err()
    {
        return;
    }

    std::thread::spawn(move || {
        let mut last_state = current_playback();
        loop {
            std::thread::sleep(Duration::from_secs(1));
            let cfg = load_wallpaper_config();
            if !cfg.enabled || app.get_webview_window("wallpaper").is_none() {
                break;
            }
            let next = compute_playback_state(&cfg);
            if next != last_state {
                last_state = next.clone();
                set_current_playback(next.clone());
                let _ = app.emit("settup://wallpaper-playback", &next);
            }
        }
        MONITOR_RUNNING.store(false, Ordering::SeqCst);
    });
}

pub fn sync_wallpaper_window(app: &tauri::AppHandle, cfg: &WallpaperConfig) -> Result<(), String> {
    if !cfg.enabled {
        MANUAL_PAUSED.store(false, Ordering::Relaxed);
        let reset = WallpaperPlaybackState::default();
        set_current_playback(reset.clone());
        if let Some(win) = app.get_webview_window("wallpaper") {
            let _ = win.close();
        }
        let _ = app.emit("settup://wallpaper-playback", &reset);
        return Ok(());
    }

    if let Some(win) = app.get_webview_window("wallpaper") {
        let _ = win.show();
        let _ = app.emit("settup://wallpaper-updated", cfg);
        let next = compute_playback_state(cfg);
        set_current_playback(next.clone());
        let _ = app.emit("settup://wallpaper-playback", &next);
        ensure_monitor_running(app.clone());
        return Ok(());
    }

    #[cfg(target_os = "windows")]
    let (init_w, init_h) = unsafe {
        use windows::Win32::UI::WindowsAndMessaging::{GetSystemMetrics, SM_CXSCREEN, SM_CYSCREEN};
        (
            GetSystemMetrics(SM_CXSCREEN).max(1280) as f64,
            GetSystemMetrics(SM_CYSCREEN).max(720) as f64,
        )
    };
    #[cfg(not(target_os = "windows"))]
    let (init_w, init_h) = (1280.0, 720.0);

    let win = WebviewWindowBuilder::new(
        app,
        "wallpaper",
        WebviewUrl::App("index.html?window=wallpaper".into()),
    )
    .title("SettUp Wallpaper")
    .decorations(false)
    .skip_taskbar(true)
    .resizable(false)
    .shadow(false)
    .focused(false)
    .visible(false)
    .inner_size(init_w, init_h)
    .build()
    .map_err(|e| format!("Não foi possível criar janela do papel de parede: {}", e))?;

    #[cfg(target_os = "windows")]
    {
        let raw_hwnd = win
            .hwnd()
            .map(|h| h.0 as isize)
            .map_err(|e| format!("Falha ao obter HWND do papel de parede: {}", e))?;
        let app_for_main = app.clone();
        let (tx, rx) = std::sync::mpsc::channel();
        app_for_main
            .run_on_main_thread(move || {
                let _ = tx.send(attach_window_to_desktop(raw_hwnd));
            })
            .map_err(|e| format!("Falha ao despachar para UI thread: {}", e))?;
        let _ = rx
            .recv_timeout(Duration::from_secs(3))
            .map_err(|_| "Tempo esgotado ao anexar papel de parede.".to_string())??;

        let handle_recheck = app.clone();
        std::thread::spawn(move || {
            for delay_ms in [250u64, 800u64] {
                std::thread::sleep(Duration::from_millis(delay_ms));
                if handle_recheck.get_webview_window("wallpaper").is_none() {
                    break;
                }
                let _ = handle_recheck.run_on_main_thread(move || {
                    reinforce_desktop_zorder(raw_hwnd);
                });
            }
        });
    }

    #[cfg(not(target_os = "windows"))]
    let _ = win.show();
    let _ = app.emit("settup://wallpaper-updated", cfg);
    let next = compute_playback_state(cfg);
    set_current_playback(next.clone());
    let _ = app.emit("settup://wallpaper-playback", &next);
    ensure_monitor_running(app.clone());

    Ok(())
}

pub fn build_wallpaper_status(cfg: WallpaperConfig) -> WallpaperStatus {
    WallpaperStatus {
        playback: current_playback(),
        raised_desktop_detected: is_raised_desktop(),
        desktop_icons_hidden: are_desktop_icons_hidden(),
        config: cfg,
    }
}

#[tauri::command]
pub fn get_wallpaper_status() -> Result<WallpaperStatus, String> {
    let cfg = load_wallpaper_config();
    Ok(build_wallpaper_status(cfg))
}

#[tauri::command]
pub async fn save_wallpaper_config(
    app: tauri::AppHandle,
    config: WallpaperConfig,
) -> Result<WallpaperStatus, String> {
    let clean = sanitize_wallpaper_config(config);
    persist_wallpaper_config(&clean)?;
    sync_wallpaper_window(&app, &clean)?;
    Ok(build_wallpaper_status(clean))
}

#[tauri::command]
pub async fn toggle_wallpaper_pause(app: tauri::AppHandle) -> Result<WallpaperPlaybackState, String> {
    let next_manual = !MANUAL_PAUSED.load(Ordering::Relaxed);
    MANUAL_PAUSED.store(next_manual, Ordering::Relaxed);
    let cfg = load_wallpaper_config();
    let state = compute_playback_state(&cfg);
    set_current_playback(state.clone());
    let _ = app.emit("settup://wallpaper-playback", &state);
    Ok(state)
}

#[tauri::command]
pub async fn stop_wallpaper(app: tauri::AppHandle) -> Result<WallpaperStatus, String> {
    let mut cfg = load_wallpaper_config();
    cfg.enabled = false;
    persist_wallpaper_config(&cfg)?;
    sync_wallpaper_window(&app, &cfg)?;
    let _ = append_history(
        "personalization",
        "Papel de parede animado desativado",
        "Janela de fundo encerrada (0 MB RAM)",
        false,
        None,
        None,
        None,
    );
    Ok(build_wallpaper_status(cfg))
}

#[tauri::command]
pub async fn pick_wallpaper_file() -> Result<Option<CustomWallpaperItem>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        #[cfg(target_os = "windows")]
        {
            let script = concat!(
                "Add-Type -AssemblyName System.Windows.Forms; ",
                "$f = New-Object System.Windows.Forms.Form; $f.TopMost = $true; $f.Opacity = 0; $f.ShowInTaskbar = $false; ",
                "$d = New-Object System.Windows.Forms.OpenFileDialog; ",
                "$d.Title = 'Escolher vídeo ou imagem para Papel de Parede — SettUp'; ",
                "$d.Filter = 'Vídeos e Imagens (*.mp4;*.webm;*.gif;*.webp;*.png;*.jpg;*.jpeg)|*.mp4;*.webm;*.gif;*.webp;*.png;*.jpg;*.jpeg'; ",
                "$res = $d.ShowDialog($f); $f.Dispose(); ",
                "if ($res -eq 'OK') { [Console]::OutputEncoding = [System.Text.Encoding]::UTF8; Write-Output $d.FileName }"
            );
            let mut cmd = Command::new("powershell");
            cmd.args(["-NoProfile", "-STA", "-Command", script]);
            cmd.creation_flags(CREATE_NO_WINDOW);
            let out = cmd
                .output()
                .map_err(|e| format!("Falha ao abrir seletor de arquivos: {}", e))?;
            let path = String::from_utf8_lossy(&out.stdout).trim().to_string();
            if path.is_empty() {
                return Ok(None);
            }
            let Some(kind) = classify_wallpaper_extension(&path) else {
                return Err("Formato não suportado. Use MP4, WebM, GIF, WebP, PNG ou JPG.".to_string());
            };
            let name = Path::new(&path)
                .file_stem()
                .and_then(|s| s.to_str())
                .unwrap_or("Wallpaper")
                .to_string();
            Ok(Some(CustomWallpaperItem {
                id: next_id(),
                name,
                path,
                kind: kind.to_string(),
            }))
        }
        #[cfg(not(target_os = "windows"))]
        {
            Err("Disponível apenas no Windows.".to_string())
        }
    })
    .await
    .map_err(|e| format!("Erro interno ao abrir seletor de arquivos: {}", e))?
}

#[cfg(target_os = "windows")]
fn run_curl_fetch(url: &str, timeout_secs: u32) -> Result<String, String> {
    let timeout_str = timeout_secs.to_string();
    let mut cmd = Command::new("curl.exe");
    cmd.args([
        "-fsSL",
        "--retry",
        "1",
        "--max-time",
        &timeout_str,
        "-H",
        "User-Agent: SettUp/2.1",
        url,
    ]);
    cmd.creation_flags(CREATE_NO_WINDOW);
    let out = cmd
        .output()
        .map_err(|e| format!("Falha ao executar curl.exe: {}", e))?;
    if !out.status.success() {
        let err = decode_windows_cmd_output(&out.stderr);
        return Err(if err.trim().is_empty() {
            "Falha ao conectar ao repositório de wallpapers. Verifique sua internet.".to_string()
        } else {
            format!("Falha ao buscar wallpapers: {}", err.trim())
        });
    }
    Ok(String::from_utf8_lossy(&out.stdout).to_string())
}

#[cfg(target_os = "windows")]
fn resolve_wallpapers_save_dir() -> Result<PathBuf, String> {
    use winreg::enums::{HKEY_CURRENT_USER, KEY_READ};
    use winreg::RegKey;

    let base = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey_with_flags(
            r"Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders",
            KEY_READ,
        )
        .ok()
        .and_then(|k| k.get_value::<String, _>("My Pictures").ok())
        .map(|raw| {
            let mut s = raw.trim().to_string();
            if let Ok(profile) = std::env::var("USERPROFILE") {
                s = s.replace("%USERPROFILE%", &profile);
                s = s.replace("%userprofile%", &profile);
            }
            PathBuf::from(s)
        })
        .or_else(|| {
            std::env::var("USERPROFILE")
                .ok()
                .map(|p| PathBuf::from(p).join("Pictures"))
        })
        .unwrap_or_else(std::env::temp_dir);

    let dir = base.join("SettUp Wallpapers");
    if !dir.exists() {
        fs::create_dir_all(&dir)
            .map_err(|e| format!("Não foi possível criar pasta '{}': {}", dir.display(), e))?;
    }
    Ok(dir)
}

#[cfg(not(target_os = "windows"))]
fn resolve_wallpapers_save_dir() -> Result<PathBuf, String> {
    Err("Disponível apenas no Windows.".to_string())
}

#[cfg(target_os = "windows")]
fn resize_image_cover_windows(
    src: &Path,
    dst: &Path,
    width: u32,
    height: u32,
) -> Result<(), String> {
    let ext = dst
        .extension()
        .and_then(|e| e.to_str())
        .unwrap_or("jpg")
        .to_ascii_lowercase();
    let script = concat!(
        "$ErrorActionPreference = 'Stop'; ",
        "Add-Type -AssemblyName System.Drawing; ",
        "$srcPath = $env:SETTUP_SRC; $dstPath = $env:SETTUP_DST; ",
        "$tw = [int]$env:SETTUP_W; $th = [int]$env:SETTUP_H; $ext = $env:SETTUP_EXT; ",
        "$img = [System.Drawing.Image]::FromFile($srcPath); ",
        "try { ",
        "  $srcRatio = $img.Width / [double]$img.Height; ",
        "  $dstRatio = $tw / [double]$th; ",
        "  if ($srcRatio -gt $dstRatio) { ",
        "    $cw = [int][Math]::Round($img.Height * $dstRatio); $ch = $img.Height; ",
        "    $cx = [int](($img.Width - $cw) / 2); $cy = 0; ",
        "  } else { ",
        "    $cw = $img.Width; $ch = [int][Math]::Round($img.Width / $dstRatio); ",
        "    $cx = 0; $cy = [int](($img.Height - $ch) / 2); ",
        "  } ",
        "  $bmp = New-Object System.Drawing.Bitmap($tw, $th); ",
        "  $g = [System.Drawing.Graphics]::FromImage($bmp); ",
        "  $g.InterpolationMode = [System.Drawing.Drawing2D.InterpolationMode]::HighQualityBicubic; ",
        "  $g.SmoothingMode = [System.Drawing.Drawing2D.SmoothingMode]::HighQuality; ",
        "  $g.PixelOffsetMode = [System.Drawing.Drawing2D.PixelOffsetMode]::HighQuality; ",
        "  $dstRect = New-Object System.Drawing.Rectangle(0, 0, $tw, $th); ",
        "  $srcRect = New-Object System.Drawing.Rectangle($cx, $cy, $cw, $ch); ",
        "  $g.DrawImage($img, $dstRect, $srcRect, [System.Drawing.GraphicsUnit]::Pixel); ",
        "  $g.Dispose(); ",
        "  if ($ext -eq 'png') { ",
        "    $bmp.Save($dstPath, [System.Drawing.Imaging.ImageFormat]::Png); ",
        "  } else { ",
        "    $codec = [System.Drawing.Imaging.ImageCodecInfo]::GetImageEncoders() | Where-Object { $_.MimeType -eq 'image/jpeg' } | Select-Object -First 1; ",
        "    $ep = New-Object System.Drawing.Imaging.EncoderParameters(1); ",
        "    $ep.Param[0] = New-Object System.Drawing.Imaging.EncoderParameter([System.Drawing.Imaging.Encoder]::Quality, [long]95); ",
        "    $bmp.Save($dstPath, $codec, $ep); ",
        "  } ",
        "  $bmp.Dispose(); ",
        "} finally { $img.Dispose() }"
    );

    let mut cmd = Command::new("powershell");
    cmd.args(["-NoProfile", "-Command", script]);
    cmd.env("SETTUP_SRC", src.to_string_lossy().to_string());
    cmd.env("SETTUP_DST", dst.to_string_lossy().to_string());
    cmd.env("SETTUP_W", width.to_string());
    cmd.env("SETTUP_H", height.to_string());
    cmd.env("SETTUP_EXT", ext);
    cmd.creation_flags(CREATE_NO_WINDOW);
    let out = cmd
        .output()
        .map_err(|e| format!("Falha ao redimensionar imagem: {}", e))?;
    if !out.status.success() {
        let err = decode_windows_cmd_output(&out.stderr);
        return Err(format!(
            "Falha ao redimensionar para {}x{}: {}",
            width,
            height,
            err.trim()
        ));
    }
    Ok(())
}

#[cfg(target_os = "windows")]
fn apply_windows_static_wallpaper(path: &str) -> Result<(), String> {
    use std::ffi::c_void;
    use std::os::windows::ffi::OsStrExt;
    use windows::Win32::UI::WindowsAndMessaging::{
        SystemParametersInfoW, SPIF_SENDCHANGE, SPIF_UPDATEINIFILE, SPI_SETDESKWALLPAPER,
    };

    let wide: Vec<u16> = std::ffi::OsStr::new(path)
        .encode_wide()
        .chain(std::iter::once(0))
        .collect();
    unsafe {
        SystemParametersInfoW(
            SPI_SETDESKWALLPAPER,
            0,
            Some(wide.as_ptr() as *mut c_void),
            SPIF_UPDATEINIFILE | SPIF_SENDCHANGE,
        )
        .map_err(|e| format!("Falha ao aplicar papel de parede no Windows: {}", e))
    }
}

fn fetch_wallhaven(req: &GallerySearchRequest) -> Result<GallerySearchResult, String> {
    #[cfg(target_os = "windows")]
    {
        let url = build_wallhaven_search_url(req);
        let raw = run_curl_fetch(&url, 20)?;
        let json: Value = serde_json::from_str(&raw)
            .map_err(|e| format!("Resposta inválida do Wallhaven: {}", e))?;

        let items = json
            .get("data")
            .and_then(|d| d.as_array())
            .map(|arr| {
                arr.iter()
                    .filter_map(|v| {
                        let id = v.get("id")?.as_str()?.to_string();
                        let full_url = v.get("path")?.as_str()?.to_string();
                        if !is_allowed_gallery_download_url(&full_url) {
                            return None;
                        }
                        let thumb_url = v
                            .get("thumbs")
                            .and_then(|t| t.get("large").or_else(|| t.get("original")))
                            .and_then(|s| s.as_str())
                            .unwrap_or(&full_url)
                            .to_string();
                        let page_url = v
                            .get("url")
                            .and_then(|s| s.as_str())
                            .unwrap_or("https://wallhaven.cc")
                            .to_string();
                        let width = v.get("dimension_x").and_then(|n| n.as_u64()).unwrap_or(0) as u32;
                        let height = v.get("dimension_y").and_then(|n| n.as_u64()).unwrap_or(0) as u32;
                        let resolution = v
                            .get("resolution")
                            .and_then(|s| s.as_str())
                            .map(str::to_string)
                            .unwrap_or_else(|| format!("{}x{}", width, height));
                        let file_size = v.get("file_size").and_then(|n| n.as_u64()).unwrap_or(0);
                        let category = v
                            .get("category")
                            .and_then(|s| s.as_str())
                            .map(|c| match c {
                                "anime" => "Anime",
                                "people" => "Pessoas",
                                _ => "Geral",
                            })
                            .unwrap_or("Geral")
                            .to_string();
                        Some(GalleryWallpaperItem {
                            title: format!("Wallhaven #{}", id),
                            id,
                            source: "wallhaven".to_string(),
                            thumb_url,
                            full_url,
                            page_url,
                            resolution,
                            width,
                            height,
                            file_size,
                            category,
                            media_kind: "image".to_string(),
                        })
                    })
                    .collect::<Vec<_>>()
            })
            .unwrap_or_default();

        let meta = json.get("meta");
        let page = meta
            .and_then(|m| m.get("current_page"))
            .and_then(|n| n.as_u64())
            .unwrap_or(req.page.max(1) as u64) as u32;
        let last_page = meta
            .and_then(|m| m.get("last_page"))
            .and_then(|n| n.as_u64())
            .unwrap_or(1) as u32;
        let total = meta
            .and_then(|m| m.get("total"))
            .and_then(|n| n.as_u64())
            .unwrap_or(items.len() as u64) as u32;

        Ok(GallerySearchResult {
            items,
            page,
            last_page: last_page.max(1),
            total,
            source_label: "Wallhaven (SFW • HD/4K)".to_string(),
        })
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = req;
        Err("Disponível apenas no Windows.".to_string())
    }
}

fn fetch_github_collection(
    spec: &GhWallpaperSource,
    req: &GallerySearchRequest,
) -> Result<GallerySearchResult, String> {
    #[cfg(target_os = "windows")]
    {
        let cached = GH_REPO_CACHE
            .lock()
            .ok()
            .and_then(|g| g.as_ref().and_then(|m| m.get(spec.key).cloned()));

        let all_items = if let Some(list) = cached {
            list
        } else {
            let raw = run_curl_fetch(spec.api_url, 25)?;
            let parsed: Vec<Value> = serde_json::from_str(&raw)
                .map_err(|e| format!("Resposta inválida do GitHub ({}): {}", spec.label, e))?;
            let list: Vec<GalleryWallpaperItem> = parsed
                .into_iter()
                .filter_map(|v| {
                    if v.get("type").and_then(|s| s.as_str()) != Some("file") {
                        return None;
                    }
                    let name = v.get("name")?.as_str()?.to_string();
                    if classify_wallpaper_extension(&name) != Some("image") {
                        return None;
                    }
                    let download_url = v.get("download_url")?.as_str()?.to_string();
                    if !is_allowed_gallery_download_url(&download_url) {
                        return None;
                    }
                    let html_url = v
                        .get("html_url")
                        .and_then(|s| s.as_str())
                        .unwrap_or("https://github.com")
                        .to_string();
                    let file_size = v.get("size").and_then(|n| n.as_u64()).unwrap_or(0);
                    let stem = Path::new(&name)
                        .file_stem()
                        .and_then(|s| s.to_str())
                        .unwrap_or(&name)
                        .replace(['_', '-'], " ");
                    let sha = v
                        .get("sha")
                        .and_then(|s| s.as_str())
                        .unwrap_or(&name)
                        .chars()
                        .take(10)
                        .collect::<String>();
                    Some(GalleryWallpaperItem {
                        id: format!("{}-{}", spec.key, sha),
                        title: stem,
                        source: spec.key.to_string(),
                        thumb_url: download_url.clone(),
                        full_url: download_url,
                        page_url: html_url,
                        resolution: spec.category.to_string(),
                        width: 0,
                        height: 0,
                        file_size,
                        category: spec.category.to_string(),
                        media_kind: "image".to_string(),
                    })
                })
                .collect();

            if let Ok(mut guard) = GH_REPO_CACHE.lock() {
                let map = guard.get_or_insert_with(HashMap::new);
                map.insert(spec.key.to_string(), list.clone());
            }
            list
        };

        let q = req.query.trim().to_ascii_lowercase();
        let filtered: Vec<GalleryWallpaperItem> = if q.is_empty() {
            all_items
        } else {
            all_items
                .into_iter()
                .filter(|item| item.title.to_ascii_lowercase().contains(&q))
                .collect()
        };

        let per_page = 24usize;
        let total = filtered.len();
        let last_page = (total.max(1).div_ceil(per_page)) as u32;
        let page = req.page.max(1).min(last_page);
        let start = ((page - 1) as usize) * per_page;
        let items = filtered
            .into_iter()
            .skip(start)
            .take(per_page)
            .collect::<Vec<_>>();

        Ok(GallerySearchResult {
            items,
            page,
            last_page,
            total: total as u32,
            source_label: spec.label.to_string(),
        })
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (spec, req);
        Err("Disponível apenas no Windows.".to_string())
    }
}

static GH_TREE_CACHE: Mutex<Option<HashMap<String, Vec<Value>>>> = Mutex::new(None);

#[cfg(target_os = "windows")]
fn fetch_github_tree_cached(repo: &str, branch: &str) -> Result<Vec<Value>, String> {
    let cache_key = format!("{}@{}", repo, branch);
    if let Some(cached) = GH_TREE_CACHE
        .lock()
        .ok()
        .and_then(|g| g.as_ref().and_then(|m| m.get(&cache_key).cloned()))
    {
        return Ok(cached);
    }

    let api_url = format!(
        "https://api.github.com/repos/{}/git/trees/{}?recursive=1",
        repo, branch
    );
    let raw = run_curl_fetch(&api_url, 25)?;
    let parsed: Value = serde_json::from_str(&raw)
        .map_err(|e| format!("Resposta inválida da árvore GitHub ({}): {}", repo, e))?;
    let tree = parsed
        .get("tree")
        .and_then(|t| t.as_array())
        .cloned()
        .unwrap_or_default();

    if let Ok(mut guard) = GH_TREE_CACHE.lock() {
        let map = guard.get_or_insert_with(HashMap::new);
        map.insert(cache_key, tree.clone());
    }
    Ok(tree)
}

fn fetch_github_animated_collection(
    spec: &GhAnimatedSource,
    req: &GallerySearchRequest,
) -> Result<GallerySearchResult, String> {
    #[cfg(target_os = "windows")]
    {
        let cached = GH_REPO_CACHE
            .lock()
            .ok()
            .and_then(|g| g.as_ref().and_then(|m| m.get(spec.key).cloned()));

        let all_items = if let Some(list) = cached {
            list
        } else {
            let tree = fetch_github_tree_cached(spec.repo, spec.branch)?;

            // Indexa previews GIF de `.previews_gif/<dir>/<stem>.gif` para matching O(1)
            let mut preview_map: HashMap<String, String> = HashMap::new();
            for entry in &tree {
                let Some(path) = entry.get("path").and_then(|s| s.as_str()) else {
                    continue;
                };
                if path.starts_with(".previews_gif/") && path.to_ascii_lowercase().ends_with(".gif") {
                    let rel = path.trim_start_matches(".previews_gif/");
                    if let Some((dir_part, fname)) = rel.rsplit_once('/') {
                        let stem = Path::new(fname)
                            .file_stem()
                            .and_then(|s| s.to_str())
                            .unwrap_or(fname)
                            .to_ascii_lowercase();
                        let encoded = percent_encode_url_path(path);
                        let url = format!(
                            "https://raw.githubusercontent.com/{}/{}/{}",
                            spec.repo, spec.branch, encoded
                        );
                        preview_map.insert(format!("{}/{}", dir_part.to_ascii_lowercase(), stem), url);
                    }
                }
            }

            let list: Vec<GalleryWallpaperItem> = tree
                .into_iter()
                .filter_map(|v| {
                    if v.get("type").and_then(|s| s.as_str()) != Some("blob") {
                        return None;
                    }
                    let path = v.get("path")?.as_str()?.to_string();
                    if path.starts_with('.') {
                        return None;
                    }
                    if !spec.folders.iter().any(|prefix| path.starts_with(prefix)) {
                        return None;
                    }
                    if classify_wallpaper_extension(&path) != Some("video") {
                        return None;
                    }
                    let size = v.get("size").and_then(|n| n.as_u64()).unwrap_or(0);
                    // Ignora eventuais ponteiros Git LFS pequenos
                    if size <= 50_000 {
                        return None;
                    }

                    let encoded_path = percent_encode_url_path(&path);
                    let full_url = format!(
                        "https://raw.githubusercontent.com/{}/{}/{}",
                        spec.repo, spec.branch, encoded_path
                    );
                    if !is_allowed_gallery_download_url(&full_url) {
                        return None;
                    }

                    let (dir_part, fname) = path.rsplit_once('/').unwrap_or(("", &path));
                    let stem = Path::new(fname)
                        .file_stem()
                        .and_then(|s| s.to_str())
                        .unwrap_or(fname);
                    let preview_key = format!("{}/{}", dir_part.to_ascii_lowercase(), stem.to_ascii_lowercase());
                    let thumb_url = preview_map
                        .get(&preview_key)
                        .cloned()
                        .unwrap_or_else(|| full_url.clone());

                    let page_url = format!(
                        "https://github.com/{}/blob/{}/{}",
                        spec.repo, spec.branch, encoded_path
                    );
                    let sha = v
                        .get("sha")
                        .and_then(|s| s.as_str())
                        .unwrap_or(fname)
                        .chars()
                        .take(10)
                        .collect::<String>();
                    let title = stem.replace(['_', '-'], " ");
                    let resolution = detect_resolution_from_filename(fname);

                    Some(GalleryWallpaperItem {
                        id: format!("{}-{}", spec.key, sha),
                        title,
                        source: spec.key.to_string(),
                        thumb_url,
                        full_url,
                        page_url,
                        resolution,
                        width: 0,
                        height: 0,
                        file_size: size,
                        category: spec.category.to_string(),
                        media_kind: "video".to_string(),
                    })
                })
                .collect();

            if let Ok(mut guard) = GH_REPO_CACHE.lock() {
                let map = guard.get_or_insert_with(HashMap::new);
                map.insert(spec.key.to_string(), list.clone());
            }
            list
        };

        let q = req.query.trim().to_ascii_lowercase();
        let filtered: Vec<GalleryWallpaperItem> = if q.is_empty() {
            all_items
        } else {
            all_items
                .into_iter()
                .filter(|item| item.title.to_ascii_lowercase().contains(&q))
                .collect()
        };

        let per_page = 24usize;
        let total = filtered.len();
        let last_page = (total.max(1).div_ceil(per_page)) as u32;
        let page = req.page.max(1).min(last_page);
        let start = ((page - 1) as usize) * per_page;
        let items = filtered
            .into_iter()
            .skip(start)
            .take(per_page)
            .collect::<Vec<_>>();

        Ok(GallerySearchResult {
            items,
            page,
            last_page,
            total: total as u32,
            source_label: spec.label.to_string(),
        })
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (spec, req);
        Err("Disponível apenas no Windows.".to_string())
    }
}

#[tauri::command]
pub async fn search_wallpaper_gallery(
    request: GallerySearchRequest,
) -> Result<GallerySearchResult, String> {
    tauri::async_runtime::spawn_blocking(move || {
        if request.source == "wallhaven" || request.source.trim().is_empty() {
            return fetch_wallhaven(&request);
        }
        if let Some(spec) = GH_ANIMATED_SOURCES
            .iter()
            .find(|s| s.key == request.source.trim())
        {
            return fetch_github_animated_collection(spec, &request);
        }
        if let Some(spec) = GH_WALLPAPER_SOURCES
            .iter()
            .find(|s| s.key == request.source.trim())
        {
            return fetch_github_collection(spec, &request);
        }
        Err(format!("Fonte de wallpapers desconhecida: {}", request.source))
    })
    .await
    .map_err(|e| format!("Erro interno ao pesquisar wallpapers: {}", e))?
}

#[tauri::command]
pub async fn download_gallery_wallpaper(
    app: tauri::AppHandle,
    request: GalleryDownloadRequest,
) -> Result<GalleryDownloadResult, String> {
    if !is_allowed_gallery_download_url(&request.full_url) {
        return Err("URL de download não permitida.".to_string());
    }

    let action = request.action.trim().to_string();
    let target_res = parse_target_resolution(&request.target_resolution);
    let stem = sanitize_filename_stem(&format!("{}_{}", request.id, request.title));

    let url_path = request.full_url.split('?').next().unwrap_or(&request.full_url);
    let raw_ext = Path::new(url_path)
        .extension()
        .and_then(|e| e.to_str())
        .map(|s| s.to_ascii_lowercase())
        .filter(|e| matches!(e.as_str(), "jpg" | "jpeg" | "png" | "webp" | "gif" | "mp4" | "webm"))
        .unwrap_or_else(|| "jpg".to_string());
    let is_video = matches!(raw_ext.as_str(), "mp4" | "webm");

    if is_video && action == "apply_windows" {
        return Err(
            "O papel de parede nativo do Windows não suporta MP4/WebM diretamente. Use o botão 'Baixar & Ativar no Motor Animado'!".to_string(),
        );
    }

    let effective_target_res = if is_video { None } else { target_res };
    let dl_timeout = if is_video { "180" } else { "60" };

    let dl_url = request.full_url.clone();
    let display_title = request.title.clone();
    let saved_info = tauri::async_runtime::spawn_blocking(move || -> Result<(PathBuf, Option<String>), String> {
        #[cfg(target_os = "windows")]
        {
            let save_dir = resolve_wallpapers_save_dir()?;
            let temp_path = save_dir.join(format!("{}_tmp.{}", stem, raw_ext));
            let temp_str = temp_path.to_string_lossy().to_string();

            let mut curl = Command::new("curl.exe");
            curl.args([
                "-fsSL",
                "--retry",
                "2",
                "--max-time",
                dl_timeout,
                "-H",
                "User-Agent: SettUp/2.2",
                "-o",
                &temp_str,
                &dl_url,
            ]);
            curl.creation_flags(CREATE_NO_WINDOW);
            let out = curl
                .output()
                .map_err(|e| format!("Falha ao baixar wallpaper: {}", e))?;
            if !out.status.success() {
                let err = decode_windows_cmd_output(&out.stderr);
                let _ = fs::remove_file(&temp_path);
                return Err(format!(
                    "Erro no download: {}",
                    if err.trim().is_empty() { "verifique sua conexão." } else { err.trim() }
                ));
            }

            if let Some((w, h)) = effective_target_res {
                if raw_ext == "webp" || raw_ext == "gif" {
                    let final_path = save_dir.join(format!("{}_original.{}", stem, raw_ext));
                    let _ = fs::rename(&temp_path, &final_path);
                    return Ok((
                        final_path,
                        Some("Arquivo .webp/.gif salvo na resolução original (sem perda de qualidade).".to_string()),
                    ));
                }
                let out_ext = if raw_ext == "png" { "png" } else { "jpg" };
                let final_path = save_dir.join(format!("{}_{}x{}.{}", stem, w, h, out_ext));
                match resize_image_cover_windows(&temp_path, &final_path, w, h) {
                    Ok(()) => {
                        let _ = fs::remove_file(&temp_path);
                        return Ok((final_path, None));
                    }
                    Err(e) => {
                        let fallback = save_dir.join(format!("{}_original.{}", stem, raw_ext));
                        let _ = fs::rename(&temp_path, &fallback);
                        return Ok((
                            fallback,
                            Some(format!("Salvo na resolução original (resize indisponível: {}).", e)),
                        ));
                    }
                }
            }

            let final_path = save_dir.join(format!("{}.{}", stem, raw_ext));
            if final_path.exists() {
                let _ = fs::remove_file(&final_path);
            }
            fs::rename(&temp_path, &final_path)
                .map_err(|e| format!("Falha ao salvar arquivo final: {}", e))?;
            Ok((final_path, None))
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = (stem, raw_ext, dl_url, effective_target_res, dl_timeout);
            Err("Disponível apenas no Windows.".to_string())
        }
    })
    .await
    .map_err(|e| format!("Erro interno no download: {}", e))??;

    let (saved_path, extra_note) = saved_info;
    let saved_str = saved_path.to_string_lossy().to_string();
    let mut applied_windows = false;
    let mut added_to_library = false;

    if action == "apply_windows" {
        let mut cfg = load_wallpaper_config();
        if cfg.enabled {
            cfg.enabled = false;
            persist_wallpaper_config(&cfg)?;
            sync_wallpaper_window(&app, &cfg)?;
        }
        #[cfg(target_os = "windows")]
        apply_windows_static_wallpaper(&saved_str)?;
        applied_windows = true;
        let _ = append_history(
            "personalization",
            &format!("Wallpaper aplicado: {}", display_title),
            &format!("Definido como papel de parede nativo do Windows ({})", request.target_resolution),
            false,
            None,
            None,
            None,
        );
    } else if action == "add_engine" {
        let mut cfg = load_wallpaper_config();
        let exists = cfg
            .library
            .iter()
            .any(|i| i.path.eq_ignore_ascii_case(&saved_str));
        if !exists {
            cfg.library.insert(
                0,
                CustomWallpaperItem {
                    id: next_id(),
                    name: display_title.clone(),
                    path: saved_str.clone(),
                    kind: if is_video { "video" } else { "image" }.to_string(),
                },
            );
        }
        cfg.enabled = true;
        cfg.source_kind = if is_video { "video" } else { "image" }.to_string();
        cfg.custom_path = Some(saved_str.clone());
        let clean = sanitize_wallpaper_config(cfg);
        persist_wallpaper_config(&clean)?;
        sync_wallpaper_window(&app, &clean)?;
        added_to_library = true;
        let _ = append_history(
            "personalization",
            &format!("Wallpaper adicionado ao Motor: {}", display_title),
            "Salvo na biblioteca e ativado atrás dos ícones",
            false,
            None,
            None,
            None,
        );
    } else {
        let _ = append_history(
            "personalization",
            &format!("Wallpaper baixado: {}", display_title),
            &format!("Salvo em {}", saved_str),
            false,
            None,
            None,
            None,
        );
    }

    let base_msg = if applied_windows {
        "Wallpaper baixado e aplicado no Windows (0 MB RAM)!"
    } else if added_to_library {
        "Wallpaper baixado, adicionado à biblioteca e ativado!"
    } else {
        "Wallpaper salvo em Imagens\\SettUp Wallpapers!"
    };
    let message = match extra_note {
        Some(note) => format!("{} {}", base_msg, note),
        None => base_msg.to_string(),
    };

    Ok(GalleryDownloadResult {
        saved_path: saved_str,
        applied_windows,
        added_to_library,
        message,
    })
}

#[tauri::command]
pub async fn open_wallpapers_folder() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| {
        #[cfg(target_os = "windows")]
        {
            let dir = resolve_wallpapers_save_dir()?;
            Command::new("explorer.exe")
                .arg(&dir)
                .spawn()
                .map_err(|e| format!("Falha ao abrir pasta de wallpapers: {}", e))?;
            Ok(dir.to_string_lossy().to_string())
        }
        #[cfg(not(target_os = "windows"))]
        {
            Err("Disponível apenas no Windows.".to_string())
        }
    })
    .await
    .map_err(|e| format!("Erro interno ao abrir pasta: {}", e))?
}

#[cfg(test)]
mod tests {
    use super::{
        build_wallhaven_search_url, classify_wallpaper_extension,
        detect_resolution_from_filename, is_allowed_gallery_download_url,
        parse_target_resolution, percent_encode_url_path, sanitize_filename_stem,
        sanitize_wallpaper_config, CustomWallpaperItem, GallerySearchRequest, WallpaperConfig,
    };

    #[test]
    fn classifies_supported_media_extensions() {
        assert_eq!(classify_wallpaper_extension("C:/vid/sett.MP4"), Some("video"));
        assert_eq!(classify_wallpaper_extension("loop.webm"), Some("video"));
        assert_eq!(classify_wallpaper_extension("art.gif"), Some("image"));
        assert_eq!(classify_wallpaper_extension("art.webp"), Some("image"));
        assert_eq!(classify_wallpaper_extension("wall.png"), Some("image"));
        assert_eq!(classify_wallpaper_extension("photo.JPG"), Some("image"));
        assert_eq!(classify_wallpaper_extension("notes.txt"), None);
        assert_eq!(classify_wallpaper_extension("evil.exe"), None);
    }

    #[test]
    fn sanitizes_wallpaper_config_bounds() {
        let dirty = WallpaperConfig {
            source_kind: "unknown".to_string(),
            preset_id: "invalid-preset".to_string(),
            fit_mode: "stretch".to_string(),
            volume: 250,
            playback_rate: 9.0,
            library: vec![
                CustomWallpaperItem {
                    id: "1".to_string(),
                    name: "Ok".to_string(),
                    path: "C:/ok.mp4".to_string(),
                    kind: "video".to_string(),
                },
                CustomWallpaperItem {
                    id: "2".to_string(),
                    name: "Bad".to_string(),
                    path: "C:/bad.exe".to_string(),
                    kind: "video".to_string(),
                },
            ],
            ..WallpaperConfig::default()
        };
        let clean = sanitize_wallpaper_config(dirty);
        assert_eq!(clean.source_kind, "preset");
        assert_eq!(clean.preset_id, "sett-arena");
        assert_eq!(clean.fit_mode, "cover");
        assert_eq!(clean.volume, 100);
        assert_eq!(clean.playback_rate, 1.5);
        assert_eq!(clean.library.len(), 1);
    }

    #[test]
    fn validates_gallery_download_urls_strictly() {
        assert!(is_allowed_gallery_download_url("https://w.wallhaven.cc/full/zp/wallhaven-zp26zo.jpg"));
        assert!(is_allowed_gallery_download_url("https://raw.githubusercontent.com/dharmx/walls/main/anime/a.png"));
        assert!(!is_allowed_gallery_download_url("http://w.wallhaven.cc/insecure.jpg"));
        assert!(!is_allowed_gallery_download_url("https://evil.example/payload.exe"));
    }

    #[test]
    fn builds_safe_wallhaven_search_urls() {
        let req = GallerySearchRequest {
            source: "wallhaven".to_string(),
            query: "solo leveling".to_string(),
            category: "anime".to_string(),
            resolution: "4k".to_string(),
            sorting: "favorites".to_string(),
            page: 2,
        };
        let url = build_wallhaven_search_url(&req);
        assert!(url.contains("purity=100"));
        assert!(url.contains("categories=010"));
        assert!(url.contains("sorting=favorites"));
        assert!(url.contains("atleast=3840x2160"));
        assert!(url.contains("q=solo+leveling"));
        assert!(url.contains("page=2"));
    }

    #[test]
    fn parses_target_resolutions_and_sanitizes_filenames() {
        assert_eq!(parse_target_resolution("3840x2160"), Some((3840, 2160)));
        assert_eq!(parse_target_resolution("1920x1080"), Some((1920, 1080)));
        assert_eq!(parse_target_resolution("original"), None);
        assert_eq!(sanitize_filename_stem("my anime/wall: 4k!"), "my_animewall_4k");
        assert_eq!(sanitize_filename_stem("..."), "wallpaper");
    }

    #[test]
    fn encodes_url_paths_preserving_slashes() {
        let encoded = percent_encode_url_path("wuthering_waves/Video by [test] 4K.mp4");
        assert_eq!(
            encoded,
            "wuthering_waves/Video%20by%20%5Btest%5D%204K.mp4"
        );
        let unicode = percent_encode_url_path("honkai/三月.mp4");
        assert!(unicode.starts_with("honkai/"));
        assert!(unicode.ends_with(".mp4"));
        assert!(!unicode.contains('三'));
    }

    #[test]
    fn detects_resolution_labels_from_video_filenames() {
        assert_eq!(
            detect_resolution_from_filename("3163534-uhd_3840_2160_30fps.mp4"),
            "4K (3840x2160)"
        );
        assert_eq!(
            detect_resolution_from_filename("gojo-blue-eyes-jjk.1920x1080.mp4"),
            "1920x1080"
        );
        assert_eq!(
            detect_resolution_from_filename("miku 21x9.mp4"),
            "Ultrawide (21:9)"
        );
        assert_eq!(detect_resolution_from_filename("loop.mp4"), "HD Vídeo");
    }
}
