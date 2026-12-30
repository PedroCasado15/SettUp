use crate::commands::health::decode_windows_cmd_output;
use crate::storage::{
    append_history, data_dir, load_backup, save_backup_if_missing, SavedRegValue,
};
use serde::{Deserialize, Serialize};
use std::collections::HashSet;
use std::fs;
use std::io::Read;
use std::path::{Path, PathBuf};
use std::process::Command;

#[cfg(target_os = "windows")]
use std::os::windows::process::CommandExt;

#[cfg(target_os = "windows")]
const CREATE_NO_WINDOW: u32 = 0x0800_0000;

const CLASSIC_MENU_CLSID_BASE: &str =
    r"Software\Classes\CLSID\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}";
const CLASSIC_MENU_INPROC: &str =
    r"Software\Classes\CLSID\{86ca1aa0-34aa-4e8b-a509-50c905bae2a2}\InprocServer32";
const EXPLORER_ADVANCED: &str =
    r"Software\Microsoft\Windows\CurrentVersion\Explorer\Advanced";
const EXPLORER_STUCK_RECTS3: &str =
    r"Software\Microsoft\Windows\CurrentVersion\Explorer\StuckRects3";
const SEARCH_PATH: &str = r"Software\Microsoft\Windows\CurrentVersion\Search";
const PERSONALIZE_PATH: &str =
    r"Software\Microsoft\Windows\CurrentVersion\Themes\Personalize";
const DWM_PATH: &str = r"Software\Microsoft\Windows\DWM";
const EXPLORER_ACCENT_PATH: &str =
    r"Software\Microsoft\Windows\CurrentVersion\Explorer\Accent";

const TASKBAR_AUTOHIDE_ID: &str = "taskbar_autohide";

