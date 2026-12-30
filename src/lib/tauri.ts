import { invoke } from "@tauri-apps/api/core";

export interface DiskInfo {
  name: string;
  mount_point: string;
  total_bytes: number;
  available_bytes: number;
  file_system: string;
}

export interface SystemOverview {
  is_admin: boolean;
  is_laptop: boolean;
  battery_percent: number | null;
  on_ac_power: boolean | null;
  os_name: string;
  os_version: string;
  hostname: string;
  uptime_seconds: number;
  cpu_name: string;
  cpu_usage_percent: number;
  cpu_cores: number;
  ram_total_bytes: number;
  ram_used_bytes: number;
  disks: DiskInfo[];
}

export interface CleanupCategory {
  id: string;
  name: string;
  description: string;
  path_label: string;
  requires_admin: boolean;
  size_bytes: number;
  file_count: number;
  accessible: boolean;
}

export interface CategoryCleanupResult {
  id: string;
  name: string;
  freed_bytes: number;
  deleted_files: number;
  skipped_files: number;
  error: string | null;
}

export interface CleanupReport {
  total_freed_bytes: number;
  total_deleted_files: number;
  total_skipped_files: number;
  results: CategoryCleanupResult[];
}

export interface StartupItem {
  scope: "user" | "machine" | string;
  name: string;
  command: string;
  enabled: boolean;
  requires_admin: boolean;
  target_missing: boolean;
  resolved_path: string | null;
}

export interface OldFileScanRequest {
  folders: string[];
  min_age_days: number;
  min_size_mb: number;
  installers_only: boolean;
}

export interface OldFileItem {
  path: string;
  name: string;
  folder_id: string;
  folder_label: string;
  relative_path: string;
  size_bytes: number;
  days_since_modified: number;
  modified_at: string;
  extension: string;
  is_installer: boolean;
}

export interface OldFileScanResult {
  files: OldFileItem[];
  total_bytes: number;
  total_count: number;
  truncated: boolean;
}

export interface TrashFilesReport {
  moved_count: number;
  freed_bytes: number;
  failed: string[];
}

export interface TweakItem {
  id: string;
  category: string;
  title: string;
  description: string;
  optimized: boolean;
  requires_admin: boolean;
  requires_reboot: boolean;
}

export interface ProfileApplyResult {
  applied_tweaks: number;
  power_plan_changed_to: string | null;
  is_laptop: boolean;
  message: string;
}

export interface BatteryHealthInfo {
  has_battery: boolean;
  device_name: string | null;
  manufacturer: string | null;
  chemistry: string | null;
  design_capacity_mwh: number | null;
  full_charge_capacity_mwh: number | null;
  cycle_count: number | null;
  health_percent: number | null;
  wear_percent: number | null;
  current_percent: number | null;
  on_ac_power: boolean | null;
}

export interface CommandOutputResult {
  success: boolean;
  title: string;
  output: string;
}

export interface DnsLatencyResult {
  name: string;
  ip: string;
  latency_ms: number | null;
  reachable: boolean;
  fastest: boolean;
}

export interface WingetApp {
  name: string;
  id: string;
  installed_version: string;
  available_version: string;
  source: string;
}

export interface WingetListResult {
  available: boolean;
  winget_version: string | null;
  apps: WingetApp[];
  message: string | null;
}

export interface WingetUpgradeResult {
  id: string;
  success: boolean;
  message: string;
}

export interface XrayFolderItem {
  name: string;
  path: string;
  size_bytes: number;
  file_count: number;
  share_percent: number;
}

export interface XrayFileItem {
  name: string;
  path: string;
  parent_dir: string;
  size_bytes: number;
}

export interface DiskXrayResult {
  scanned_path: string;
  parent_path: string | null;
  total_scanned_bytes: number;
  total_files: number;
  top_folders: XrayFolderItem[];
  top_files: XrayFileItem[];
  skipped_entries: number;
}

export interface AutomationConfig {
  enabled: boolean;
  run_on_app_open: boolean;
  run_on_windows_startup: boolean;
  frequency: "always" | "daily" | "weekly" | string;
  clean_user_temp: boolean;
  clean_shaders_and_thumbs: boolean;
  flush_dns: boolean;
  check_winget_updates: boolean;
  empty_recycle_bin: boolean;
  last_run_at: string | null;
  last_run_trigger: string | null;
  last_run_summary: string | null;
  last_winget_count: number | null;
}

