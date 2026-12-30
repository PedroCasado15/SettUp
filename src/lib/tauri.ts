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