#[derive(Debug, Clone, Serialize)]
pub struct HubToolItem {
    pub id: String,
    pub name: String,
    pub category: String,
    pub description: String,
    pub impact: String,
    pub github_url: String,
    pub installed: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct HubActionResult {
    pub id: String,
    pub success: bool,
    pub installed: bool,
    pub message: String,
}

struct HubToolSpec {
    id: &'static str,
    name: &'static str,
    category: &'static str,
    description: &'static str,
    impact: &'static str,
    github_url: &'static str,
}

const HUB_WHITELIST: &[HubToolSpec] = &[
    HubToolSpec {
        id: "Rainmeter.Rainmeter",
        name: "Rainmeter",
        category: "Widgets & Skins",
        description: "Motor clássico e ultraleve para skins de área de trabalho (Mond, JaxCore, visualizadores de música e barras).",
        impact: "Leve (~10–25 MB)",
        github_url: "https://github.com/rainmeter/rainmeter",
    },
    HubToolSpec {
        id: "RamenSoftware.Windhawk",
        name: "Windhawk",
        category: "Mods & Visual",
        description: "Marketplace open-source de mods reversíveis para Barra de Tarefas, Menu Iniciar e Explorador do Windows.",
        impact: "Moderado (~25 MB)",
        github_url: "https://github.com/ramensoftware/windhawk",
    },
    HubToolSpec {
        id: "CharlesMilette.TranslucentTB",
        name: "TranslucentTB",
        category: "Barra de Tarefas",
        description: "Deixa a Barra de Tarefas do Windows 10/11 transparente, em acrílico ou efeito vidro com consumo mínimo.",
        impact: "Leve (~10 MB)",
        github_url: "https://github.com/TranslucentTB/TranslucentTB",
    },
    HubToolSpec {
        id: "Nilesoft.Shell",
        name: "Nilesoft Shell",
        category: "Menu de Contexto",
        description: "Substitui o menu do botão direito por um menu moderno, rápido, translúcido e totalmente personalizável.",
        impact: "Leve (sob demanda)",
        github_url: "https://github.com/moudey/Shell",
    },
    HubToolSpec {
        id: "Seelen.SeelenUI",
        name: "Seelen UI",
        category: "Desktop Completo",
        description: "Transforma a área de trabalho em um ambiente minimalista com dock flutuante, tiling e barra superior.",
        impact: "Alto (~80–150 MB)",
        github_url: "https://github.com/eythaann/Seelen-UI",
    },
    HubToolSpec {
        id: "AmN.yasb",
        name: "YASB",
        category: "Barra de Status",
        description: "Yet Another Status Bar: barra superior altamente configurável estilo Linux/macOS para Windows 11.",
        impact: "Leve (~20 MB)",
        github_url: "https://github.com/amnweb/yasb",
    },
];

// =========================================================================
// Catálogo de Skins Rainmeter (.rmskin verificadas) + Tradução Mond PT-BR
// =========================================================================

#[derive(Debug, Clone, Serialize)]
pub struct RainmeterSkinItem {
    pub id: String,
    pub name: String,
    pub category: String,
    pub author: String,
    pub description: String,
    pub badge: String,
    pub source_url: String,
    pub installed: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct RainmeterCatalogState {
    pub rainmeter_installed: bool,
    pub skins_dir: Option<String>,
    pub mond_installed: bool,
    pub mond_translated_ptbr: bool,
    pub skins: Vec<RainmeterSkinItem>,
}

struct RainmeterSkinSpec {
    id: &'static str,
    name: &'static str,
    category: &'static str,
    author: &'static str,
    description: &'static str,
    badge: &'static str,
    download_url: &'static str,
    source_url: &'static str,
    detect_folders: &'static [&'static str],
}

const RAINMETER_SKINS: &[RainmeterSkinSpec] = &[
    RainmeterSkinSpec {
        id: "mond",
        name: "Mond (dos seus vídeos)",
        category: "Relógio & Minimalista",
        author: "HipHopium / Connect-R",
        description: "Skin minimalista famosa com a fonte Anurati para o dia da semana, data, relógio, player de música e lixeira. Suporta tradução PT-BR em 1 clique.",
        badge: "Mais Popular",
        download_url: "https://visualskins.com/media/p/565/mond.rmskin",
        source_url: "https://visualskins.com/skin/mond",
        detect_folders: &["Mond"],
    },
    RainmeterSkinSpec {
        id: "mondtholomew",
        name: "Mondtholomew (Fork Atualizado)",
        category: "Relógio & Minimalista",
        author: "reisir",
        description: "Versão moderna mantida no GitHub do Mond com player WebNowPlaying atualizado e correções para Windows 11.",
        badge: "Atualizado",
        download_url: "https://github.com/reisir/mondtholomew/releases/download/v1.3.2/Mondtholomew.v1.3.2.rmskin",
        source_url: "https://github.com/reisir/mondtholomew",
        detect_folders: &["Mondtholomew"],
    },
    RainmeterSkinSpec {
        id: "jaxcore",
        name: "JaxCore",
        category: "Barras & Suites",
        author: "Jax-Core",
        description: "Central modular de widgets modernos: substitui painéis de volume/brilho (YourFlyouts), players flutuantes (ModularPlayers) e dock.",
        badge: "Suite Completa",
        download_url: "https://github.com/Jax-Core/JaxCore/releases/download/v50410/JaxCore_v50410.rmskin",
        source_url: "https://github.com/Jax-Core/JaxCore",
        detect_folders: &["JaxCore", "#JaxCore"],
    },
    RainmeterSkinSpec {
        id: "droptop",
        name: "Droptop Four (Basic)",
        category: "Barras & Suites",
        author: "Droptop-Four",
        description: "Adiciona uma barra superior personalizável estilo macOS com atalhos rápidos, apps, mídia e temas.",
        badge: "Estilo macOS",
        download_url: "https://github.com/Droptop-Four/Droptop-Four/releases/download/v4.420.59/Droptop_Basic_Version.rmskin",
        source_url: "https://github.com/Droptop-Four/Droptop-Four",
        detect_folders: &["Droptop", "Droptop Community Apps"],
    },
    RainmeterSkinSpec {
        id: "polybar",
        name: "Polybar",
        category: "Barras & Suites",
        author: "khanhas",
        description: "Barra de status minimalista inspirada em ambientes Linux com módulos de CPU, rede, relógio e controle de mídia.",
        badge: "Estilo Linux",
        download_url: "https://github.com/khanhas/Polybar/releases/download/1.0/Polybar_1.0.rmskin",
        source_url: "https://github.com/khanhas/Polybar",
        detect_folders: &["Polybar"],
    },
    RainmeterSkinSpec {
        id: "monstercat",
        name: "Monstercat Visualizer",
        category: "Música & Áudio",
        author: "marcopixel",
        description: "Barras de áudio que reagem em tempo real à música do PC + capa do álbum e controles (Spotify, YouTube Music, etc.).",
        badge: "Áudio Real",
        download_url: "https://github.com/marcopixel/monstercat-visualizer/releases/download/2.1.0/Monstercat.Visualizer.for.Rainmeter_2.1.0.rmskin",
        source_url: "https://github.com/marcopixel/monstercat-visualizer",
        detect_folders: &["Monstercat-Visualizer", "Monstercat Visualizer"],
    },
    RainmeterSkinSpec {
        id: "cleartext",
        name: "Cleartext",
        category: "Música & Áudio",
        author: "redsaph",
        description: "Mostra o nome da música e artista tocando no momento com tipografia limpa e discreta no papel de parede.",
        badge: "Minimalista",
        download_url: "https://github.com/redsaph/cleartext/releases/download/6.0/Cleartext_6.0a.rmskin",
        source_url: "https://github.com/redsaph/cleartext",
        detect_folders: &["Cleartext"],
    },
    RainmeterSkinSpec {
        id: "fountain-of-colors",
        name: "Fountain of Colors",
        category: "Música & Áudio",
        author: "alatsombath",
        description: "Visualizador de espectro de áudio colorido e altamente configurável que acompanha o som do sistema.",
        badge: "Espectro RGB",
        download_url: "https://github.com/alatsombath/Fountain-of-Colors/releases/download/v3.8.4/Fountain.of.Colors_3.8.4.15.Jan.2019.rmskin",
        source_url: "https://github.com/alatsombath/Fountain-of-Colors",
        detect_folders: &["Fountain of Colors"],
    },
];

// =========================================================================
// Catálogo de Mods Curados do Windhawk
// =========================================================================

#[derive(Debug, Clone, Serialize)]
pub struct WindhawkModItem {
    pub id: String,
    pub name: String,
    pub category: String,
    pub author: String,
    pub description: String,
    pub recommended: bool,
    pub web_url: String,
    pub installed: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct WindhawkCatalogState {
    pub windhawk_installed: bool,
    pub mods: Vec<WindhawkModItem>,
}

struct WindhawkModSpec {
    id: &'static str,
    name: &'static str,
    category: &'static str,
    author: &'static str,
    description: &'static str,
    recommended: bool,
}

const WINDHAWK_MODS: &[WindhawkModSpec] = &[
    WindhawkModSpec {
        id: "windows-11-taskbar-styler",
        name: "Windows 11 Taskbar Styler",
        category: "Barra de Tarefas",
        author: "m417z",
        description: "Aplica temas prontos na Barra de Tarefas: estilo dock flutuante, transparente, vidro ou minimalista.",
        recommended: true,
    },
    WindhawkModSpec {
        id: "windows-11-start-menu-styler",
        name: "Windows 11 Start Menu Styler",
        category: "Menu Iniciar",
        author: "m417z",
        description: "Redesenha o Menu Iniciar do Windows 11 com temas translúcidos e opção de remover a área 'Recomendados'.",
        recommended: true,
    },
    WindhawkModSpec {
        id: "taskbar-clock-customization",
        name: "Taskbar Clock Customization",
        category: "Relógio & Notificações",
        author: "m417z",
        description: "Personaliza fonte e formato do relógio da barra e permite exibir CPU, RAM, rede ou música.",
        recommended: true,
    },
    WindhawkModSpec {
        id: "windows-11-notification-center-styler",
        name: "Windows 11 Notification Center Styler",
        category: "Relógio & Notificações",
        author: "m417z",
        description: "Estiliza a Central de Notificações e Ações Rápidas com efeito acrílico combinando com sua barra.",
        recommended: true,
    },
    WindhawkModSpec {
        id: "taskbar-icon-size",
        name: "Taskbar Height and Icon Size",
        category: "Barra de Tarefas",
        author: "m417z",
        description: "Ajusta exatamente a altura da Barra de Tarefas e o tamanho dos ícones sem perder nitidez.",
        recommended: true,
    },
    WindhawkModSpec {
        id: "taskbar-on-top",
        name: "Taskbar on Top for Windows 11",
        category: "Barra de Tarefas",
        author: "m417z",
        description: "Move a Barra de Tarefas do Windows 11 para o topo da tela (estilo macOS/Linux).",
        recommended: false,
    },
    WindhawkModSpec {
        id: "taskbar-auto-hide-speed",
        name: "Taskbar Auto-Hide Speed",
        category: "Barra de Tarefas",
        author: "m417z",
        description: "Deixa instantânea ou mais rápida a animação de aparecer/esconder da Barra de Tarefas auto-ocultada.",
        recommended: false,
    },
    WindhawkModSpec {
        id: "better-file-sizes-in-explorer-details",
        name: "Better File Sizes in Explorer",
        category: "Explorador",
        author: "m417z",
        description: "Exibe o tamanho real de pastas e arquivos de forma muito mais clara no Explorador de Arquivos.",
        recommended: false,
    },
];

#[derive(Debug, Clone, Serialize)]
pub struct PersonalizationItem {
    pub id: String,
    pub category: String,
    pub title: String,
    pub description: String,
    pub enabled: bool,
    pub requires_explorer_restart: bool,
}

#[derive(Debug, Clone, Serialize)]
pub struct AccentPreset {
    pub id: String,
    pub name: String,
    pub hex: String,
}

#[derive(Debug, Clone, Serialize)]
pub struct PersonalizationState {
    pub items: Vec<PersonalizationItem>,
    pub current_accent_hex: Option<String>,
    pub presets: Vec<AccentPreset>,
}

struct DwordItemSpec {
    id: &'static str,
    category: &'static str,
    title: &'static str,
    description: &'static str,
    path: &'static str,
    name: &'static str,
    enabled_val: u32,
    default_val: u32,
    requires_explorer_restart: bool,
}

const CLASSIC_MENU_ID: &str = "classic_context_menu";

const DWORD_SPECS: &[DwordItemSpec] = &[
    DwordItemSpec {
        id: "explorer_show_extensions",
        category: "Menu & Explorador",
        title: "Mostrar extensões de arquivos",
        description: "Exibe .exe, .zip, .pdf, .png etc. para evitar arquivos enganosos e facilitar organização.",
        path: EXPLORER_ADVANCED,
        name: "HideFileExt",
        enabled_val: 0,
        default_val: 1,
        requires_explorer_restart: false,
    },
    DwordItemSpec {
        id: "explorer_show_hidden",
        category: "Menu & Explorador",
        title: "Mostrar arquivos ocultos",
        description: "Torna visíveis arquivos e pastas ocultas (como AppData) no Explorador de Arquivos.",
        path: EXPLORER_ADVANCED,
        name: "Hidden",
        enabled_val: 1,
        default_val: 2,
        requires_explorer_restart: false,
    },
    DwordItemSpec {
        id: "explorer_open_this_pc",
        category: "Menu & Explorador",
        title: "Abrir Explorador em 'Este Computador'",
        description: "Abre direto nos seus discos (C:, D:) em vez da tela Início/Acesso Rápido.",
        path: EXPLORER_ADVANCED,
        name: "LaunchTo",
        enabled_val: 1,
        default_val: 2,
        requires_explorer_restart: false,
    },
    DwordItemSpec {
        id: "explorer_compact_mode",
        category: "Menu & Explorador",
        title: "Modo compacto no Explorador",
        description: "Diminui o espaçamento entre linhas no Windows 11, mostrando mais arquivos por tela.",
        path: EXPLORER_ADVANCED,
        name: "UseCompactMode",
        enabled_val: 1,
        default_val: 0,
        requires_explorer_restart: false,
    },
    DwordItemSpec {
        id: "desktop_hide_icons",
        category: "Área de Trabalho",
        title: "Ocultar ícones da Área de Trabalho",
        description: "Esconde todos os ícones para destacar seu papel de parede e widgets estilo Mond (sem apagar nada).",
        path: EXPLORER_ADVANCED,
        name: "HideIcons",
        enabled_val: 1,
        default_val: 0,
        requires_explorer_restart: true,
    },
    DwordItemSpec {
        id: "taskbar_align_left",
        category: "Barra de Tarefas",
        title: "Alinhar Barra de Tarefas à esquerda",
        description: "Move o Menu Iniciar e ícones para a esquerda (estilo clássico do Windows 10).",
        path: EXPLORER_ADVANCED,
        name: "TaskbarAl",
        enabled_val: 0,
        default_val: 1,
        requires_explorer_restart: false,
    },
    DwordItemSpec {
        id: "taskbar_show_seconds",
        category: "Barra de Tarefas",
        title: "Mostrar segundos no relógio",
        description: "Exibe os segundos no relógio da bandeja do sistema (Windows 11).",
        path: EXPLORER_ADVANCED,
        name: "ShowSecondsInSystemClock",
        enabled_val: 1,
        default_val: 0,
        requires_explorer_restart: false,
    },
    DwordItemSpec {
        id: "taskbar_hide_widgets",
        category: "Barra de Tarefas",
        title: "Ocultar botão de Widgets",
        description: "Remove o ícone de notícias/clima da Barra de Tarefas para um visual mais limpo.",
        path: EXPLORER_ADVANCED,
        name: "TaskbarDa",
        enabled_val: 0,
        default_val: 1,
        requires_explorer_restart: false,
    },
    DwordItemSpec {
        id: "taskbar_hide_taskview",
        category: "Barra de Tarefas",
        title: "Ocultar Visão de Tarefas",
        description: "Remove o botão de múltiplas áreas de trabalho (o atalho Win+Tab continua funcionando).",
        path: EXPLORER_ADVANCED,
        name: "ShowTaskViewButton",
        enabled_val: 0,
        default_val: 1,
        requires_explorer_restart: false,
    },
    DwordItemSpec {
        id: "taskbar_hide_search",
        category: "Barra de Tarefas",
        title: "Ocultar caixa de Busca na Barra",
        description: "Deixa a Barra de Tarefas mais limpa (basta abrir o Menu Iniciar e digitar para pesquisar).",
        path: SEARCH_PATH,
        name: "SearchboxTaskbarMode",
        enabled_val: 0,
        default_val: 1,
        requires_explorer_restart: false,
    },
    DwordItemSpec {
        id: "windows_dark_theme",
        category: "Tema do Windows",
        title: "Modo Escuro do Windows (Sistema)",
        description: "Aplica visual escuro na Barra de Tarefas, Menu Iniciar e notificações.",
        path: PERSONALIZE_PATH,
        name: "SystemUsesLightTheme",
        enabled_val: 0,
        default_val: 1,
        requires_explorer_restart: false,
    },
    DwordItemSpec {
        id: "apps_dark_theme",
        category: "Tema do Windows",
        title: "Modo Escuro nos Aplicativos",
        description: "Aplica visual escuro em Configurações, Explorador de Arquivos e apps compatíveis.",
        path: PERSONALIZE_PATH,
        name: "AppsUseLightTheme",
        enabled_val: 0,
        default_val: 1,
        requires_explorer_restart: false,
    },
];

pub fn accent_presets() -> Vec<AccentPreset> {
    vec![
        AccentPreset {
            id: "sett".to_string(),
            name: "Dourado Sett".to_string(),
            hex: "#e5a93c".to_string(),
        },
        AccentPreset {
            id: "crimson".to_string(),
            name: "Carmesim Arena".to_string(),
            hex: "#c9384a".to_string(),
        },
        AccentPreset {
            id: "emerald".to_string(),
            name: "Esmeralda".to_string(),
            hex: "#10b981".to_string(),
        },
        AccentPreset {
            id: "winblue".to_string(),
            name: "Azul Windows".to_string(),
            hex: "#0078d4".to_string(),
        },
        AccentPreset {
            id: "violet".to_string(),
            name: "Violeta".to_string(),
            hex: "#8b5cf6".to_string(),
        },
    ]
}

pub fn parse_hex_rgb(hex: &str) -> Option<(u8, u8, u8)> {
    let cleaned = hex.trim().trim_start_matches('#');
    if cleaned.len() != 6 || !cleaned.chars().all(|c| c.is_ascii_hexdigit()) {
        return None;
    }
    let r = u8::from_str_radix(&cleaned[0..2], 16).ok()?;
    let g = u8::from_str_radix(&cleaned[2..4], 16).ok()?;
    let b = u8::from_str_radix(&cleaned[4..6], 16).ok()?;
    Some((r, g, b))
}

pub fn rgb_to_dwm_abgr(r: u8, g: u8, b: u8) -> u32 {
    0xFF00_0000 | ((b as u32) << 16) | ((g as u32) << 8) | (r as u32)
}

pub fn rgb_to_colorization_argb(r: u8, g: u8, b: u8) -> u32 {
    0xC400_0000 | ((r as u32) << 16) | ((g as u32) << 8) | (b as u32)
}

pub fn dwm_abgr_to_hex(val: u32) -> String {
    let r = (val & 0xFF) as u8;
    let g = ((val >> 8) & 0xFF) as u8;
    let b = ((val >> 16) & 0xFF) as u8;
    format!("#{:02x}{:02x}{:02x}", r, g, b)
}

pub fn decode_stuck_rects_autohide(bytes: &[u8]) -> bool {
    bytes.get(8).map(|b| (b & 0x01) != 0).unwrap_or(false)
}

pub fn patch_stuck_rects_autohide(bytes: &[u8], enabled: bool) -> Option<Vec<u8>> {
    if bytes.len() <= 8 {
        return None;
    }
    let mut out = bytes.to_vec();
    if enabled {
        out[8] = (out[8] & !0x01) | 0x01;
    } else {
        out[8] &= !0x01;
    }
    Some(out)
}

fn backup_key(spec_id: &str, name: &str) -> String {
    format!("pers:{}:{}", spec_id, name)
}

#[cfg(target_os = "windows")]
fn read_hkcu_binary(path: &str, name: &str) -> Option<Vec<u8>> {
    use winreg::enums::{HKEY_CURRENT_USER, KEY_READ};
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let key = hkcu.open_subkey_with_flags(path, KEY_READ).ok()?;
    let val = key.get_raw_value(name).ok()?;
    Some(val.bytes.to_vec())
}

#[cfg(target_os = "windows")]
fn write_hkcu_binary(path: &str, name: &str, bytes: &[u8]) -> Result<(), String> {
    use winreg::enums::{RegType, HKEY_CURRENT_USER, KEY_SET_VALUE};
    use winreg::{RegKey, RegValue};

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let (key, _) = hkcu
        .create_subkey_with_flags(path, KEY_SET_VALUE)
        .map_err(|e| format!("Falha ao abrir '{}': {}", path, e))?;
    let val = RegValue {
        bytes: bytes.to_vec().into(),
        vtype: RegType::REG_BINARY,
    };
    key.set_raw_value(name, &val)
        .map_err(|e| format!("Falha ao gravar '{}': {}", name, e))
}

fn is_taskbar_autohide_enabled() -> bool {
    #[cfg(target_os = "windows")]
    {
        read_hkcu_binary(EXPLORER_STUCK_RECTS3, "Settings")
            .map(|b| decode_stuck_rects_autohide(&b))
            .unwrap_or(false)
    }
    #[cfg(not(target_os = "windows"))]
    {
        false
    }
}

#[cfg(target_os = "windows")]
fn read_hkcu_dword(path: &str, name: &str) -> Option<u32> {
    use winreg::enums::{HKEY_CURRENT_USER, KEY_READ};
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let key = hkcu.open_subkey_with_flags(path, KEY_READ).ok()?;
    key.get_value::<u32, _>(name).ok()
}

#[cfg(target_os = "windows")]
fn write_hkcu_dword(path: &str, name: &str, value: u32) -> Result<(), String> {
    use winreg::enums::{HKEY_CURRENT_USER, KEY_SET_VALUE};
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    let (key, _) = hkcu
        .create_subkey_with_flags(path, KEY_SET_VALUE)
        .map_err(|e| format!("Falha ao abrir '{}': {}", path, e))?;
    key.set_value(name, &value)
        .map_err(|e| format!("Falha ao gravar '{}': {}", name, e))
}

#[cfg(target_os = "windows")]
fn delete_hkcu_value(path: &str, name: &str) {
    use winreg::enums::{HKEY_CURRENT_USER, KEY_SET_VALUE};
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    if let Ok(key) = hkcu.open_subkey_with_flags(path, KEY_SET_VALUE) {
        let _ = key.delete_value(name);
    }
}

#[cfg(target_os = "windows")]
fn is_classic_menu_enabled() -> bool {
    use winreg::enums::{HKEY_CURRENT_USER, KEY_READ};
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    hkcu.open_subkey_with_flags(CLASSIC_MENU_INPROC, KEY_READ)
        .is_ok()
}

#[cfg(not(target_os = "windows"))]
fn is_classic_menu_enabled() -> bool {
    false
}

#[cfg(target_os = "windows")]
fn set_classic_menu(enabled: bool) -> Result<(), String> {
    use winreg::enums::{HKEY_CURRENT_USER, KEY_SET_VALUE};
    use winreg::RegKey;

    let hkcu = RegKey::predef(HKEY_CURRENT_USER);
    if enabled {
        let (key, _) = hkcu
            .create_subkey_with_flags(CLASSIC_MENU_INPROC, KEY_SET_VALUE)
            .map_err(|e| format!("Falha ao ativar menu de contexto clássico: {}", e))?;
        key.set_value("", &"")
            .map_err(|e| format!("Falha ao gravar valor padrão InprocServer32: {}", e))?;
    } else {
        let _ = hkcu.delete_subkey_all(CLASSIC_MENU_CLSID_BASE);
    }
    Ok(())
}

#[cfg(not(target_os = "windows"))]
fn set_classic_menu(_enabled: bool) -> Result<(), String> {
    Err("Disponível apenas no Windows.".to_string())
}

fn read_all_items() -> Vec<PersonalizationItem> {
    let mut items = Vec::with_capacity(DWORD_SPECS.len() + 2);
    items.push(PersonalizationItem {
        id: CLASSIC_MENU_ID.to_string(),
        category: "Menu & Explorador".to_string(),
        title: "Menu de contexto clássico (Win11)".to_string(),
        description: "Mostra o menu completo ao clicar com o botão direito, sem precisar clicar em 'Mostrar mais opções'. Reinicie o Explorer para aplicar.".to_string(),
        enabled: is_classic_menu_enabled(),
        requires_explorer_restart: true,
    });

    items.push(PersonalizationItem {
        id: TASKBAR_AUTOHIDE_ID.to_string(),
        category: "Barra de Tarefas".to_string(),
        title: "Auto-ocultar Barra de Tarefas".to_string(),
        description: "Esconde a barra quando não estiver em uso e revela ao encostar o mouse na borda. Reinicie o Explorer para aplicar.".to_string(),
        enabled: is_taskbar_autohide_enabled(),
        requires_explorer_restart: true,
    });

    for spec in DWORD_SPECS {
        #[cfg(target_os = "windows")]
        let enabled = read_hkcu_dword(spec.path, spec.name)
            .map(|v| v == spec.enabled_val)
            .unwrap_or(false);
        #[cfg(not(target_os = "windows"))]
        let enabled = false;

        items.push(PersonalizationItem {
            id: spec.id.to_string(),
            category: spec.category.to_string(),
            title: spec.title.to_string(),
            description: spec.description.to_string(),
            enabled,
            requires_explorer_restart: spec.requires_explorer_restart,
        });
    }

    items
}

fn read_current_accent_hex() -> Option<String> {
    #[cfg(target_os = "windows")]
    {
        read_hkcu_dword(DWM_PATH, "AccentColor").map(dwm_abgr_to_hex)
    }
    #[cfg(not(target_os = "windows"))]
    {
        None
    }
}

#[tauri::command]
pub fn get_personalization_state() -> Result<PersonalizationState, String> {
    Ok(PersonalizationState {
        items: read_all_items(),
        current_accent_hex: read_current_accent_hex(),
        presets: accent_presets(),
    })
}

pub fn apply_personalization_internal(
    id: &str,
    enabled: bool,
    record_history: bool,
) -> Result<PersonalizationItem, String> {
    #[cfg(target_os = "windows")]
    {
        if id == CLASSIC_MENU_ID {
            let prev = is_classic_menu_enabled();
            let _ = save_backup_if_missing(
                &backup_key(CLASSIC_MENU_ID, "enabled"),
                Some(SavedRegValue::Dword(if prev { 1 } else { 0 })),
            );
            set_classic_menu(enabled)?;
            if record_history {
                let _ = append_history(
                    "personalization",
                    "Menu de contexto clássico (Win11)",
                    if enabled {
                        "Ativado (reinicie o Explorer para aplicar)"
                    } else {
                        "Restaurado para padrão do Windows 11"
                    },
                    true,
                    Some("personalization"),
                    Some(CLASSIC_MENU_ID),
                    Some(if prev { "true" } else { "false" }),
                );
            }
            return Ok(PersonalizationItem {
                id: CLASSIC_MENU_ID.to_string(),
                category: "Menu & Explorador".to_string(),
                title: "Menu de contexto clássico (Win11)".to_string(),
                description: "Mostra o menu completo ao clicar com o botão direito, sem precisar clicar em 'Mostrar mais opções'. Reinicie o Explorer para aplicar.".to_string(),
                enabled: is_classic_menu_enabled(),
                requires_explorer_restart: true,
            });
        }

        if id == TASKBAR_AUTOHIDE_ID {
            let current = read_hkcu_binary(EXPLORER_STUCK_RECTS3, "Settings")
                .ok_or_else(|| "Não foi possível ler as configurações da Barra de Tarefas (StuckRects3).".to_string())?;
            let prev_enabled = decode_stuck_rects_autohide(&current);
            let _ = save_backup_if_missing(
                &backup_key(TASKBAR_AUTOHIDE_ID, "Settings"),
                Some(SavedRegValue::Binary(current.clone())),
            );
            let patched = patch_stuck_rects_autohide(&current, enabled)
                .ok_or_else(|| "Estrutura StuckRects3 inesperada no registro.".to_string())?;
            write_hkcu_binary(EXPLORER_STUCK_RECTS3, "Settings", &patched)?;

            if record_history {
                let _ = append_history(
                    "personalization",
                    "Auto-ocultar Barra de Tarefas",
                    if enabled {
                        "Ativado (reinicie o Explorer para aplicar)"
                    } else {
                        "Desativado (barra sempre visível)"
                    },
                    true,
                    Some("personalization"),
                    Some(TASKBAR_AUTOHIDE_ID),
                    Some(if prev_enabled { "true" } else { "false" }),
                );
            }

            return Ok(PersonalizationItem {
                id: TASKBAR_AUTOHIDE_ID.to_string(),
                category: "Barra de Tarefas".to_string(),
                title: "Auto-ocultar Barra de Tarefas".to_string(),
                description: "Esconde a barra quando não estiver em uso e revela ao encostar o mouse na borda. Reinicie o Explorer para aplicar.".to_string(),
                enabled: is_taskbar_autohide_enabled(),
                requires_explorer_restart: true,
            });
        }

        let spec = DWORD_SPECS
            .iter()
            .find(|s| s.id == id)
            .ok_or_else(|| format!("Opção de personalização desconhecida: {}", id))?;

        let prev_raw = read_hkcu_dword(spec.path, spec.name);
        let prev_enabled = prev_raw.map(|v| v == spec.enabled_val).unwrap_or(false);
        let _ = save_backup_if_missing(
            &backup_key(spec.id, spec.name),
            prev_raw.map(SavedRegValue::Dword),
        );

        let target_val = if enabled {
            spec.enabled_val
        } else {
            spec.default_val
        };
        write_hkcu_dword(spec.path, spec.name, target_val)?;

        if record_history {
            let _ = append_history(
                "personalization",
                spec.title,
                if enabled { "Ativado" } else { "Padrão" },
                true,
                Some("personalization"),
                Some(spec.id),
                Some(if prev_enabled { "true" } else { "false" }),
            );
        }

        Ok(PersonalizationItem {
            id: spec.id.to_string(),
            category: spec.category.to_string(),
            title: spec.title.to_string(),
            description: spec.description.to_string(),
            enabled: read_hkcu_dword(spec.path, spec.name)
                .map(|v| v == spec.enabled_val)
                .unwrap_or(false),
            requires_explorer_restart: spec.requires_explorer_restart,
        })
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (id, enabled, record_history);
        Err("Disponível apenas no Windows.".to_string())
    }
}

#[tauri::command]
pub fn apply_personalization_item(
    id: String,
    enabled: bool,
) -> Result<PersonalizationItem, String> {
    apply_personalization_internal(&id, enabled, true)
}

#[tauri::command]
pub fn restore_all_personalization() -> Result<PersonalizationState, String> {
    #[cfg(target_os = "windows")]
    {
        let backup = load_backup().unwrap_or_default();

        match backup.get(&backup_key(CLASSIC_MENU_ID, "enabled")) {
            Some(Some(SavedRegValue::Dword(v))) => {
                let _ = set_classic_menu(*v != 0);
            }
            _ => {
                let _ = set_classic_menu(false);
            }
        }

        match backup.get(&backup_key(TASKBAR_AUTOHIDE_ID, "Settings")) {
            Some(Some(SavedRegValue::Binary(bytes))) => {
                let _ = write_hkcu_binary(EXPLORER_STUCK_RECTS3, "Settings", bytes);
            }
            _ => {
                if let Some(curr) = read_hkcu_binary(EXPLORER_STUCK_RECTS3, "Settings") {
                    if let Some(patched) = patch_stuck_rects_autohide(&curr, false) {
                        let _ = write_hkcu_binary(EXPLORER_STUCK_RECTS3, "Settings", &patched);
                    }
                }
            }
        }

        for spec in DWORD_SPECS {
            let key = backup_key(spec.id, spec.name);
            match backup.get(&key) {
                Some(Some(SavedRegValue::Dword(v))) => {
                    let _ = write_hkcu_dword(spec.path, spec.name, *v);
                }
                Some(None) => {
                    delete_hkcu_value(spec.path, spec.name);
                }
                _ => {
                    let _ = write_hkcu_dword(spec.path, spec.name, spec.default_val);
                }
            }
        }

        let _ = append_history(
            "personalization",
            "Personalização restaurada",
            "Valores originais ou padrões do Windows aplicados",
            false,
            None,
            None,
            None,
        );

        get_personalization_state()
    }
    #[cfg(not(target_os = "windows"))]
    {
        Err("Disponível apenas no Windows.".to_string())
    }
}

pub fn set_accent_internal(hex: &str, record_history: bool) -> Result<PersonalizationState, String> {
    let (r, g, b) =
        parse_hex_rgb(hex).ok_or_else(|| "Cor hexadecimal inválida (use #RRGGBB).".to_string())?;

    #[cfg(target_os = "windows")]
    {
        let prev_hex = read_current_accent_hex();
        let abgr = rgb_to_dwm_abgr(r, g, b);
        let argb = rgb_to_colorization_argb(r, g, b);

        write_hkcu_dword(DWM_PATH, "AccentColor", abgr)?;
        write_hkcu_dword(DWM_PATH, "ColorizationColor", argb)?;
        let _ = write_hkcu_dword(EXPLORER_ACCENT_PATH, "AccentColorMenu", abgr);

        if record_history {
            let normalized = format!("#{:02x}{:02x}{:02x}", r, g, b);
            let _ = append_history(
                "personalization",
                "Cor de destaque do Windows",
                &format!("Definida para {}", normalized.to_uppercase()),
                prev_hex.is_some(),
                Some("accent_color"),
                Some(&normalized),
                prev_hex.as_deref(),
            );
        }

        get_personalization_state()
    }
    #[cfg(not(target_os = "windows"))]
    {
        let _ = (r, g, b, record_history);
        Err("Disponível apenas no Windows.".to_string())
    }
}

#[tauri::command]
pub fn set_windows_accent_color(hex: String) -> Result<PersonalizationState, String> {
    set_accent_internal(&hex, true)
}

#[tauri::command]
pub async fn restart_explorer() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| {
        #[cfg(target_os = "windows")]
        {
            let mut kill = Command::new("taskkill");
            kill.args(["/F", "/IM", "explorer.exe"]);
            kill.creation_flags(CREATE_NO_WINDOW);
            let _ = kill.output();

            std::thread::sleep(std::time::Duration::from_millis(450));

            Command::new("explorer.exe")
                .spawn()
                .map_err(|e| format!("Falha ao reiniciar o Explorer: {}", e))?;

            Ok("Explorador de Arquivos reiniciado com sucesso.".to_string())
        }
        #[cfg(not(target_os = "windows"))]
        {
            Err("Disponível apenas no Windows.".to_string())
        }
    })
    .await
    .map_err(|e| format!("Erro interno ao reiniciar Explorer: {}", e))?
}