export interface AutomationStatus {
  config: AutomationConfig;
  startup_registered: boolean;
  startup_path_matches_current_exe: boolean;
  current_exe_path: string;
}

export interface AutomationRunResult {
  ran: boolean;
  skipped_reason: string | null;
  trigger: string;
  freed_bytes: number;
  deleted_files: number;
  dns_flushed: boolean;
  winget_updates_count: number | null;
  summary: string;
  status: AutomationStatus;
}

export interface PersonalizationItem {
  id: string;
  category: string;
  title: string;
  description: string;
  enabled: boolean;
  requires_explorer_restart: boolean;
}

export interface AccentPreset {
  id: string;
  name: string;
  hex: string;
}

export interface PersonalizationState {
  items: PersonalizationItem[];
  current_accent_hex: string | null;
  presets: AccentPreset[];
}

export interface HubToolItem {
  id: string;
  name: string;
  category: string;
  description: string;
  impact: string;
  github_url: string;
  installed: boolean;
}

export interface HubActionResult {
  id: string;
  success: boolean;
  installed: boolean;
  message: string;
}

export interface RainmeterSkinItem {
  id: string;
  name: string;
  category: string;
  author: string;
  description: string;
  badge: string;
  source_url: string;
  installed: boolean;
}

export interface RainmeterCatalogState {
  rainmeter_installed: boolean;
  skins_dir: string | null;
  mond_installed: boolean;
  mond_translated_ptbr: boolean;
  skins: RainmeterSkinItem[];
}

export interface RainmeterInstalledConfig {
  config_name: string;
  ini_file: string;
  pack: string;
  label: string;
  active: boolean;
}

export interface MondSettings {
  language: "Portuguese" | "English" | string;
  use_24h: boolean;
  text_color_hex: string;
  button_color_hex: string;
  scale: number;
}

export interface RainmeterControlState {
  rainmeter_installed: boolean;
  rainmeter_running: boolean;
  configs: RainmeterInstalledConfig[];
  mond_installed: boolean;
  mond_settings: MondSettings | null;
}

export interface WindhawkModItem {
  id: string;
  name: string;
  category: string;
  author: string;
  description: string;
  recommended: boolean;
  web_url: string;
  installed: boolean;
}

export interface WindhawkCatalogState {
  windhawk_installed: boolean;
  mods: WindhawkModItem[];
}

export interface WindhawkModSettingEntry {
  key: string;
  value_type: "dword" | "string" | string;
  value: string;
}

export interface WindhawkModPreset {
  id: string;
  label: string;
  description: string;
  settings: WindhawkModSettingEntry[];
}

export interface WindhawkInstalledMod {
  id: string;
  name: string;
  description: string;
  version: string | null;
  author: string | null;
  enabled: boolean;
  is_curated: boolean;
  category: string;
  web_url: string;
  settings: WindhawkModSettingEntry[];
  presets: WindhawkModPreset[];
}

export interface WindhawkControlState {
  windhawk_installed: boolean;
  windhawk_running: boolean;
  version: string | null;
  is_portable: boolean;
  can_write_settings: boolean;
  installed_mods: WindhawkInstalledMod[];
}

export interface RainmeterSkinVar {
  key: string;
  label: string;
  kind: "color" | "number" | "text" | string;
  value: string;
}

export interface RainmeterActivePackVars {
  pack: string;
  file_path: string;
  file_label: string;
  variables: RainmeterSkinVar[];
}

export interface HubRainmeterSummary {
  active_skins: number;
  total_skins: number;
}

export interface HubWindhawkSummary {
  installed_mods: number;
  active_mods: number;
  version: string | null;
}

export interface TranslucentTbLiveState {
  accent: "clear" | "acrylic" | "blur" | "opaque" | "normal" | string;
  show_line: boolean;
  config_path: string | null;
}

export interface NilesoftShellLiveState {
  theme: "dark" | "light" | "modern" | "classic" | "acrylic" | string;
  config_path: string;
  can_reload_directly: boolean;
}

export interface SeelenUiLiveState {
  fancy_toolbar: boolean;
  dock_weg: boolean;
  config_path: string | null;
}