pub fn is_hub_id_in_winget_list(output: &str, target_id: &str) -> bool {
    let target_lower = target_id.to_ascii_lowercase();
    output.lines().any(|line| {
        line.split_whitespace()
            .any(|token| token.eq_ignore_ascii_case(&target_lower))
    })
}

fn find_hub_spec(id: &str) -> Option<&'static HubToolSpec> {
    HUB_WHITELIST
        .iter()
        .find(|spec| spec.id.eq_ignore_ascii_case(id.trim()))
}

#[cfg(target_os = "windows")]
fn run_winget_hub(args: &[&str]) -> Result<std::process::Output, String> {
    let mut cmd = Command::new("winget");
    cmd.args(args);
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd.output()
        .map_err(|e| format!("Falha ao executar WinGet: {}", e))
}

#[tauri::command]
pub async fn list_customization_hub() -> Result<Vec<HubToolItem>, String> {
    tauri::async_runtime::spawn_blocking(|| {
        #[cfg(target_os = "windows")]
        let winget_output = run_winget_hub(&[
            "list",
            "--accept-source-agreements",
            "--disable-interactivity",
        ])
        .ok()
        .map(|out| decode_windows_cmd_output(&out.stdout))
        .unwrap_or_default();

        #[cfg(not(target_os = "windows"))]
        let winget_output = String::new();

        Ok(HUB_WHITELIST
            .iter()
            .map(|spec| HubToolItem {
                id: spec.id.to_string(),
                name: spec.name.to_string(),
                category: spec.category.to_string(),
                description: spec.description.to_string(),
                impact: spec.impact.to_string(),
                github_url: spec.github_url.to_string(),
                installed: is_hub_id_in_winget_list(&winget_output, spec.id),
            })
            .collect())
    })
    .await
    .map_err(|e| format!("Erro interno ao consultar o Hub: {}", e))?
}

#[tauri::command]
pub async fn install_hub_tool(id: String) -> Result<HubActionResult, String> {
    let spec = find_hub_spec(&id)
        .ok_or_else(|| format!("Ferramenta não permitida na lista curada: {}", id))?;

    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            let out = run_winget_hub(&[
                "install",
                "--id",
                spec.id,
                "--exact",
                "--accept-package-agreements",
                "--accept-source-agreements",
                "--disable-interactivity",
            ])?;
            let success = out.status.success();
            let stdout_txt = decode_windows_cmd_output(&out.stdout);
            let stderr_txt = decode_windows_cmd_output(&out.stderr);
            if success {
                let _ = append_history(
                    "personalization",
                    &format!("Hub: {} instalado", spec.name),
                    &format!("Instalado via WinGet ({})", spec.id),
                    false,
                    None,
                    None,
                    None,
                );
                Ok(HubActionResult {
                    id: spec.id.to_string(),
                    success: true,
                    installed: true,
                    message: format!("{} instalado com sucesso via WinGet.", spec.name),
                })
            } else {
                let detail = if !stderr_txt.trim().is_empty() {
                    stderr_txt.trim().to_string()
                } else {
                    stdout_txt
                        .lines()
                        .rev()
                        .find(|l| !l.trim().is_empty())
                        .unwrap_or("Falha ao instalar o pacote via WinGet.")
                        .to_string()
                };
                Ok(HubActionResult {
                    id: spec.id.to_string(),
                    success: false,
                    installed: false,
                    message: detail,
                })
            }
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = spec;
            Err("Disponível apenas no Windows.".to_string())
        }
    })
    .await
    .map_err(|e| format!("Erro interno ao instalar ferramenta do Hub: {}", e))?
}

#[tauri::command]
pub async fn uninstall_hub_tool(id: String) -> Result<HubActionResult, String> {
    let spec = find_hub_spec(&id)
        .ok_or_else(|| format!("Ferramenta não permitida na lista curada: {}", id))?;

    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            let out = run_winget_hub(&[
                "uninstall",
                "--id",
                spec.id,
                "--exact",
                "--accept-source-agreements",
                "--disable-interactivity",
            ])?;
            let success = out.status.success();
            let stdout_txt = decode_windows_cmd_output(&out.stdout);
            let stderr_txt = decode_windows_cmd_output(&out.stderr);
            if success {
                let _ = append_history(
                    "personalization",
                    &format!("Hub: {} desinstalado", spec.name),
                    &format!("Removido via WinGet ({})", spec.id),
                    false,
                    None,
                    None,
                    None,
                );
                Ok(HubActionResult {
                    id: spec.id.to_string(),
                    success: true,
                    installed: false,
                    message: format!("{} desinstalado com sucesso.", spec.name),
                })
            } else {
                let detail = if !stderr_txt.trim().is_empty() {
                    stderr_txt.trim().to_string()
                } else {
                    stdout_txt
                        .lines()
                        .rev()
                        .find(|l| !l.trim().is_empty())
                        .unwrap_or("Falha ao desinstalar o pacote via WinGet.")
                        .to_string()
                };
                Ok(HubActionResult {
                    id: spec.id.to_string(),
                    success: false,
                    installed: true,
                    message: detail,
                })
            }
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = spec;
            Err("Disponível apenas no Windows.".to_string())
        }
    })
    .await
    .map_err(|e| format!("Erro interno ao desinstalar ferramenta do Hub: {}", e))?
}

// =========================================================================
// Helpers & Comandos — Rainmeter (.rmskin) + Tradução Mond PT-BR
// =========================================================================

pub fn is_valid_zip_header(bytes: &[u8]) -> bool {
    bytes.len() >= 2 && bytes[0] == b'P' && bytes[1] == b'K'
}

pub fn patch_mond_variables_language(content: &str, language: &str) -> String {
    let eol = if content.contains("\r\n") {
        "\r\n"
    } else {
        "\n"
    };
    let mut found = false;
    let mut out_lines: Vec<String> = Vec::new();
    let mut inserted_after_section = false;

    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed
            .to_ascii_lowercase()
            .starts_with("language=")
        {
            out_lines.push(format!("Language={}", language));
            found = true;
        } else {
            out_lines.push(line.to_string());
            if !found && !inserted_after_section && trimmed.eq_ignore_ascii_case("[variables]") {
                inserted_after_section = true;
            }
        }
    }

    if !found {
        if let Some(pos) = out_lines
            .iter()
            .position(|l| l.trim().eq_ignore_ascii_case("[variables]"))
        {
            out_lines.insert(pos + 1, format!("Language={}", language));
        } else {
            out_lines.push("[Variables]".to_string());
            out_lines.push(format!("Language={}", language));
        }
    }

    let mut result = out_lines.join(eol);
    if content.ends_with('\n') {
        result.push_str(eol);
    }
    result
}