export interface YasbLiveState {
  config_dir: string | null;
  has_config_yaml: boolean;
  has_styles_css: boolean;
}

export interface HubLiveState {
  running_ids: string[];
  rainmeter: HubRainmeterSummary | null;
  windhawk: HubWindhawkSummary | null;
  translucent_tb: TranslucentTbLiveState | null;
  nilesoft_shell: NilesoftShellLiveState | null;
  seelen_ui: SeelenUiLiveState | null;
  yasb: YasbLiveState | null;
}

export interface CustomWallpaperItem {
  id: string;
  name: string;
  path: string;
  kind: "video" | "image" | string;
}

export interface WallpaperConfig {
  enabled: boolean;
  launch_with_app: boolean;
  source_kind: "preset" | "video" | "image" | string;
  preset_id:
    | "sett-arena"
    | "aurora-borealis"
    | "cyber-waves"
    | "deep-starfield"
    | "emerald-matrix"
    | string;
  custom_path: string | null;
  fit_mode: "cover" | "contain" | string;
  muted: boolean;
  volume: number;
  playback_rate: number;
  pause_on_fullscreen: boolean;
  pause_on_battery: boolean;
  minimize_to_tray_on_close: boolean;
  library: CustomWallpaperItem[];
}

export interface WallpaperPlaybackState {
  paused: boolean;
  manual_paused: boolean;
  reason: string | null;
}

export interface WallpaperStatus {
  config: WallpaperConfig;
  playback: WallpaperPlaybackState;
  raised_desktop_detected: boolean;
  desktop_icons_hidden: boolean;
}

export interface GalleryWallpaperItem {
  id: string;
  title: string;
  source: string;
  thumb_url: string;
  full_url: string;
  page_url: string;
  resolution: string;
  width: number;
  height: number;
  file_size: number;
  category: string;
  media_kind: "image" | "video" | string;
}

export interface GallerySearchRequest {
  source: string;
  query: string;
  category: string;
  resolution: string;
  sorting: string;
  page: number;
}

export interface GallerySearchResult {
  items: GalleryWallpaperItem[];
  page: number;
  last_page: number;
  total: number;
  source_label: string;
}

export interface GalleryDownloadRequest {
  id: string;
  title: string;
  full_url: string;
  target_resolution: string;
  action: "save_only" | "apply_windows" | "add_engine";
}

export interface GalleryDownloadResult {
  saved_path: string;
  applied_windows: boolean;
  added_to_library: boolean;
  message: string;
}

export interface PowerPlan {
  guid: string;
  name: string;
  active: boolean;
  is_high_performance: boolean;
  is_power_saver: boolean;
}

export interface RestorePointResult {
  success: boolean;
  message: string;
  description: string;
}

export interface HistoryEntry {
  id: string;
  timestamp: string;
  category: string;
  title: string;
  details: string;
  reversible: boolean;
  revert_kind: string | null;
  revert_target: string | null;
  revert_value: string | null;
}