#[cfg(target_os = "windows")]
fn expand_env_vars_simple(raw: &str) -> String {
    let mut out = raw.to_string();
    if let Ok(profile) = std::env::var("USERPROFILE") {
        out = out.replace("%USERPROFILE%", &profile);
        out = out.replace("%userprofile%", &profile);
    }
    if let Ok(local) = std::env::var("LOCALAPPDATA") {
        out = out.replace("%LOCALAPPDATA%", &local);
        out = out.replace("%localappdata%", &local);
    }
    out
}

pub fn find_rainmeter_install_dir() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::{HKEY_LOCAL_MACHINE, KEY_READ};
        use winreg::RegKey;

        let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
        for reg_path in [r"SOFTWARE\Rainmeter", r"SOFTWARE\WOW6432Node\Rainmeter"] {
            if let Ok(key) = hklm.open_subkey_with_flags(reg_path, KEY_READ) {
                if let Ok(dir_str) = key.get_value::<String, _>("") {
                    let p = PathBuf::from(dir_str.trim().trim_matches('"'));
                    if p.join("Rainmeter.exe").exists() {
                        return Some(p);
                    }
                }
            }
        }

        let mut candidates = vec![
            PathBuf::from(r"C:\Program Files\Rainmeter"),
            PathBuf::from(r"C:\Program Files (x86)\Rainmeter"),
        ];
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            candidates.push(PathBuf::from(local).join("Programs").join("Rainmeter"));
        }
        candidates
            .into_iter()
            .find(|p| p.join("Rainmeter.exe").exists())
    }
    #[cfg(not(target_os = "windows"))]
    {
        None
    }
}

pub fn resolve_rainmeter_skins_dir() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::{HKEY_CURRENT_USER, KEY_READ};
        use winreg::RegKey;

        let hkcu = RegKey::predef(HKEY_CURRENT_USER);
        if let Ok(key) = hkcu.open_subkey_with_flags(
            r"Software\Microsoft\Windows\CurrentVersion\Explorer\User Shell Folders",
            KEY_READ,
        ) {
            if let Ok(personal) = key.get_value::<String, _>("Personal") {
                let expanded = expand_env_vars_simple(personal.trim());
                if !expanded.is_empty() {
                    return Some(PathBuf::from(expanded).join("Rainmeter").join("Skins"));
                }
            }
        }

        std::env::var("USERPROFILE")
            .ok()
            .map(|p| PathBuf::from(p).join("Documents").join("Rainmeter").join("Skins"))
    }
    #[cfg(not(target_os = "windows"))]
    {
        None
    }
}

fn check_mond_translated(skins_dir: Option<&PathBuf>) -> bool {
    let Some(dir) = skins_dir else {
        return false;
    };
    let vars_path = dir.join("Mond").join("@Resources").join("Variables.inc");
    let Ok(raw) = fs::read_to_string(vars_path) else {
        return false;
    };
    raw.lines()
        .any(|l| l.trim().eq_ignore_ascii_case("language=portuguese"))
}

pub fn list_rainmeter_skins_blocking() -> Result<RainmeterCatalogState, String> {
    let rainmeter_installed = find_rainmeter_install_dir().is_some();
    let skins_dir = resolve_rainmeter_skins_dir();

    let skins: Vec<RainmeterSkinItem> = RAINMETER_SKINS
        .iter()
        .map(|spec| {
            let installed = skins_dir
                .as_ref()
                .map(|dir| {
                    spec.detect_folders
                        .iter()
                        .any(|folder| dir.join(folder).exists())
                })
                .unwrap_or(false);
            RainmeterSkinItem {
                id: spec.id.to_string(),
                name: spec.name.to_string(),
                category: spec.category.to_string(),
                author: spec.author.to_string(),
                description: spec.description.to_string(),
                badge: spec.badge.to_string(),
                source_url: spec.source_url.to_string(),
                installed,
            }
        })
        .collect();

    let mond_installed = skins
        .iter()
        .find(|s| s.id == "mond")
        .map(|s| s.installed)
        .unwrap_or(false);
    let mond_translated_ptbr = mond_installed && check_mond_translated(skins_dir.as_ref());

    Ok(RainmeterCatalogState {
        rainmeter_installed,
        skins_dir: skins_dir.map(|p| p.to_string_lossy().to_string()),
        mond_installed,
        mond_translated_ptbr,
        skins,
    })
}

#[tauri::command]
pub async fn list_rainmeter_skins() -> Result<RainmeterCatalogState, String> {
    tauri::async_runtime::spawn_blocking(list_rainmeter_skins_blocking)
        .await
        .map_err(|e| format!("Erro interno ao listar skins do Rainmeter: {}", e))?
}

#[tauri::command]
pub async fn install_rainmeter_skin(id: String) -> Result<String, String> {
    let spec = RAINMETER_SKINS
        .iter()
        .find(|s| s.id.eq_ignore_ascii_case(id.trim()))
        .ok_or_else(|| format!("Skin não encontrada na lista curada: {}", id))?;

    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            let rainmeter_dir = find_rainmeter_install_dir().ok_or_else(|| {
                "Rainmeter não está instalado. Clique em 'Instalar Rainmeter via WinGet' primeiro."
                    .to_string()
            })?;

            let dl_dir = data_dir()?.join("downloads");
            if !dl_dir.exists() {
                fs::create_dir_all(&dl_dir)
                    .map_err(|e| format!("Falha ao criar pasta de downloads: {}", e))?;
            }
            let dest = dl_dir.join(format!("{}.rmskin", spec.id));
            let dest_str = dest.to_string_lossy().to_string();

            let mut curl = Command::new("curl.exe");
            curl.args([
                "-fsSL",
                "--retry",
                "2",
                "--max-time",
                "60",
                "-o",
                &dest_str,
                spec.download_url,
            ]);
            curl.creation_flags(CREATE_NO_WINDOW);
            let output = curl
                .output()
                .map_err(|e| format!("Falha ao executar curl.exe para baixar a skin: {}", e))?;
            if !output.status.success() {
                let err = decode_windows_cmd_output(&output.stderr);
                return Err(format!(
                    "Falha ao baixar {}.rmskin: {}",
                    spec.id,
                    if err.trim().is_empty() {
                        "verifique sua conexão com a internet."
                    } else {
                        err.trim()
                    }
                ));
            }

            let mut header = [0u8; 4];
            let read_count = fs::File::open(&dest)
                .and_then(|mut f| f.read(&mut header))
                .map_err(|e| format!("Falha ao validar arquivo baixado: {}", e))?;
            if !is_valid_zip_header(&header[..read_count]) {
                let _ = fs::remove_file(&dest);
                return Err(format!(
                    "O arquivo baixado para {} não é um pacote .rmskin válido.",
                    spec.name
                ));
            }

            let installer = rainmeter_dir.join("SkinInstaller.exe");
            if !installer.exists() {
                return Err(format!(
                    "SkinInstaller.exe não encontrado em '{}'.",
                    rainmeter_dir.display()
                ));
            }

            Command::new(&installer)
                .arg(&dest)
                .spawn()
                .map_err(|e| format!("Falha ao abrir instalador de skin: {}", e))?;

            let _ = append_history(
                "personalization",
                &format!("Rainmeter: {} baixada", spec.name),
                "Instalador oficial (.rmskin) aberto no Rainmeter",
                false,
                None,
                None,
                None,
            );

            Ok(format!(
                "Skin {} baixada! Clique em 'Install' na janela do Rainmeter para concluir.",
                spec.name
            ))
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = spec;
            Err("Disponível apenas no Windows.".to_string())
        }
    })
    .await
    .map_err(|e| format!("Erro interno ao instalar skin do Rainmeter: {}", e))?
}

#[tauri::command]
pub async fn translate_mond_ptbr() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| {
        #[cfg(target_os = "windows")]
        {
            let skins_dir = resolve_rainmeter_skins_dir()
                .ok_or_else(|| "Não foi possível localizar a pasta Documentos\\Rainmeter\\Skins.".to_string())?;
            let resources_dir = skins_dir.join("Mond").join("@Resources");
            let vars_path = resources_dir.join("Variables.inc");
            if !vars_path.exists() {
                return Err(
                    "A skin Mond ainda não está instalada. Baixe e instale o Mond primeiro.".to_string(),
                );
            }

            let lang_dir = resources_dir.join("Language");
            if !lang_dir.exists() {
                fs::create_dir_all(&lang_dir)
                    .map_err(|e| format!("Falha ao criar pasta Language do Mond: {}", e))?;
            }

            // Nomes ASCII-safe sem cedilha/acento para a fonte Anurati.otf não perder letras.
            let ptbr_content = concat!(
                "[Variables]\r\n",
                "\r\n",
                "Date=\"Sunday\":\"Domingo\",\"Monday\":\"Segunda\",\"Tuesday\":\"Terca\",\"Wednesday\":\"Quarta\",\"Thursday\":\"Quinta\",\"Friday\":\"Sexta\",\"Saturday\":\"Sabado\",\"January\":\"Janeiro\",\"February\":\"Fevereiro\",\"March\":\"Marco\",\"April\":\"Abril\",\"May\":\"Maio\",\"June\":\"Junho\",\"July\":\"Julho\",\"August\":\"Agosto\",\"September\":\"Setembro\",\"October\":\"Outubro\",\"November\":\"Novembro\",\"December\":\"Dezembro\"\r\n",
                "\r\n",
                "Conditions=\"Thunderstorms\":\"Tempestade\",\"Windy Rain\":\"Chuva com Vento\",\"Partly Cloudy\":\"Parc. Nublado\",\"Mostly Cloudy\":\"Muito Nublado\",\"Cloudy\":\"Nublado\",\"Clear\":\"Limpo\",\"Sunny\":\"Ensolarado\",\"Fair\":\"Ameno\",\"Mostly Clear\":\"Quase Limpo\",\"Mostly Sunny\":\"Pred. Sol\",\"Light Rain\":\"Chuva Leve\",\"Heavy Rain\":\"Chuva Forte\",\"Showers\":\"Pancadas\",\"Scattered Showers\":\"Pancadas Isoladas\",\"Rain\":\"Chuva\",\"Fog\":\"Nevoa\",\"Mist\":\"Neblina\",\"Windy\":\"Ventando\",\"Hot\":\"Quente\"\r\n",
                "\r\n",
                "Recycle Bin=Lixeira\r\n",
                "\r\n",
                "Files=Arquivos\r\n",
                "\r\n",
                "Size=Tamanho\r\n"
            );

            fs::write(lang_dir.join("Portuguese.inc"), ptbr_content)
                .map_err(|e| format!("Falha ao gravar Portuguese.inc: {}", e))?;

            let backup_vars = resources_dir.join("Variables.inc.settup.bak");
            if !backup_vars.exists() {
                let _ = fs::copy(&vars_path, &backup_vars);
            }

            let raw_vars = fs::read_to_string(&vars_path)
                .map_err(|e| format!("Falha ao ler Variables.inc do Mond: {}", e))?;
            let patched = patch_mond_variables_language(&raw_vars, "Portuguese");
            fs::write(&vars_path, patched)
                .map_err(|e| format!("Falha ao atualizar Variables.inc do Mond: {}", e))?;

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
                "Rainmeter: Mond traduzido para PT-BR",
                "Arquivo Portuguese.inc criado e aplicado (backup Variables.inc.settup.bak)",
                false,
                None,
                None,
                None,
            );

            Ok("Mond traduzido para Português! O Rainmeter foi atualizado automaticamente.".to_string())
        }
        #[cfg(not(target_os = "windows"))]
        {
            Err("Disponível apenas no Windows.".to_string())
        }
    })
    .await
    .map_err(|e| format!("Erro interno ao traduzir Mond: {}", e))?
}

const MOND_PTBR_CONTENT: &str = concat!(
    "[Variables]\r\n",
    "\r\n",
    "Date=\"Sunday\":\"Domingo\",\"Monday\":\"Segunda\",\"Tuesday\":\"Terca\",\"Wednesday\":\"Quarta\",\"Thursday\":\"Quinta\",\"Friday\":\"Sexta\",\"Saturday\":\"Sabado\",\"January\":\"Janeiro\",\"February\":\"Fevereiro\",\"March\":\"Marco\",\"April\":\"Abril\",\"May\":\"Maio\",\"June\":\"Junho\",\"July\":\"Julho\",\"August\":\"Agosto\",\"September\":\"Setembro\",\"October\":\"Outubro\",\"November\":\"Novembro\",\"December\":\"Dezembro\"\r\n",
    "\r\n",
    "Conditions=\"Thunderstorms\":\"Tempestade\",\"Windy Rain\":\"Chuva com Vento\",\"Partly Cloudy\":\"Parc. Nublado\",\"Mostly Cloudy\":\"Muito Nublado\",\"Cloudy\":\"Nublado\",\"Clear\":\"Limpo\",\"Sunny\":\"Ensolarado\",\"Fair\":\"Ameno\",\"Mostly Clear\":\"Quase Limpo\",\"Mostly Sunny\":\"Pred. Sol\",\"Light Rain\":\"Chuva Leve\",\"Heavy Rain\":\"Chuva Forte\",\"Showers\":\"Pancadas\",\"Scattered Showers\":\"Pancadas Isoladas\",\"Rain\":\"Chuva\",\"Fog\":\"Nevoa\",\"Mist\":\"Neblina\",\"Windy\":\"Ventando\",\"Hot\":\"Quente\"\r\n",
    "\r\n",
    "Recycle Bin=Lixeira\r\n",
    "\r\n",
    "Files=Arquivos\r\n",
    "\r\n",
    "Size=Tamanho\r\n"
);

#[derive(Debug, Clone, Serialize)]
pub struct RainmeterInstalledConfig {
    pub config_name: String,
    pub ini_file: String,
    pub pack: String,
    pub label: String,
    pub active: bool,
}

#[derive(Debug, Clone, Serialize, Deserialize)]
pub struct MondSettings {
    pub language: String,         // "Portuguese" | "English"
    pub use_24h: bool,
    pub text_color_hex: String,   // "#RRGGBB"
    pub button_color_hex: String, // "#RRGGBB"
    pub scale: f32,               // 0.6..=2.0
}

#[derive(Debug, Clone, Serialize)]
pub struct RainmeterControlState {
    pub rainmeter_installed: bool,
    pub rainmeter_running: bool,
    pub configs: Vec<RainmeterInstalledConfig>,
    pub mond_installed: bool,
    pub mond_settings: Option<MondSettings>,
}

pub fn parse_rainmeter_active_configs(ini_content: &str) -> HashSet<String> {
    let mut active = HashSet::new();
    let mut current_section: Option<String> = None;

    for raw in ini_content.lines() {
        let line = raw.trim();
        if line.is_empty() || line.starts_with(';') {
            continue;
        }
        if line.starts_with('[') && line.ends_with(']') {
            let sec = line[1..line.len() - 1].trim();
            if sec.eq_ignore_ascii_case("Rainmeter") || sec.eq_ignore_ascii_case("TrayMeasure") {
                current_section = None;
            } else {
                current_section = Some(sec.to_ascii_lowercase());
            }
            continue;
        }
        if let Some(ref sec) = current_section {
            if let Some((k, v)) = line.split_once('=') {
                if k.trim().eq_ignore_ascii_case("Active") {
                    if let Ok(num) = v.trim().parse::<u32>() {
                        if num > 0 {
                            active.insert(sec.clone());
                        }
                    }
                }
            }
        }
    }
    active
}

pub fn patch_ini_key(content: &str, key: &str, value: &str) -> String {
    let eol = if content.contains("\r\n") {
        "\r\n"
    } else {
        "\n"
    };
    let key_lower = key.to_ascii_lowercase();
    let mut found = false;
    let mut out_lines: Vec<String> = Vec::new();

    for line in content.lines() {
        let trimmed = line.trim();
        if let Some((k, _)) = trimmed.split_once('=') {
            if k.trim().eq_ignore_ascii_case(&key_lower) && !found {
                out_lines.push(format!("{}={}", key, value));
                found = true;
                continue;
            }
        }
        out_lines.push(line.to_string());
    }

    if !found {
        if let Some(pos) = out_lines
            .iter()
            .position(|l| l.trim().eq_ignore_ascii_case("[variables]"))
        {
            out_lines.insert(pos + 1, format!("{}={}", key, value));
        } else {
            out_lines.push("[Variables]".to_string());
            out_lines.push(format!("{}={}", key, value));
        }
    }

    let mut result = out_lines.join(eol);
    if content.ends_with('\n') {
        result.push_str(eol);
    }
    result
}

pub fn hex_to_rgb_csv(hex: &str) -> Option<String> {
    let (r, g, b) = parse_hex_rgb(hex)?;
    Some(format!("{},{},{}", r, g, b))
}

pub fn rgb_csv_to_hex(csv: &str) -> Option<String> {
    let parts: Vec<&str> = csv.split(',').map(str::trim).collect();
    if parts.len() < 3 {
        return None;
    }
    let r = parts[0].parse::<u8>().ok()?;
    let g = parts[1].parse::<u8>().ok()?;
    let b = parts[2].parse::<u8>().ok()?;
    Some(format!("#{:02x}{:02x}{:02x}", r, g, b))
}

pub fn is_safe_rainmeter_subpath(s: &str) -> bool {
    let trimmed = s.trim();
    !trimmed.is_empty()
        && !trimmed.contains("..")
        && !trimmed.contains(':')
        && !trimmed.starts_with('/')
        && !trimmed.starts_with('\\')
}

pub(crate) fn read_ini_value(content: &str, key: &str) -> Option<String> {
    for line in content.lines() {
        let trimmed = line.trim();
        if trimmed.is_empty() || trimmed.starts_with(';') || trimmed.starts_with('[') {
            continue;
        }
        if let Some((k, v)) = trimmed.split_once('=') {
            if k.trim().eq_ignore_ascii_case(key) {
                return Some(v.trim().to_string());
            }
        }
    }
    None
}

#[cfg(target_os = "windows")]
pub(crate) fn is_rainmeter_process_running() -> bool {
    let mut cmd = Command::new("tasklist");
    cmd.args(["/FI", "IMAGENAME eq Rainmeter.exe", "/NH"]);
    cmd.creation_flags(CREATE_NO_WINDOW);
    cmd.output()
        .map(|o| {
            let txt = String::from_utf8_lossy(&o.stdout);
            txt.to_ascii_lowercase().contains("rainmeter.exe")
        })
        .unwrap_or(false)
}

#[cfg(not(target_os = "windows"))]
pub(crate) fn is_rainmeter_process_running() -> bool {
    false
}

pub(crate) fn resolve_rainmeter_ini_path() -> Option<PathBuf> {
    std::env::var_os("APPDATA").map(|p| PathBuf::from(p).join("Rainmeter").join("Rainmeter.ini"))
}

pub(crate) fn scan_rainmeter_configs_rec(
    root: &Path,
    dir: &Path,
    depth: usize,
    active_set: &HashSet<String>,
    out: &mut Vec<RainmeterInstalledConfig>,
) {
    if depth > 3 || out.len() >= 120 {
        return;
    }
    let Ok(entries) = fs::read_dir(dir) else {
        return;
    };
    for entry in entries.flatten() {
        if out.len() >= 120 {
            break;
        }
        let path = entry.path();
        let name = entry.file_name().to_string_lossy().to_string();
        if path.is_dir() {
            if name.starts_with('@') || name.starts_with('.') {
                continue;
            }
            scan_rainmeter_configs_rec(root, &path, depth + 1, active_set, out);
        } else if path.is_file()
            && path
                .extension()
                .and_then(|e| e.to_str())
                .map(|e| e.eq_ignore_ascii_case("ini"))
                .unwrap_or(false)
        {
            if let Ok(rel_dir) = dir.strip_prefix(root) {
                let rel_str = rel_dir.to_string_lossy().replace('/', "\\");
                if rel_str.is_empty() {
                    continue;
                }
                let pack = rel_str
                    .split('\\')
                    .next()
                    .unwrap_or(&rel_str)
                    .to_string();
                let stem = path
                    .file_stem()
                    .and_then(|s| s.to_str())
                    .unwrap_or(&name)
                    .to_string();
                let active = active_set.contains(&rel_str.to_ascii_lowercase());
                out.push(RainmeterInstalledConfig {
                    config_name: rel_str,
                    ini_file: name,
                    pack,
                    label: stem,
                    active,
                });
            }
        }
    }
}

fn read_mond_settings(skins_dir: &Path) -> Option<MondSettings> {
    let vars_path = skins_dir.join("Mond").join("@Resources").join("Variables.inc");
    if !vars_path.exists() {
        return None;
    }
    let vars_raw = fs::read_to_string(&vars_path).ok()?;
    let language = read_ini_value(&vars_raw, "Language")
        .filter(|l| l.eq_ignore_ascii_case("Portuguese"))
        .map(|_| "Portuguese".to_string())
        .unwrap_or_else(|| "English".to_string());
    let use_24h = read_ini_value(&vars_raw, "Format")
        .map(|f| f.eq_ignore_ascii_case("H"))
        .unwrap_or(true);
    let text_color_hex = read_ini_value(&vars_raw, "TextColor")
        .and_then(|c| rgb_csv_to_hex(&c))
        .unwrap_or_else(|| "#ffffff".to_string());
    let button_color_hex = read_ini_value(&vars_raw, "ButtonColor")
        .and_then(|c| rgb_csv_to_hex(&c))
        .unwrap_or_else(|| "#fa7e00".to_string());

    let clock_path = skins_dir.join("Mond").join("Clock").join("Clock.ini");
    let scale = fs::read_to_string(&clock_path)
        .ok()
        .and_then(|raw| read_ini_value(&raw, "Scale"))
        .and_then(|s| s.parse::<f32>().ok())
        .map(|s| s.clamp(0.6, 2.0))
        .unwrap_or(1.0);

    Some(MondSettings {
        language,
        use_24h,
        text_color_hex,
        button_color_hex,
        scale,
    })
}