export const api = {
  getSystemOverview: () => invoke<SystemOverview>("get_system_overview"),
  relaunchAsAdmin: () => invoke<void>("relaunch_as_admin"),
  scanCleanupTargets: () => invoke<CleanupCategory[]>("scan_cleanup_targets"),
  runCleanup: (categoryIds: string[]) =>
    invoke<CleanupReport>("run_cleanup", { categoryIds }),
  scanOldFiles: (request: OldFileScanRequest) =>
    invoke<OldFileScanResult>("scan_old_files", { request }),
  moveFilesToTrash: (paths: string[]) =>
    invoke<TrashFilesReport>("move_files_to_trash", { paths }),
  revealInExplorer: (path: string) =>
    invoke<void>("reveal_in_explorer", { path }),
  scanDiskXray: (targetPath?: string | null) =>
    invoke<DiskXrayResult>("scan_disk_xray", {
      targetPath: targetPath ?? null,
    }),
  openPathInExplorer: (path: string) =>
    invoke<void>("open_path_in_explorer", { path }),
  listStartupItems: () => invoke<StartupItem[]>("list_startup_items"),
  toggleStartupItem: (scope: string, name: string, enabled: boolean) =>
    invoke<StartupItem>("toggle_startup_item", { scope, name, enabled }),
  removeOrphanStartupItem: (scope: string, name: string) =>
    invoke<string>("remove_orphan_startup_item", { scope, name }),
  listTweaks: () => invoke<TweakItem[]>("list_tweaks"),
  applyTweak: (id: string, optimized: boolean) =>
    invoke<TweakItem>("apply_tweak", { id, optimized }),
  restoreAllTweaks: () => invoke<TweakItem[]>("restore_all_tweaks"),
  applyRecommendedProfile: () =>
    invoke<ProfileApplyResult>("apply_recommended_profile"),
  listPowerPlans: () => invoke<PowerPlan[]>("list_power_plans"),
  setPowerPlan: (guid: string) => invoke<PowerPlan[]>("set_power_plan", { guid }),
  createRestorePoint: (description?: string) =>
    invoke<RestorePointResult>("create_restore_point", {
      description: description?.trim() || null,
    }),
  getHistory: () => invoke<HistoryEntry[]>("get_history"),
  revertHistoryEntry: (id: string) =>
    invoke<string>("revert_history_entry", { id }),
  clearHistory: () => invoke<void>("clear_history"),
  getBatteryHealth: () => invoke<BatteryHealthInfo>("get_battery_health"),
  openBatteryReport: () => invoke<string>("open_battery_report"),
  flushDns: () => invoke<CommandOutputResult>("flush_dns"),
  testDnsLatency: () => invoke<DnsLatencyResult[]>("test_dns_latency"),
  runSystemIntegrityCheck: (mode: "dism_check" | "sfc_verify" | "sfc_scan") =>
    invoke<CommandOutputResult>("run_system_integrity_check", { mode }),
  listWingetUpgrades: () => invoke<WingetListResult>("list_winget_upgrades"),
  upgradeWingetApp: (id: string) =>
    invoke<WingetUpgradeResult>("upgrade_winget_app", { id }),
  upgradeAllWingetApps: (ids: string[]) =>
    invoke<WingetUpgradeResult[]>("upgrade_all_winget_apps", { ids }),
  getAutomationStatus: () =>
    invoke<AutomationStatus>("get_automation_status"),
  saveAutomationConfig: (config: AutomationConfig) =>
    invoke<AutomationStatus>("save_automation_config", { config }),
  runAutomationNow: (force: boolean, trigger?: string) =>
    invoke<AutomationRunResult>("run_automation_now", {
      force,
      trigger: trigger ?? "manual",
    }),
  getPersonalizationState: () =>
    invoke<PersonalizationState>("get_personalization_state"),
  applyPersonalizationItem: (id: string, enabled: boolean) =>
    invoke<PersonalizationItem>("apply_personalization_item", { id, enabled }),
  restoreAllPersonalization: () =>
    invoke<PersonalizationState>("restore_all_personalization"),
  setWindowsAccentColor: (hex: string) =>
    invoke<PersonalizationState>("set_windows_accent_color", { hex }),
  restartExplorer: () => invoke<string>("restart_explorer"),
  listCustomizationHub: () => invoke<HubToolItem[]>("list_customization_hub"),
  installHubTool: (id: string) =>
    invoke<HubActionResult>("install_hub_tool", { id }),
  uninstallHubTool: (id: string) =>
    invoke<HubActionResult>("uninstall_hub_tool", { id }),
  listRainmeterSkins: () =>
    invoke<RainmeterCatalogState>("list_rainmeter_skins"),
  installRainmeterSkin: (id: string) =>
    invoke<string>("install_rainmeter_skin", { id }),
  translateMondPtBr: () => invoke<string>("translate_mond_ptbr"),
  launchRainmeter: () => invoke<string>("launch_rainmeter"),
  getRainmeterControlState: () =>
    invoke<RainmeterControlState>("get_rainmeter_control_state"),
  toggleRainmeterSkinConfig: (
    configName: string,
    iniFile: string,
    active: boolean,
  ) =>
    invoke<RainmeterControlState>("toggle_rainmeter_skin_config", {
      configName,
      iniFile,
      active,
    }),
  saveMondSettings: (settings: MondSettings) =>
    invoke<RainmeterControlState>("save_mond_settings", { settings }),
  runRainmeterBang: (action: "refresh" | "manage" | "quit") =>
    invoke<string>("run_rainmeter_bang", { action }),
  listWindhawkMods: () => invoke<WindhawkCatalogState>("list_windhawk_mods"),
  openWindhawkMod: (id: string) => invoke<string>("open_windhawk_mod", { id }),
  launchWindhawk: () => invoke<string>("launch_windhawk"),
  getWindhawkControlState: () =>
    invoke<WindhawkControlState>("get_windhawk_control_state"),
  toggleWindhawkMod: (id: string, enabled: boolean) =>
    invoke<WindhawkControlState>("toggle_windhawk_mod", { id, enabled }),
  saveWindhawkModSettings: (id: string, settings: WindhawkModSettingEntry[]) =>
    invoke<WindhawkControlState>("save_windhawk_mod_settings", {
      id,
      settings,
    }),
  runWindhawkAction: (action: "open" | "restart_tray" | "safe_mode" | "exit") =>
    invoke<string>("run_windhawk_action", { action }),
  getActiveRainmeterPackVars: () =>
    invoke<RainmeterActivePackVars[]>("get_active_rainmeter_pack_vars"),
  saveRainmeterPackVars: (
    pack: string,
    filePath: string,
    updates: RainmeterSkinVar[],
  ) =>
    invoke<RainmeterActivePackVars[]>("save_rainmeter_pack_vars", {
      pack,
      filePath,
      updates,
    }),
  getHubLiveControls: () => invoke<HubLiveState>("get_hub_live_controls"),
  applyTranslucentTbStyle: (accent: string, showLine: boolean) =>
    invoke<HubLiveState>("apply_translucent_tb_style", { accent, showLine }),
  applyNilesoftTheme: (theme: string) =>
    invoke<HubLiveState>("apply_nilesoft_theme", { theme }),
  applySeelenUiToggles: (fancyToolbar: boolean, dockWeg: boolean) =>
    invoke<HubLiveState>("apply_seelen_ui_toggles", { fancyToolbar, dockWeg }),
  runHubAppAction: (
    appId: string,
    action: "launch" | "open_config" | "open_styles" | "reload" | "quit",
  ) => invoke<string>("run_hub_app_action", { appId, action }),
  getWallpaperStatus: () => invoke<WallpaperStatus>("get_wallpaper_status"),
  saveWallpaperConfig: (config: WallpaperConfig) =>
    invoke<WallpaperStatus>("save_wallpaper_config", { config }),
  toggleWallpaperPause: () =>
    invoke<WallpaperPlaybackState>("toggle_wallpaper_pause"),
  stopWallpaper: () => invoke<WallpaperStatus>("stop_wallpaper"),
  pickWallpaperFile: () =>
    invoke<CustomWallpaperItem | null>("pick_wallpaper_file"),
  searchWallpaperGallery: (request: GallerySearchRequest) =>
    invoke<GallerySearchResult>("search_wallpaper_gallery", { request }),
  downloadGalleryWallpaper: (request: GalleryDownloadRequest) =>
    invoke<GalleryDownloadResult>("download_gallery_wallpaper", { request }),
  openWallpapersFolder: () => invoke<string>("open_wallpapers_folder"),
};

export function formatBytes(bytes: number): string {
  if (!Number.isFinite(bytes) || bytes <= 0) return "0 B";
  const units = ["B", "KB", "MB", "GB", "TB"];
  const idx = Math.min(Math.floor(Math.log(bytes) / Math.log(1024)), units.length - 1);
  const val = bytes / Math.pow(1024, idx);
  return `${val >= 100 || idx === 0 ? val.toFixed(0) : val.toFixed(1)} ${units[idx]}`;
}

export function formatDateTime(iso: string): string {
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return iso;
  return d.toLocaleString("pt-BR", {
    day: "2-digit",
    month: "2-digit",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  });
}

export function formatUptime(seconds: number): string {
  if (!Number.isFinite(seconds) || seconds < 60) return "Agora mesmo";
  const days = Math.floor(seconds / 86400);
  const hours = Math.floor((seconds % 86400) / 3600);
  const mins = Math.floor((seconds % 3600) / 60);
  const parts: string[] = [];
  if (days > 0) parts.push(`${days}d`);
  if (hours > 0) parts.push(`${hours}h`);
  if (days === 0 && mins > 0) parts.push(`${mins}m`);
  return parts.join(" ");
}