pub fn get_rainmeter_control_state_blocking() -> Result<RainmeterControlState, String> {
    let rainmeter_installed = find_rainmeter_install_dir().is_some();
    let rainmeter_running = rainmeter_installed && is_rainmeter_process_running();

    let active_set = resolve_rainmeter_ini_path()
        .and_then(|p| fs::read_to_string(p).ok())
        .map(|raw| parse_rainmeter_active_configs(&raw))
        .unwrap_or_default();

    let skins_dir = resolve_rainmeter_skins_dir();
    let mut configs = Vec::new();
    let mut mond_settings = None;
    let mut mond_installed = false;

    if let Some(ref dir) = skins_dir {
        if dir.exists() {
            scan_rainmeter_configs_rec(dir, dir, 0, &active_set, &mut configs);
            configs.sort_by(|a, b| a.pack.cmp(&b.pack).then_with(|| a.label.cmp(&b.label)));
        }
        mond_settings = read_mond_settings(dir);
        mond_installed = mond_settings.is_some();
    }

    Ok(RainmeterControlState {
        rainmeter_installed,
        rainmeter_running,
        configs,
        mond_installed,
        mond_settings,
    })
}

#[tauri::command]
pub async fn get_rainmeter_control_state() -> Result<RainmeterControlState, String> {
    tauri::async_runtime::spawn_blocking(get_rainmeter_control_state_blocking)
        .await
        .map_err(|e| format!("Erro interno ao consultar controle do Rainmeter: {}", e))?
}

#[tauri::command]
pub async fn toggle_rainmeter_skin_config(
    config_name: String,
    ini_file: String,
    active: bool,
) -> Result<RainmeterControlState, String> {
    if !is_safe_rainmeter_subpath(&config_name) || !is_safe_rainmeter_subpath(&ini_file) {
        return Err("Caminho de skin inválido.".to_string());
    }

    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            let rm_dir = find_rainmeter_install_dir()
                .ok_or_else(|| "Rainmeter não está instalado.".to_string())?;
            let skins_dir = resolve_rainmeter_skins_dir()
                .ok_or_else(|| "Pasta de skins do Rainmeter não encontrada.".to_string())?;
            let target_file = skins_dir.join(&config_name).join(&ini_file);
            if !target_file.exists() {
                return Err(format!("Arquivo de skin não encontrado: {}", target_file.display()));
            }

            let exe = rm_dir.join("Rainmeter.exe");
            let mut cmd = Command::new(&exe);
            if active {
                cmd.args(["!ActivateConfig", &config_name, &ini_file]);
            } else {
                cmd.args(["!DeactivateConfig", &config_name]);
            }
            cmd.creation_flags(CREATE_NO_WINDOW);
            let _ = cmd
                .spawn()
                .map_err(|e| format!("Falha ao enviar comando ao Rainmeter: {}", e))?;

            std::thread::sleep(std::time::Duration::from_millis(350));
            get_rainmeter_control_state_blocking()
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = (config_name, ini_file, active);
            Err("Disponível apenas no Windows.".to_string())
        }
    })
    .await
    .map_err(|e| format!("Erro interno ao alternar skin do Rainmeter: {}", e))?
}

#[tauri::command]
pub async fn save_mond_settings(settings: MondSettings) -> Result<RainmeterControlState, String> {
    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            let skins_dir = resolve_rainmeter_skins_dir()
                .ok_or_else(|| "Pasta Documentos\\Rainmeter\\Skins não encontrada.".to_string())?;
            let resources_dir = skins_dir.join("Mond").join("@Resources");
            let vars_path = resources_dir.join("Variables.inc");
            if !vars_path.exists() {
                return Err("A skin Mond ainda não está instalada.".to_string());
            }

            let backup_vars = resources_dir.join("Variables.inc.settup.bak");
            if !backup_vars.exists() {
                let _ = fs::copy(&vars_path, &backup_vars);
            }

            let lang = if settings.language.eq_ignore_ascii_case("Portuguese") {
                let lang_dir = resources_dir.join("Language");
                let _ = fs::create_dir_all(&lang_dir);
                fs::write(lang_dir.join("Portuguese.inc"), MOND_PTBR_CONTENT)
                    .map_err(|e| format!("Falha ao gravar Portuguese.inc: {}", e))?;
                "Portuguese"
            } else {
                "English"
            };

            let mut vars_raw = fs::read_to_string(&vars_path)
                .map_err(|e| format!("Falha ao ler Variables.inc do Mond: {}", e))?;
            vars_raw = patch_ini_key(&vars_raw, "Language", lang);
            vars_raw = patch_ini_key(&vars_raw, "Format", if settings.use_24h { "H" } else { "I" });
            vars_raw = patch_ini_key(&vars_raw, "Hidden", if settings.use_24h { "0" } else { "1" });
            vars_raw = patch_ini_key(&vars_raw, "Hidden2", if settings.use_24h { "1" } else { "0" });
            if let Some(csv) = hex_to_rgb_csv(&settings.text_color_hex) {
                vars_raw = patch_ini_key(&vars_raw, "TextColor", &csv);
            }
            if let Some(csv) = hex_to_rgb_csv(&settings.button_color_hex) {
                vars_raw = patch_ini_key(&vars_raw, "ButtonColor", &csv);
            }
            fs::write(&vars_path, vars_raw)
                .map_err(|e| format!("Falha ao salvar Variables.inc: {}", e))?;

            let clock_path = skins_dir.join("Mond").join("Clock").join("Clock.ini");
            if clock_path.exists() {
                let backup_clock = skins_dir.join("Mond").join("Clock").join("Clock.ini.settup.bak");
                if !backup_clock.exists() {
                    let _ = fs::copy(&clock_path, &backup_clock);
                }
                let scale_clamped = if settings.scale.is_finite() {
                    settings.scale.clamp(0.6, 2.0)
                } else {
                    1.0
                };
                if let Ok(clock_raw) = fs::read_to_string(&clock_path) {
                    let patched_clock = patch_ini_key(&clock_raw, "Scale", &format!("{:.2}", scale_clamped));
                    let _ = fs::write(&clock_path, patched_clock);
                }
            }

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
                "Rainmeter: Configurações do Mond salvas",
                &format!(
                    "Idioma: {} • Formato: {} • Escala: {:.2}x",
                    if lang == "Portuguese" { "PT-BR" } else { "EN" },
                    if settings.use_24h { "24h" } else { "12h" },
                    settings.scale.clamp(0.6, 2.0)
                ),
                false,
                None,
                None,
                None,
            );

            std::thread::sleep(std::time::Duration::from_millis(250));
            get_rainmeter_control_state_blocking()
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = settings;
            Err("Disponível apenas no Windows.".to_string())
        }
    })
    .await
    .map_err(|e| format!("Erro interno ao salvar configurações do Mond: {}", e))?
}

#[tauri::command]
pub async fn run_rainmeter_bang(action: String) -> Result<String, String> {
    let bang = match action.trim() {
        "refresh" => "!RefreshApp",
        "manage" => "!Manage",
        "quit" => "!Quit",
        _ => return Err("Ação do Rainmeter não permitida.".to_string()),
    };

    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            let rm_dir = find_rainmeter_install_dir()
                .ok_or_else(|| "Rainmeter não está instalado neste computador.".to_string())?;
            let exe = rm_dir.join("Rainmeter.exe");
            let mut cmd = Command::new(exe);
            cmd.arg(bang);
            cmd.creation_flags(CREATE_NO_WINDOW);
            cmd.spawn()
                .map_err(|e| format!("Falha ao executar ação no Rainmeter: {}", e))?;
            Ok(match bang {
                "!RefreshApp" => "Skins do Rainmeter recarregadas!",
                "!Manage" => "Gerenciador do Rainmeter aberto.",
                _ => "Rainmeter encerrado.",
            }
            .to_string())
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = bang;
            Err("Disponível apenas no Windows.".to_string())
        }
    })
    .await
    .map_err(|e| format!("Erro interno ao controlar Rainmeter: {}", e))?
}

#[tauri::command]
pub async fn launch_rainmeter() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| {
        #[cfg(target_os = "windows")]
        {
            let dir = find_rainmeter_install_dir()
                .ok_or_else(|| "Rainmeter não está instalado neste computador.".to_string())?;
            Command::new(dir.join("Rainmeter.exe"))
                .spawn()
                .map_err(|e| format!("Falha ao iniciar o Rainmeter: {}", e))?;
            Ok("Rainmeter iniciado.".to_string())
        }
        #[cfg(not(target_os = "windows"))]
        {
            Err("Disponível apenas no Windows.".to_string())
        }
    })
    .await
    .map_err(|e| format!("Erro interno ao abrir Rainmeter: {}", e))?
}

// =========================================================================
// Helpers & Comandos — Mods Curados do Windhawk
// =========================================================================

pub fn find_windhawk_exe() -> Option<PathBuf> {
    #[cfg(target_os = "windows")]
    {
        let mut candidates = vec![
            PathBuf::from(r"C:\Program Files\Windhawk\windhawk.exe"),
            PathBuf::from(r"C:\Program Files (x86)\Windhawk\windhawk.exe"),
        ];
        if let Ok(local) = std::env::var("LOCALAPPDATA") {
            candidates.push(PathBuf::from(local).join("Programs").join("Windhawk").join("windhawk.exe"));
        }
        candidates.into_iter().find(|p| p.exists())
    }
    #[cfg(not(target_os = "windows"))]
    {
        None
    }
}

pub fn windhawk_curated_lookup(
    id: &str,
) -> Option<(&'static str, &'static str, &'static str, &'static str)> {
    WINDHAWK_MODS
        .iter()
        .find(|s| s.id.eq_ignore_ascii_case(id.trim()))
        .map(|s| (s.name, s.category, s.author, s.description))
}

pub fn is_valid_windhawk_mod_id(id: &str) -> bool {
    let trimmed = id.trim();
    !trimmed.is_empty()
        && trimmed.len() <= 80
        && trimmed
            .chars()
            .all(|c| c.is_ascii_alphanumeric() || c == '-' || c == '_')
}

fn is_windhawk_mod_installed(id: &str) -> bool {
    #[cfg(target_os = "windows")]
    {
        use winreg::enums::{HKEY_LOCAL_MACHINE, KEY_READ, KEY_WOW64_64KEY};
        use winreg::RegKey;

        let hklm = RegKey::predef(HKEY_LOCAL_MACHINE);
        let reg_path = format!(r"SOFTWARE\Windhawk\Engine\Mods\{}", id);
        if let Ok(key) = hklm.open_subkey_with_flags(&reg_path, KEY_READ | KEY_WOW64_64KEY) {
            if let Ok(lib) = key.get_value::<String, _>("LibraryFileName") {
                if !lib.trim().is_empty() {
                    return true;
                }
            }
        }
    }

    let base = PathBuf::from(r"C:\ProgramData\Windhawk");
    let source = base.join("ModsSource").join(format!("{}.wh.cpp", id));
    let dll = base.join("Engine").join("Mods").join(format!("{}.dll", id));
    let dll64 = base
        .join("Engine")
        .join("Mods")
        .join("64")
        .join(format!("{}.dll", id));
    source.exists() || dll.exists() || dll64.exists()
}

#[cfg(target_os = "windows")]
fn has_windhawk_uri_scheme() -> bool {
    use winreg::enums::{HKEY_CLASSES_ROOT, HKEY_CURRENT_USER, KEY_READ};
    use winreg::RegKey;

    let hkcu_ok = RegKey::predef(HKEY_CURRENT_USER)
        .open_subkey_with_flags(r"SOFTWARE\Classes\windhawk", KEY_READ)
        .is_ok();
    if hkcu_ok {
        return true;
    }

    RegKey::predef(HKEY_CLASSES_ROOT)
        .open_subkey_with_flags("windhawk", KEY_READ)
        .is_ok()
}

pub fn list_windhawk_mods_blocking() -> Result<WindhawkCatalogState, String> {
    let windhawk_installed = find_windhawk_exe().is_some();
    let mods = WINDHAWK_MODS
        .iter()
        .map(|spec| WindhawkModItem {
            id: spec.id.to_string(),
            name: spec.name.to_string(),
            category: spec.category.to_string(),
            author: spec.author.to_string(),
            description: spec.description.to_string(),
            recommended: spec.recommended,
            web_url: format!("https://windhawk.net/mods/{}", spec.id),
            installed: is_windhawk_mod_installed(spec.id),
        })
        .collect();
    Ok(WindhawkCatalogState {
        windhawk_installed,
        mods,
    })
}

#[tauri::command]
pub async fn list_windhawk_mods() -> Result<WindhawkCatalogState, String> {
    tauri::async_runtime::spawn_blocking(list_windhawk_mods_blocking)
        .await
        .map_err(|e| format!("Erro interno ao listar mods do Windhawk: {}", e))?
}

#[tauri::command]
pub async fn open_windhawk_mod(id: String) -> Result<String, String> {
    let mod_id = id.trim().to_string();
    if !is_valid_windhawk_mod_id(&mod_id) {
        return Err(format!("ID de mod do Windhawk inválido: {}", id));
    }
    let display_name = windhawk_curated_lookup(&mod_id)
        .map(|(name, _, _, _)| name.to_string())
        .unwrap_or_else(|| mod_id.clone());

    tauri::async_runtime::spawn_blocking(move || {
        #[cfg(target_os = "windows")]
        {
            if has_windhawk_uri_scheme() {
                let uri = format!("windhawk://mods/{}", mod_id);
                let mut cmd = Command::new("cmd");
                cmd.args(["/C", "start", "", &uri]);
                cmd.creation_flags(CREATE_NO_WINDOW);
                cmd.spawn()
                    .map_err(|e| format!("Falha ao abrir link do Windhawk: {}", e))?;
                return Ok(format!(
                    "Abrindo {} diretamente no Windhawk...",
                    display_name
                ));
            }

            if let Some(exe) = find_windhawk_exe() {
                Command::new(exe)
                    .spawn()
                    .map_err(|e| format!("Falha ao iniciar o Windhawk: {}", e))?;
                return Ok(format!(
                    "Windhawk aberto! Clique em 'Explore' e cole o ID '{}'.",
                    mod_id
                ));
            }

            Err("Windhawk não está instalado. Instale-o pela aba 'Hub de Apps' (via WinGet) primeiro.".to_string())
        }
        #[cfg(not(target_os = "windows"))]
        {
            let _ = (mod_id, display_name);
            Err("Disponível apenas no Windows.".to_string())
        }
    })
    .await
    .map_err(|e| format!("Erro interno ao abrir mod do Windhawk: {}", e))?
}

#[tauri::command]
pub async fn launch_windhawk() -> Result<String, String> {
    tauri::async_runtime::spawn_blocking(|| {
        #[cfg(target_os = "windows")]
        {
            let exe = find_windhawk_exe()
                .ok_or_else(|| "Windhawk não está instalado neste computador.".to_string())?;
            Command::new(exe)
                .spawn()
                .map_err(|e| format!("Falha ao iniciar o Windhawk: {}", e))?;
            Ok("Windhawk iniciado.".to_string())
        }
        #[cfg(not(target_os = "windows"))]
        {
            Err("Disponível apenas no Windows.".to_string())
        }
    })
    .await
    .map_err(|e| format!("Erro interno ao abrir Windhawk: {}", e))?
}

#[cfg(test)]
mod tests {
    use super::{
        decode_stuck_rects_autohide, dwm_abgr_to_hex, hex_to_rgb_csv,
        is_hub_id_in_winget_list, is_safe_rainmeter_subpath, is_valid_zip_header,
        parse_hex_rgb, parse_rainmeter_active_configs, patch_ini_key,
        patch_mond_variables_language, patch_stuck_rects_autohide, rgb_csv_to_hex,
        rgb_to_dwm_abgr, HUB_WHITELIST, RAINMETER_SKINS, WINDHAWK_MODS,
    };

    #[test]
    fn parses_hex_colors_and_roundtrips_dwm_abgr() {
        let rgb = parse_hex_rgb("#e5a93c").expect("valid hex");
        assert_eq!(rgb, (0xe5, 0xa9, 0x3c));
        let abgr = rgb_to_dwm_abgr(rgb.0, rgb.1, rgb.2);
        assert_eq!(abgr, 0xFF3C_A9E5);
        assert_eq!(dwm_abgr_to_hex(abgr), "#e5a93c");

        assert_eq!(parse_hex_rgb("c9384a"), Some((0xc9, 0x38, 0x4a)));
        assert_eq!(parse_hex_rgb("#xyz"), None);
        assert_eq!(parse_hex_rgb("#12345"), None);
    }

    #[test]
    fn patches_and_decodes_stuck_rects_autohide_byte() {
        let base = vec![0x30u8, 0, 0, 0, 0xfe, 0xff, 0xff, 0xff, 0x02, 0, 0, 0];
        assert!(!decode_stuck_rects_autohide(&base));

        let enabled = patch_stuck_rects_autohide(&base, true).expect("patch on");
        assert_eq!(enabled[8], 0x03);
        assert!(decode_stuck_rects_autohide(&enabled));

        let disabled = patch_stuck_rects_autohide(&enabled, false).expect("patch off");
        assert_eq!(disabled[8], 0x02);
        assert!(!decode_stuck_rects_autohide(&disabled));

        assert!(patch_stuck_rects_autohide(&[0, 1, 2], true).is_none());
    }

    #[test]
    fn matches_hub_ids_in_winget_list_case_insensitively() {
        let sample = "Name           Id                           Version Source\n----------------------------------------------------------\nTranslucentTB  CharlesMilette.TranslucentTB 2026.4  winget\nWindhawk       ramensoftware.windhawk       1.7.3   winget\n";
        assert!(is_hub_id_in_winget_list(sample, "CharlesMilette.TranslucentTB"));
        assert!(is_hub_id_in_winget_list(sample, "RamenSoftware.Windhawk"));
        assert!(!is_hub_id_in_winget_list(sample, "Nilesoft.Shell"));
        assert_eq!(HUB_WHITELIST.len(), 6);
        assert!(HUB_WHITELIST
            .iter()
            .all(|spec| spec.github_url.starts_with("https://")));
    }

    #[test]
    fn validates_zip_header_and_catalogs() {
        assert!(is_valid_zip_header(&[b'P', b'K', 0x03, 0x04]));
        assert!(!is_valid_zip_header(b"<!DOCTYPE html>"));
        assert!(!is_valid_zip_header(&[b'P']));

        assert_eq!(RAINMETER_SKINS.len(), 8);
        assert!(RAINMETER_SKINS
            .iter()
            .all(|s| s.download_url.starts_with("https://") && s.source_url.starts_with("https://")));

        assert_eq!(WINDHAWK_MODS.len(), 8);
        assert!(WINDHAWK_MODS.iter().all(|m| !m.id.is_empty()));
    }

    #[test]
    fn patches_mond_variables_language_cleanly() {
        let sample = "[Variables]\r\n\r\nLanguage=English\r\nLocation=SPXX0050\r\n";
        let updated = patch_mond_variables_language(sample, "Portuguese");
        assert!(updated.contains("Language=Portuguese\r\n"));
        assert!(updated.contains("Location=SPXX0050\r\n"));
        assert!(!updated.contains("Language=English"));

        let missing = "[Variables]\nLocation=BRXX0043\n";
        let inserted = patch_mond_variables_language(missing, "Portuguese");
        assert!(inserted.contains("[Variables]\nLanguage=Portuguese\nLocation=BRXX0043\n"));
    }

    #[test]
    fn parses_rainmeter_active_configs_from_ini() {
        let ini = "[Rainmeter]\r\nLogging=0\r\n[Mond\\Clock]\r\nActive=1\r\nWindowX=100\r\n[Mond\\Player]\r\nActive=0\r\n[Cleartext]\r\nActive=2\r\n";
        let active = parse_rainmeter_active_configs(ini);
        assert!(active.contains("mond\\clock"));
        assert!(active.contains("cleartext"));
        assert!(!active.contains("mond\\player"));
        assert!(!active.contains("rainmeter"));
    }

    #[test]
    fn converts_hex_and_rgb_csv_and_patches_ini_keys() {
        assert_eq!(hex_to_rgb_csv("#e5a93c").as_deref(), Some("229,169,60"));
        assert_eq!(rgb_csv_to_hex("229, 169, 60").as_deref(), Some("#e5a93c"));
        assert_eq!(rgb_csv_to_hex("255,255,255,200").as_deref(), Some("#ffffff"));
        assert_eq!(rgb_csv_to_hex("bad"), None);

        assert!(is_safe_rainmeter_subpath("Mond\\Clock"));
        assert!(!is_safe_rainmeter_subpath("..\\Windows"));
        assert!(!is_safe_rainmeter_subpath("C:\\evil"));

        let patched = patch_ini_key("[Variables]\r\nTextColor=255,255,255\r\n", "TextColor", "229,169,60");
        assert!(patched.contains("TextColor=229,169,60"));
    }
}
