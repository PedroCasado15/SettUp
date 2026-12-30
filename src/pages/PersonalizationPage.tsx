import { useEffect, useMemo, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  Palette,
  MonitorCog,
  RotateCcw,
  RefreshCw,
  CheckCircle2,
  Sparkles,
  ExternalLink,
  Download,
  Trash2,
  GitBranch,
  AlertTriangle,
  Play,
  Languages,
  Copy,
  Check,
  Wrench,
  Layers,
  Star,
  SlidersHorizontal,
  Power,
  Settings2,
  FolderOpen,
  ShieldAlert,
  ChevronDown,
  ChevronUp,
} from "lucide-react";
import type {
  HubLiveState,
  HubToolItem,
  MondSettings,
  PersonalizationItem,
  PersonalizationState,
  RainmeterActivePackVars,
  RainmeterCatalogState,
  RainmeterControlState,
  RainmeterInstalledConfig,
  RainmeterSkinItem,
  RainmeterSkinVar,
  WindhawkCatalogState,
  WindhawkControlState,
  WindhawkModItem,
  WindhawkModSettingEntry,
} from "../lib/tauri";
import { APP_THEMES, type AppThemeId } from "../lib/themes";
import { ToggleSwitch } from "../components/ToggleSwitch";

export type PersonalizationSubTab =
  | "windows"
  | "hub"
  | "rainmeter"
  | "windhawk"
  | "theme";

interface PersonalizationPageProps {
  subTab: PersonalizationSubTab;
  onChangeSubTab: (tab: PersonalizationSubTab) => void;
  isAdmin: boolean;
  onRelaunchAdmin: () => void;
  state: PersonalizationState | null;
  busyId: string | null;
  restoringAll: boolean;
  restartingExplorer: boolean;
  pendingExplorerRestart: boolean;
  appTheme: AppThemeId;
  hubTools: HubToolItem[] | null;
  hubLiveControls: HubLiveState | null;
  loadingHub: boolean;
  busyHubId: string | null;
  busyHubLiveId: string | null;
  rainmeterState: RainmeterCatalogState | null;
  rainmeterControl: RainmeterControlState | null;
  rainmeterPackVars: RainmeterActivePackVars[];
  loadingRainmeter: boolean;
  busyRainmeterId: string | null;
  busyRainmeterConfig: string | null;
  savingMond: boolean;
  savingPackVars: string | null;
  translatingMond: boolean;
  windhawkState: WindhawkCatalogState | null;
  windhawkControl: WindhawkControlState | null;
  loadingWindhawk: boolean;
  busyWindhawkId: string | null;
  busyWindhawkModId: string | null;
  savingWindhawkSettings: string | null;
  onToggleItem: (item: PersonalizationItem, enabled: boolean) => void;
  onSelectAccent: (hex: string) => void;
  onRestoreAll: () => void;
  onRestartExplorer: () => void;
  onSelectAppTheme: (theme: AppThemeId) => void;
  onRefreshHub: () => void;
  onInstallHubTool: (id: string) => void;
  onUninstallHubTool: (id: string) => void;
  onApplyTranslucentTb: (accent: string, showLine: boolean) => void;
  onApplyNilesoftTheme: (theme: string) => void;
  onApplySeelenToggles: (fancyToolbar: boolean, dockWeg: boolean) => void;
  onRunHubAppAction: (
    appId: string,
    action: "launch" | "open_config" | "open_styles" | "reload" | "quit",
  ) => void;
  onRefreshRainmeter: () => void;
  onInstallRainmeterSkin: (id: string) => void;
  onTranslateMond: () => void;
  onLaunchRainmeter: () => void;
  onToggleRainmeterConfig: (
    cfg: RainmeterInstalledConfig,
    active: boolean,
  ) => void;
  onSaveMondSettings: (settings: MondSettings) => void;
  onSaveRainmeterPackVars: (
    pack: string,
    filePath: string,
    updates: RainmeterSkinVar[],
  ) => void;
  onRunRainmeterBang: (action: "refresh" | "manage" | "quit") => void;
  onRefreshWindhawk: () => void;
  onOpenWindhawkMod: (id: string) => void;
  onLaunchWindhawk: () => void;
  onToggleWindhawkMod: (id: string, enabled: boolean) => void;
  onSaveWindhawkModSettings: (
    id: string,
    settings: WindhawkModSettingEntry[],
  ) => void;
  onRunWindhawkAction: (
    action: "open" | "restart_tray" | "safe_mode" | "exit",
  ) => void;
}

function impactBadgeClasses(impact: string): string {
  const lower = impact.toLowerCase();
  if (lower.startsWith("alto")) {
    return "border-[#c9384a]/40 bg-[#c9384a]/15 text-rose-200";
  }
  if (lower.startsWith("moderado")) {
    return "border-amber-500/35 bg-amber-500/12 text-amber-200";
  }
  return "border-emerald-500/30 bg-emerald-500/12 text-emerald-300";
}

function mergeWindhawkSettings(
  current: WindhawkModSettingEntry[],
  preset: WindhawkModSettingEntry[],
): WindhawkModSettingEntry[] {
  const map = new Map<string, WindhawkModSettingEntry>();
  for (const item of current) {
    map.set(item.key, { ...item });
  }
  for (const item of preset) {
    map.set(item.key, { ...item });
  }
  return Array.from(map.values()).sort((a, b) => a.key.localeCompare(b.key));
}

export function PersonalizationPage({
  subTab,
  onChangeSubTab,
  isAdmin,
  onRelaunchAdmin,
  state,
  busyId,
  restoringAll,
  restartingExplorer,
  pendingExplorerRestart,
  appTheme,
  hubTools,
  hubLiveControls,
  loadingHub,
  busyHubId,
  busyHubLiveId,
  rainmeterState,
  rainmeterControl,
  rainmeterPackVars,
  loadingRainmeter,
  busyRainmeterId,
  busyRainmeterConfig,
  savingMond,
  savingPackVars,
  translatingMond,
  windhawkState,
  windhawkControl,
  loadingWindhawk,
  busyWindhawkId,
  busyWindhawkModId,
  savingWindhawkSettings,
  onToggleItem,
  onSelectAccent,
  onRestoreAll,
  onRestartExplorer,
  onSelectAppTheme,
  onRefreshHub,
  onInstallHubTool,
  onUninstallHubTool,
  onApplyTranslucentTb,
  onApplyNilesoftTheme,
  onApplySeelenToggles,
  onRunHubAppAction,
  onRefreshRainmeter,
  onInstallRainmeterSkin,
  onTranslateMond,
  onLaunchRainmeter,
  onToggleRainmeterConfig,
  onSaveMondSettings,
  onSaveRainmeterPackVars,
  onRunRainmeterBang,
  onRefreshWindhawk,
  onOpenWindhawkMod,
  onLaunchWindhawk,
  onToggleWindhawkMod,
  onSaveWindhawkModSettings,
  onRunWindhawkAction,
}: PersonalizationPageProps) {
  const [copiedModId, setCopiedModId] = useState<string | null>(null);
  const [mondDraft, setMondDraft] = useState<MondSettings | null>(null);
  const [packVarDrafts, setPackVarDrafts] = useState<
    Record<string, RainmeterSkinVar[]>
  >({});
  const [expandedWhModId, setExpandedWhModId] = useState<string | null>(null);
  const [whSettingDrafts, setWhSettingDrafts] = useState<
    Record<string, WindhawkModSettingEntry[]>
  >({});

  useEffect(() => {
    if (rainmeterControl?.mond_settings) {
      setMondDraft(rainmeterControl.mond_settings);
    }
  }, [rainmeterControl?.mond_settings]);

  useEffect(() => {
    const next: Record<string, RainmeterSkinVar[]> = {};
    for (const pack of rainmeterPackVars) {
      next[pack.pack] = pack.variables.map((v) => ({ ...v }));
    }
    setPackVarDrafts(next);
  }, [rainmeterPackVars]);

  useEffect(() => {
    if (!windhawkControl) return;
    setWhSettingDrafts((prev) => {
      const next = { ...prev };
      for (const mod of windhawkControl.installed_mods) {
        if (!next[mod.id] || expandedWhModId !== mod.id) {
          next[mod.id] = mod.settings.map((s) => ({ ...s }));
        }
      }
      return next;
    });
  }, [windhawkControl, expandedWhModId]);

  const mondIsActive = useMemo(
    () =>
      Boolean(
        rainmeterControl?.configs.some(
          (c) => c.pack.toLowerCase() === "mond" && c.active,
        ),
      ),
    [rainmeterControl],
  );

  const groupedInstalledConfigs = useMemo(() => {
    const map = new Map<string, RainmeterInstalledConfig[]>();
    for (const cfg of rainmeterControl?.configs ?? []) {
      const list = map.get(cfg.pack) ?? [];
      list.push(cfg);
      map.set(cfg.pack, list);
    }
    return Array.from(map.entries());
  }, [rainmeterControl]);

  const grouped = useMemo(() => {
    const map = new Map<string, PersonalizationItem[]>();
    for (const item of state?.items ?? []) {
      const list = map.get(item.category) ?? [];
      list.push(item);
      map.set(item.category, list);
    }
    return Array.from(map.entries());
  }, [state]);

  const groupedSkins = useMemo(() => {
    const map = new Map<string, RainmeterSkinItem[]>();
    for (const skin of rainmeterState?.skins ?? []) {
      const list = map.get(skin.category) ?? [];
      list.push(skin);
      map.set(skin.category, list);
    }
    return Array.from(map.entries());
  }, [rainmeterState]);

  const installedWhMap = useMemo(() => {
    const map = new Map<string, boolean>();
    for (const mod of windhawkControl?.installed_mods ?? []) {
      map.set(mod.id.toLowerCase(), mod.enabled);
    }
    return map;
  }, [windhawkControl]);

  const groupedMods = useMemo(() => {
    const map = new Map<string, WindhawkModItem[]>();
    for (const mod of windhawkState?.mods ?? []) {
      const list = map.get(mod.category) ?? [];
      list.push(mod);
      map.set(mod.category, list);
    }
    return Array.from(map.entries());
  }, [windhawkState]);

  const handleCopyModId = async (id: string) => {
    try {
      await navigator.clipboard.writeText(id);
      setCopiedModId(id);
      window.setTimeout(() => {
        setCopiedModId((curr) => (curr === id ? null : curr));
      }, 1800);
    } catch {
      // ignora se clipboard estiver indisponível
    }
  };

  const runningIds = hubLiveControls?.running_ids ?? [];
  const hasAnyLiveHubApp = Boolean(
    hubLiveControls && runningIds.length > 0,
  );

  const windhawkIsInstalled =
    windhawkControl?.windhawk_installed ??
    windhawkState?.windhawk_installed ??
    false;
  const windhawkIsRunning = Boolean(windhawkControl?.windhawk_running);

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-50">
            Personalização
          </h1>
          <p className="mt-0.5 text-xs text-zinc-400">
            Ajustes nativos do Windows 11, Hub de Apps open-source, Skins Rainmeter (.rmskin), Mods Windhawk e temas do SettUp.
          </p>
        </div>

        <div className="flex flex-wrap items-center rounded-xl border border-white/10 bg-black/30 p-1 text-xs">
          {(
            [
              ["windows", "Windows 11", MonitorCog],
              ["hub", "Hub de Apps", GitBranch],
              ["rainmeter", "Skins Rainmeter", Layers],
              ["windhawk", "Mods Windhawk", Wrench],
              ["theme", "Tema do SettUp", Palette],
            ] as [PersonalizationSubTab, string, typeof Palette][]
          ).map(([id, label, Icon]) => (
            <button
              key={id}
              type="button"
              aria-label={`Abrir aba ${label}`}
              onClick={() => onChangeSubTab(id)}
              className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
                subTab === id
                  ? "bg-[#e5a93c]/20 text-[#f7d288] border border-[#e5a93c]/30"
                  : "text-zinc-400 border border-transparent hover:text-zinc-200"
              }`}
            >
              <Icon className="h-3.5 w-3.5" />
              <span>{label}</span>
            </button>
          ))}
        </div>
      </div>

      {/* Banner pendente de reinício do Explorer */}
      {pendingExplorerRestart && (
        <div
          role="status"
          className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-amber-500/40 bg-amber-500/12 px-4 py-3 text-xs text-amber-100"
        >
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300" />
            <span>
              <strong>Reinício do Explorer pendente:</strong> você alterou uma opção visual que só aparece completamente após reiniciar o Explorador de Arquivos.
            </span>
          </div>
          <button
            type="button"
            onClick={onRestartExplorer}
            disabled={restartingExplorer}
            className="sett-btn inline-flex items-center gap-1.5 rounded-lg bg-amber-400 px-3 py-1.5 text-xs font-semibold text-[#1a1508] hover:bg-amber-300 disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw
              className={`h-3.5 w-3.5 ${restartingExplorer ? "animate-spin" : ""}`}
            />
            <span>{restartingExplorer ? "Reiniciando..." : "Reiniciar agora"}</span>
          </button>
        </div>
      )}

      {/* 1. WINDOWS 11 */}
      {subTab === "windows" && (
        <div key="windows" className="animate-page-enter space-y-4">
          <div className="sett-panel rounded-xl px-4 py-3 flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-zinc-400">
              Todos os ajustes valem{" "}
              <span
                className="underline decoration-dotted underline-offset-2 text-zinc-300"
                title="Chave técnica: HKEY_CURRENT_USER (HKCU) — não precisa de Administrador"
              >
                somente para sua conta
              </span>{" "}
              (sem Admin), com backup automático e opção de <strong>Reverter</strong> no Histórico.
            </p>
            <div className="flex flex-wrap items-center gap-2">
              <button
                type="button"
                onClick={onRestartExplorer}
                disabled={restartingExplorer}
                aria-label="Reiniciar Explorer do Windows"
                className="sett-btn inline-flex items-center gap-1.5 rounded-lg border border-[#e5a93c]/35 bg-[#e5a93c]/14 px-3 py-1.5 text-xs font-semibold text-[#f7d288] hover:bg-[#e5a93c]/24 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${restartingExplorer ? "animate-spin" : ""}`}
                />
                <span>
                  {restartingExplorer ? "Reiniciando..." : "Reiniciar Explorer"}
                </span>
              </button>
              <button
                type="button"
                onClick={onRestoreAll}
                disabled={restoringAll}
                aria-label="Restaurar padrões de personalização"
                className="sett-btn inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#c9384a]/45 hover:bg-[#c9384a]/12 disabled:opacity-50 cursor-pointer"
              >
                <RotateCcw
                  className={`h-3.5 w-3.5 ${restoringAll ? "animate-spin" : ""}`}
                />
                <span>Restaurar Padrões</span>
              </button>
            </div>
          </div>

          <section className="sett-panel rounded-xl p-4 space-y-3">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2">
                <Palette className="h-4 w-4 text-[#e5a93c]" />
                <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-300">
                  Cor de Destaque do Windows
                </h2>
              </div>
              {state?.current_accent_hex && (
                <span className="inline-flex items-center gap-1.5 font-mono text-[11px] text-zinc-400">
                  <span
                    className="h-3 w-3 rounded-full border border-white/25"
                    style={{ backgroundColor: state.current_accent_hex }}
                  />
                  {state.current_accent_hex.toUpperCase()}
                </span>
              )}
            </div>

            <div className="flex flex-wrap gap-2">
              {(state?.presets ?? []).map((preset) => {
                const isCurrent =
                  state?.current_accent_hex?.toLowerCase() ===
                  preset.hex.toLowerCase();
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-label={`Cor de destaque ${preset.name}`}
                    onClick={() => onSelectAccent(preset.hex)}
                    className={`sett-btn inline-flex items-center gap-2 rounded-lg border px-3 py-2 text-xs font-medium cursor-pointer ${
                      isCurrent
                        ? "border-white/40 bg-white/[0.1] text-white"
                        : "border-white/10 bg-black/25 text-zinc-300 hover:border-white/25"
                    }`}
                  >
                    <span
                      className="h-3.5 w-3.5 rounded-full border border-white/25 shadow"
                      style={{ backgroundColor: preset.hex }}
                    />
                    <span>{preset.name}</span>
                    {isCurrent && (
                      <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400" />
                    )}
                  </button>
                );
              })}
            </div>
          </section>

          {grouped.map(([category, items]) => (
            <section key={category} className="space-y-2.5">
              <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                {category}
              </h2>
              <div className="space-y-2">
                {items.map((item) => (
                  <div
                    key={item.id}
                    className="sett-panel sett-panel-hover flex items-center justify-between gap-4 rounded-xl px-4 py-3.5"
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-zinc-100">
                          {item.title}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                            item.enabled
                              ? "border-[#e5a93c]/35 bg-[#e5a93c]/15 text-[#f7d288]"
                              : "border-white/10 bg-white/[0.04] text-zinc-400"
                          }`}
                        >
                          {item.enabled ? "Ativado" : "Padrão"}
                        </span>
                        {item.requires_explorer_restart && (
                          <span className="rounded-full border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                            Reiniciar Explorer
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-zinc-400">
                        {item.description}
                      </p>
                    </div>
                    <ToggleSwitch
                      checked={item.enabled}
                      disabled={busyId === item.id || restoringAll}
                      label={`Alternar ${item.title}`}
                      onChange={(next) => onToggleItem(item, next)}
                    />
                  </div>
                ))}
              </div>
            </section>
          ))}
        </div>
      )}

      {/* 2. HUB DE APPS */}
      {subTab === "hub" && (
        <div key="hub" className="animate-page-enter space-y-4">
          <div className="sett-panel rounded-xl px-4 py-3.5 flex flex-wrap items-center justify-between gap-3">
            <div className="space-y-0.5">
              <div className="flex items-center gap-2 text-sm font-semibold text-zinc-100">
                <GitBranch className="h-4 w-4 text-[#e5a93c]" />
                <span>Hub de Apps Open-Source (WinGet Oficial)</span>
              </div>
              <p className="text-xs text-zinc-400">
                Ferramentas verificadas da comunidade para deixar seu Windows 11 minimalista. O SettUp só exibe controles ao vivo para os aplicativos que estiverem em execução.
              </p>
            </div>
            <button
              type="button"
              onClick={onRefreshHub}
              disabled={loadingHub}
              aria-label="Verificar ferramentas instaladas no Hub"
              className="sett-btn inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#e5a93c]/40 disabled:opacity-50 cursor-pointer"
            >
              <RefreshCw
                className={`h-3.5 w-3.5 ${loadingHub ? "animate-spin" : ""}`}
              />
              <span>{loadingHub ? "Verificando..." : "Verificar Instalados"}</span>
            </button>
          </div>

          {/* Controles Interligados em Execução — SOMENTE apps rodando/ativos */}
          {hasAnyLiveHubApp && hubLiveControls && (
            <section className="sett-panel rounded-xl border-emerald-500/30 bg-emerald-500/[0.04] p-4 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div className="flex items-center gap-2">
                  <SlidersHorizontal className="h-4 w-4 text-emerald-300" />
                  <h2 className="text-sm font-semibold text-zinc-50">
                    Controles Interligados em Execução
                  </h2>
                  <span className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                    {runningIds.length}{" "}
                    {runningIds.length === 1 ? "ativo agora" : "ativos agora"}
                  </span>
                </div>
                <span className="text-[11px] text-zinc-400">
                  Exibindo apenas apps abertos neste momento
                </span>
              </div>

              <div className="grid gap-3 md:grid-cols-2">
                {hubLiveControls.windhawk && (
                  <div className="rounded-xl border border-white/10 bg-black/30 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Wrench className="h-4 w-4 text-[#e5a93c]" />
                        <span className="text-xs font-semibold text-zinc-100">
                          Windhawk
                        </span>
                        {hubLiveControls.windhawk.version && (
                          <span className="font-mono text-[10px] text-zinc-400">
                            v{hubLiveControls.windhawk.version}
                          </span>
                        )}
                      </div>
                      <span className="rounded-full border border-emerald-500/35 bg-emerald-500/14 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                        Rodando
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      {hubLiveControls.windhawk.installed_mods} mod(s) instalado(s) •{" "}
                      {hubLiveControls.windhawk.active_mods} ativo(s)
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onChangeSubTab("windhawk")}
                        className="sett-btn inline-flex items-center gap-1 rounded-lg bg-[#e5a93c]/20 border border-[#e5a93c]/35 px-2.5 py-1 text-[11px] font-semibold text-[#f7d288] hover:bg-[#e5a93c]/30 cursor-pointer"
                      >
                        <Settings2 className="h-3 w-3" />
                        <span>Gerenciar Mods</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyHubLiveId === "RamenSoftware.Windhawk"}
                        onClick={() =>
                          onRunHubAppAction("RamenSoftware.Windhawk", "reload")
                        }
                        className="sett-btn inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[11px] text-zinc-200 hover:border-white/25 disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>Reiniciar Bandeja</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyHubLiveId === "RamenSoftware.Windhawk"}
                        onClick={() =>
                          onRunHubAppAction("RamenSoftware.Windhawk", "quit")
                        }
                        className="sett-btn inline-flex items-center gap-1 rounded-lg border border-[#c9384a]/40 bg-[#c9384a]/14 px-2.5 py-1 text-[11px] text-rose-100 hover:bg-[#c9384a]/28 disabled:opacity-50 cursor-pointer"
                      >
                        <Power className="h-3 w-3" />
                        <span>Encerrar</span>
                      </button>
                    </div>
                  </div>
                )}

                {hubLiveControls.rainmeter && (
                  <div className="rounded-xl border border-white/10 bg-black/30 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <div className="flex items-center gap-2">
                        <Layers className="h-4 w-4 text-[#e5a93c]" />
                        <span className="text-xs font-semibold text-zinc-100">
                          Rainmeter
                        </span>
                      </div>
                      <span className="rounded-full border border-emerald-500/35 bg-emerald-500/14 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                        Rodando
                      </span>
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      {hubLiveControls.rainmeter.active_skins} skin(s) ativa(s) de{" "}
                      {hubLiveControls.rainmeter.total_skins} instalada(s)
                    </p>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() => onChangeSubTab("rainmeter")}
                        className="sett-btn inline-flex items-center gap-1 rounded-lg bg-[#e5a93c]/20 border border-[#e5a93c]/35 px-2.5 py-1 text-[11px] font-semibold text-[#f7d288] hover:bg-[#e5a93c]/30 cursor-pointer"
                      >
                        <Settings2 className="h-3 w-3" />
                        <span>Controlar Skins</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyHubLiveId === "Rainmeter.Rainmeter"}
                        onClick={() =>
                          onRunHubAppAction("Rainmeter.Rainmeter", "reload")
                        }
                        className="sett-btn inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[11px] text-zinc-200 hover:border-white/25 disabled:opacity-50 cursor-pointer"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>Recarregar</span>
                      </button>
                      <button
                        type="button"
                        disabled={busyHubLiveId === "Rainmeter.Rainmeter"}
                        onClick={() =>
                          onRunHubAppAction("Rainmeter.Rainmeter", "quit")
                        }
                        className="sett-btn inline-flex items-center gap-1 rounded-lg border border-[#c9384a]/40 bg-[#c9384a]/14 px-2.5 py-1 text-[11px] text-rose-100 hover:bg-[#c9384a]/28 disabled:opacity-50 cursor-pointer"
                      >
                        <Power className="h-3 w-3" />
                        <span>Encerrar</span>
                      </button>
                    </div>
                  </div>
                )}

                {hubLiveControls.translucent_tb && (
                  <div className="rounded-xl border border-white/10 bg-black/30 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-100">
                        TranslucentTB
                      </span>
                      <span className="rounded-full border border-emerald-500/35 bg-emerald-500/14 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                        Rodando
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          ["clear", "Transparente"],
                          ["acrylic", "Acrílico"],
                          ["blur", "Desfoque"],
                          ["opaque", "Sólido"],
                          ["normal", "Normal"],
                        ] as const
                      ).map(([code, lbl]) => {
                        const active =
                          hubLiveControls.translucent_tb?.accent === code;
                        return (
                          <button
                            key={code}
                            type="button"
                            disabled={
                              busyHubLiveId === "CharlesMilette.TranslucentTB"
                            }
                            onClick={() =>
                              onApplyTranslucentTb(
                                code,
                                hubLiveControls.translucent_tb?.show_line ??
                                  false,
                              )
                            }
                            className={`rounded-lg border px-2 py-1 text-[10px] font-medium cursor-pointer disabled:opacity-50 ${
                              active
                                ? "border-[#e5a93c]/50 bg-[#e5a93c]/20 text-[#f7d288]"
                                : "border-white/10 bg-black/30 text-zinc-300 hover:border-white/25"
                            }`}
                          >
                            {lbl}
                          </button>
                        );
                      })}
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5">
                      <div className="flex items-center gap-2 text-[11px] text-zinc-300">
                        <span>Mostrar linha da barra</span>
                        <ToggleSwitch
                          checked={hubLiveControls.translucent_tb.show_line}
                          disabled={
                            busyHubLiveId === "CharlesMilette.TranslucentTB"
                          }
                          label="Alternar linha da barra TranslucentTB"
                          onChange={(next) =>
                            onApplyTranslucentTb(
                              hubLiveControls.translucent_tb?.accent ?? "clear",
                              next,
                            )
                          }
                        />
                      </div>
                      <div className="flex items-center gap-1.5">
                        <button
                          type="button"
                          onClick={() =>
                            onRunHubAppAction(
                              "CharlesMilette.TranslucentTB",
                              "open_config",
                            )
                          }
                          className="sett-btn inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.04] px-2 py-1 text-[10px] text-zinc-200 cursor-pointer"
                        >
                          <FolderOpen className="h-3 w-3" />
                          <span>Config</span>
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onRunHubAppAction(
                              "CharlesMilette.TranslucentTB",
                              "quit",
                            )
                          }
                          className="sett-btn inline-flex items-center gap-1 rounded-lg border border-[#c9384a]/40 bg-[#c9384a]/14 px-2 py-1 text-[10px] text-rose-100 cursor-pointer"
                        >
                          <Power className="h-3 w-3" />
                          <span>Encerrar</span>
                        </button>
                      </div>
                    </div>
                  </div>
                )}

                {hubLiveControls.nilesoft_shell && (
                  <div className="rounded-xl border border-white/10 bg-black/30 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-100">
                        Nilesoft Shell
                      </span>
                      <span className="rounded-full border border-emerald-500/35 bg-emerald-500/14 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                        Ativo no Menu
                      </span>
                    </div>
                    <div className="flex flex-wrap gap-1">
                      {(
                        [
                          ["dark", "Escuro"],
                          ["light", "Claro"],
                          ["modern", "Moderno"],
                          ["classic", "Clássico"],
                          ["acrylic", "Acrílico"],
                        ] as const
                      ).map(([code, lbl]) => (
                        <button
                          key={code}
                          type="button"
                          disabled={busyHubLiveId === "Nilesoft.Shell"}
                          onClick={() => onApplyNilesoftTheme(code)}
                          className={`rounded-lg border px-2 py-1 text-[10px] font-medium cursor-pointer disabled:opacity-50 ${
                            hubLiveControls.nilesoft_shell?.theme === code
                              ? "border-[#e5a93c]/50 bg-[#e5a93c]/20 text-[#f7d288]"
                              : "border-white/10 bg-black/30 text-zinc-300 hover:border-white/25"
                          }`}
                        >
                          {lbl}
                        </button>
                      ))}
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onRunHubAppAction("Nilesoft.Shell", "reload")
                        }
                        className="sett-btn inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[10px] text-zinc-200 cursor-pointer"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>Recarregar</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onRunHubAppAction("Nilesoft.Shell", "open_config")
                        }
                        className="sett-btn inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[10px] text-zinc-200 cursor-pointer"
                      >
                        <FolderOpen className="h-3 w-3" />
                        <span>Abrir shell.nss</span>
                      </button>
                      {!hubLiveControls.nilesoft_shell.can_reload_directly && (
                        <span className="text-[10px] text-amber-200/90">
                          Dica: Ctrl + Botão Direito recarrega na hora
                        </span>
                      )}
                    </div>
                  </div>
                )}

                {hubLiveControls.seelen_ui && (
                  <div className="rounded-xl border border-white/10 bg-black/30 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-100">
                        Seelen UI
                      </span>
                      <span className="rounded-full border border-emerald-500/35 bg-emerald-500/14 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                        Rodando
                      </span>
                    </div>
                    <div className="space-y-1.5 text-[11px] text-zinc-300">
                      <div className="flex items-center justify-between">
                        <span>Barra superior (Fancy Toolbar)</span>
                        <ToggleSwitch
                          checked={hubLiveControls.seelen_ui.fancy_toolbar}
                          disabled={busyHubLiveId === "Seelen.SeelenUI"}
                          label="Alternar barra superior Seelen UI"
                          onChange={(next) =>
                            onApplySeelenToggles(
                              next,
                              hubLiveControls.seelen_ui?.dock_weg ?? true,
                            )
                          }
                        />
                      </div>
                      <div className="flex items-center justify-between">
                        <span>Dock flutuante (WEG)</span>
                        <ToggleSwitch
                          checked={hubLiveControls.seelen_ui.dock_weg}
                          disabled={busyHubLiveId === "Seelen.SeelenUI"}
                          label="Alternar dock Seelen UI"
                          onChange={(next) =>
                            onApplySeelenToggles(
                              hubLiveControls.seelen_ui?.fancy_toolbar ?? true,
                              next,
                            )
                          }
                        />
                      </div>
                    </div>
                    <div className="flex items-center gap-1.5">
                      <button
                        type="button"
                        onClick={() =>
                          onRunHubAppAction("Seelen.SeelenUI", "open_config")
                        }
                        className="sett-btn inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[10px] text-zinc-200 cursor-pointer"
                      >
                        <FolderOpen className="h-3 w-3" />
                        <span>Config</span>
                      </button>
                      <button
                        type="button"
                        onClick={() =>
                          onRunHubAppAction("Seelen.SeelenUI", "quit")
                        }
                        className="sett-btn inline-flex items-center gap-1 rounded-lg border border-[#c9384a]/40 bg-[#c9384a]/14 px-2.5 py-1 text-[10px] text-rose-100 cursor-pointer"
                      >
                        <Power className="h-3 w-3" />
                        <span>Encerrar</span>
                      </button>
                    </div>
                  </div>
                )}

                {hubLiveControls.yasb && (
                  <div className="rounded-xl border border-white/10 bg-black/30 p-3.5 space-y-2.5">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-xs font-semibold text-zinc-100">
                        YASB (Status Bar)
                      </span>
                      <span className="rounded-full border border-emerald-500/35 bg-emerald-500/14 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                        Rodando
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center gap-1.5">
                      <button
                        type="button"
                        disabled={busyHubLiveId === "AmN.yasb"}
                        onClick={() => onRunHubAppAction("AmN.yasb", "reload")}
                        className="sett-btn inline-flex items-center gap-1 rounded-lg border border-[#e5a93c]/35 bg-[#e5a93c]/14 px-2.5 py-1 text-[10px] font-semibold text-[#f7d288] cursor-pointer"
                      >
                        <RefreshCw className="h-3 w-3" />
                        <span>Recarregar</span>
                      </button>
                      {hubLiveControls.yasb.has_config_yaml && (
                        <button
                          type="button"
                          onClick={() =>
                            onRunHubAppAction("AmN.yasb", "open_config")
                          }
                          className="sett-btn inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[10px] text-zinc-200 cursor-pointer"
                        >
                          <FolderOpen className="h-3 w-3" />
                          <span>config.yaml</span>
                        </button>
                      )}
                      {hubLiveControls.yasb.has_styles_css && (
                        <button
                          type="button"
                          onClick={() =>
                            onRunHubAppAction("AmN.yasb", "open_styles")
                          }
                          className="sett-btn inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[10px] text-zinc-200 cursor-pointer"
                        >
                          <Palette className="h-3 w-3" />
                          <span>styles.css</span>
                        </button>
                      )}
                      <button
                        type="button"
                        onClick={() => onRunHubAppAction("AmN.yasb", "quit")}
                        className="sett-btn inline-flex items-center gap-1 rounded-lg border border-[#c9384a]/40 bg-[#c9384a]/14 px-2.5 py-1 text-[10px] text-rose-100 cursor-pointer"
                      >
                        <Power className="h-3 w-3" />
                        <span>Encerrar</span>
                      </button>
                    </div>
                  </div>
                )}
              </div>
            </section>
          )}

          {!hubTools && loadingHub ? (
            <div className="sett-panel rounded-xl py-12 text-center text-xs text-zinc-400">
              Consultando pacotes instalados via WinGet...
            </div>
          ) : (
            <div className="grid gap-3 md:grid-cols-2">
              {(hubTools ?? []).map((tool) => {
                const busy = busyHubId === tool.id;
                const isRunning = runningIds.includes(tool.id);
                return (
                  <div
                    key={tool.id}
                    className="sett-panel sett-panel-hover flex flex-col justify-between gap-3 rounded-xl p-4"
                  >
                    <div className="space-y-2">
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-sm font-semibold text-zinc-50">
                              {tool.name}
                            </h3>
                            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] text-zinc-400">
                              {tool.category}
                            </span>
                          </div>
                          <div className="mt-0.5 font-mono text-[10px] text-zinc-500">
                            {tool.id}
                          </div>
                        </div>
                        <div className="flex items-center gap-1.5 shrink-0">
                          {isRunning && (
                            <span className="rounded-full border border-emerald-500/40 bg-emerald-500/18 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                              Rodando
                            </span>
                          )}
                          <span
                            className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                              tool.installed
                                ? "border-emerald-500/35 bg-emerald-500/14 text-emerald-300"
                                : "border-white/10 bg-white/[0.04] text-zinc-400"
                            }`}
                          >
                            {tool.installed ? "Instalado" : "Não instalado"}
                          </span>
                        </div>
                      </div>

                      <p className="text-xs leading-relaxed text-zinc-300">
                        {tool.description}
                      </p>

                      <div>
                        <span
                          className={`inline-flex rounded-full border px-2 py-0.5 text-[10px] font-medium ${impactBadgeClasses(
                            tool.impact,
                          )}`}
                        >
                          Impacto: {tool.impact}
                        </span>
                      </div>
                    </div>

                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                      <button
                        type="button"
                        onClick={() => void openUrl(tool.github_url)}
                        aria-label={`Abrir repositório GitHub de ${tool.name}`}
                        className="sett-btn inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 hover:border-white/25 hover:text-white cursor-pointer"
                      >
                        <ExternalLink className="h-3 w-3" />
                        <span>GitHub</span>
                      </button>

                      <div className="flex items-center gap-1.5">
                        {tool.installed && !isRunning && (
                          <button
                            type="button"
                            disabled={busyHubLiveId === tool.id}
                            onClick={() => onRunHubAppAction(tool.id, "launch")}
                            className="sett-btn inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/14 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/24 disabled:opacity-50 cursor-pointer"
                          >
                            <Play className="h-3 w-3" />
                            <span>Iniciar</span>
                          </button>
                        )}

                        {tool.installed ? (
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={`Desinstalar ${tool.name}`}
                            onClick={() => onUninstallHubTool(tool.id)}
                            className="sett-btn inline-flex items-center gap-1.5 rounded-lg border border-[#c9384a]/40 bg-[#c9384a]/15 px-3 py-1.5 text-[11px] font-semibold text-rose-100 hover:bg-[#c9384a]/28 disabled:opacity-50 cursor-pointer"
                          >
                            <Trash2 className="h-3.5 w-3.5" />
                            <span>{busy ? "Removendo..." : "Desinstalar"}</span>
                          </button>
                        ) : (
                          <button
                            type="button"
                            disabled={busy}
                            aria-label={`Instalar ${tool.name} via WinGet`}
                            onClick={() => onInstallHubTool(tool.id)}
                            className="sett-btn inline-flex items-center gap-1.5 rounded-lg border border-[#e5a93c]/40 bg-[#e5a93c]/16 px-3 py-1.5 text-[11px] font-semibold text-[#f7d288] hover:bg-[#e5a93c]/28 disabled:opacity-50 cursor-pointer"
                          >
                            <Download className="h-3.5 w-3.5" />
                            <span>
                              {busy ? "Instalando..." : "Instalar via WinGet"}
                            </span>
                          </button>
                        )}
                      </div>
                    </div>
                  </div>
                );
              })}
            </div>
          )}
        </div>
      )}

      {/* 3. SKINS RAINMETER */}
      {subTab === "rainmeter" && (
        <div key="rainmeter" className="animate-page-enter space-y-4">
          {/* Card de status do Rainmeter */}
          <div
            className={`sett-panel rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 ${
              rainmeterState?.rainmeter_installed
                ? "border-emerald-500/30 bg-emerald-500/[0.05]"
                : "border-[#e5a93c]/35 bg-[#e5a93c]/[0.06]"
            }`}
          >
            <div className="space-y-0.5 max-w-xl">
              <div className="flex flex-wrap items-center gap-2">
                <Layers className="h-4 w-4 text-[#e5a93c]" />
                <span className="text-sm font-semibold text-zinc-50">
                  {rainmeterState?.rainmeter_installed
                    ? "Rainmeter instalado e pronto!"
                    : "Rainmeter necessário para aplicar skins (.rmskin)"}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                    rainmeterControl?.rainmeter_running
                      ? "border-emerald-500/40 bg-emerald-500/18 text-emerald-300"
                      : rainmeterState?.rainmeter_installed
                        ? "border-white/15 bg-white/[0.05] text-zinc-300"
                        : "border-amber-500/35 bg-amber-500/12 text-amber-200"
                  }`}
                >
                  {rainmeterControl?.rainmeter_running
                    ? "Rodando"
                    : rainmeterState?.rainmeter_installed
                      ? "Parado"
                      : "Não encontrado"}
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                {rainmeterControl?.rainmeter_running
                  ? "Clique em 'Baixar & Instalar (.rmskin)' em qualquer skin abaixo ou use o painel interligado em tempo real."
                  : rainmeterState?.rainmeter_installed
                    ? "Inicie o Rainmeter para exibir os controles interligados aqui."
                    : "Instale o Rainmeter oficial via WinGet com 1 clique para usar o Mond original dos seus vídeos, JaxCore, Droptop e visualizadores de música."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!rainmeterState?.rainmeter_installed ? (
                <button
                  type="button"
                  disabled={busyHubId === "Rainmeter.Rainmeter"}
                  onClick={() => onInstallHubTool("Rainmeter.Rainmeter")}
                  className="sett-btn inline-flex items-center gap-1.5 rounded-lg bg-[#e5a93c] px-3.5 py-2 text-xs font-semibold text-[#12100b] hover:bg-[#f0b84f] disabled:opacity-50 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>
                    {busyHubId === "Rainmeter.Rainmeter"
                      ? "Instalando..."
                      : "Instalar Rainmeter via WinGet"}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onLaunchRainmeter}
                  className="sett-btn inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Abrir Rainmeter</span>
                </button>
              )}
              <button
                type="button"
                onClick={onRefreshRainmeter}
                disabled={loadingRainmeter}
                aria-label="Atualizar lista de skins Rainmeter"
                className="sett-btn inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#e5a93c]/40 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loadingRainmeter ? "animate-spin" : ""}`}
                />
                <span>Atualizar lista</span>
              </button>
            </div>
          </div>

          {/* Interligação em tempo real — SOMENTE quando Rainmeter está rodando */}
          {rainmeterControl?.rainmeter_running && (
            <section className="sett-panel rounded-xl p-4 space-y-4 border-emerald-500/25">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <SlidersHorizontal className="h-4 w-4 text-[#e5a93c]" />
                    <h2 className="text-sm font-semibold text-zinc-50">
                      Controle do Rainmeter (Interligado ao SettUp)
                    </h2>
                    <span className="rounded-full border border-emerald-500/35 bg-emerald-500/14 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                      Rodando
                    </span>
                  </div>
                  <p className="text-xs text-zinc-400">
                    Ligue ou desligue suas skins instaladas e edite variáveis das skins ativas em tempo real sem abrir arquivos .ini.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onRunRainmeterBang("refresh")}
                    className="sett-btn inline-flex items-center gap-1.5 rounded-lg border border-[#e5a93c]/35 bg-[#e5a93c]/14 px-2.5 py-1.5 text-[11px] font-semibold text-[#f7d288] hover:bg-[#e5a93c]/25 cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Recarregar Skins</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRunRainmeterBang("manage")}
                    className="sett-btn inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 hover:border-white/25 cursor-pointer"
                  >
                    <Settings2 className="h-3 w-3" />
                    <span>Gerenciador</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRunRainmeterBang("quit")}
                    className="sett-btn inline-flex items-center gap-1.5 rounded-lg border border-[#c9384a]/40 bg-[#c9384a]/14 px-2.5 py-1.5 text-[11px] font-medium text-rose-100 hover:bg-[#c9384a]/28 cursor-pointer"
                  >
                    <Power className="h-3 w-3" />
                    <span>Encerrar</span>
                  </button>
                </div>
              </div>

              {/* Configurador Rápido do Mond — SOMENTE se Mond estiver ativo */}
              {mondIsActive && rainmeterControl.mond_installed && mondDraft && (
                <div className="rounded-xl border border-[#e5a93c]/25 bg-black/25 p-4 space-y-3">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="text-xs font-semibold uppercase tracking-wider text-[#f7d288]">
                      Configurador Rápido do Mond
                    </div>
                    <button
                      type="button"
                      disabled={savingMond}
                      onClick={() => onSaveMondSettings(mondDraft)}
                      className="sett-btn rounded-lg bg-[#e5a93c] px-3 py-1.5 text-[11px] font-semibold text-[#12100b] hover:bg-[#f0b84f] disabled:opacity-50 cursor-pointer"
                    >
                      {savingMond ? "Aplicando..." : "Aplicar no Mond agora"}
                    </button>
                  </div>

                  <div className="grid gap-3 md:grid-cols-2 lg:grid-cols-4">
                    <div className="space-y-1">
                      <span className="text-[11px] text-zinc-400">Idioma</span>
                      <div className="grid grid-cols-2 gap-1">
                        {(
                          [
                            ["Portuguese", "PT-BR"],
                            ["English", "EN"],
                          ] as const
                        ).map(([code, lbl]) => (
                          <button
                            key={code}
                            type="button"
                            onClick={() =>
                              setMondDraft({ ...mondDraft, language: code })
                            }
                            className={`rounded-lg border py-1 text-[11px] font-medium cursor-pointer ${
                              mondDraft.language === code
                                ? "border-[#e5a93c]/50 bg-[#e5a93c]/18 text-[#f7d288]"
                                : "border-white/10 bg-black/30 text-zinc-300"
                            }`}
                          >
                            {lbl}
                          </button>
                        ))}
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[11px] text-zinc-400">Formato</span>
                      <div className="grid grid-cols-2 gap-1">
                        <button
                          type="button"
                          onClick={() =>
                            setMondDraft({ ...mondDraft, use_24h: true })
                          }
                          className={`rounded-lg border py-1 text-[11px] font-medium cursor-pointer ${
                            mondDraft.use_24h
                              ? "border-[#e5a93c]/50 bg-[#e5a93c]/18 text-[#f7d288]"
                              : "border-white/10 bg-black/30 text-zinc-300"
                          }`}
                        >
                          24h
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            setMondDraft({ ...mondDraft, use_24h: false })
                          }
                          className={`rounded-lg border py-1 text-[11px] font-medium cursor-pointer ${
                            !mondDraft.use_24h
                              ? "border-[#e5a93c]/50 bg-[#e5a93c]/18 text-[#f7d288]"
                              : "border-white/10 bg-black/30 text-zinc-300"
                          }`}
                        >
                          12h
                        </button>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <span className="text-[11px] text-zinc-400">Cores</span>
                      <div className="flex items-center gap-2">
                        <label className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-[10px] text-zinc-300 cursor-pointer">
                          <input
                            type="color"
                            value={mondDraft.text_color_hex}
                            onChange={(e) =>
                              setMondDraft({
                                ...mondDraft,
                                text_color_hex: e.target.value,
                              })
                            }
                            className="h-3.5 w-3.5 bg-transparent cursor-pointer"
                          />
                          <span>Texto</span>
                        </label>
                        <label className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-black/30 px-2 py-1 text-[10px] text-zinc-300 cursor-pointer">
                          <input
                            type="color"
                            value={mondDraft.button_color_hex}
                            onChange={(e) =>
                              setMondDraft({
                                ...mondDraft,
                                button_color_hex: e.target.value,
                              })
                            }
                            className="h-3.5 w-3.5 bg-transparent cursor-pointer"
                          />
                          <span>Destaque</span>
                        </label>
                      </div>
                    </div>

                    <div className="space-y-1">
                      <div className="flex items-center justify-between text-[11px]">
                        <span className="text-zinc-400">Escala do Relógio</span>
                        <span className="font-mono text-zinc-200">
                          {mondDraft.scale.toFixed(2)}x
                        </span>
                      </div>
                      <input
                        type="range"
                        min={0.6}
                        max={2.0}
                        step={0.05}
                        value={mondDraft.scale}
                        onChange={(e) =>
                          setMondDraft({
                            ...mondDraft,
                            scale: Number(e.target.value),
                          })
                        }
                        className="w-full accent-[#e5a93c] cursor-pointer"
                      />
                    </div>
                  </div>
                </div>
              )}

              {/* Configurador de Outras Skins Ativas (ex.: Cleartext, Monstercat, Polybar...) */}
              {rainmeterPackVars.length > 0 && (
                <div className="space-y-2.5 border-t border-white/[0.06] pt-3">
                  <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Configurador de Outras Skins Ativas
                  </div>
                  <div className="grid gap-3 md:grid-cols-2">
                    {rainmeterPackVars.map((pack) => {
                      const draft = packVarDrafts[pack.pack] ?? pack.variables;
                      return (
                        <div
                          key={pack.pack}
                          className="rounded-xl border border-white/[0.08] bg-black/25 p-3.5 space-y-3"
                        >
                          <div className="flex items-center justify-between gap-2">
                            <div>
                              <div className="text-xs font-semibold text-zinc-100">
                                {pack.pack}
                              </div>
                              <div className="font-mono text-[10px] text-zinc-500">
                                {pack.file_label}
                              </div>
                            </div>
                            <button
                              type="button"
                              disabled={savingPackVars === pack.pack}
                              onClick={() =>
                                onSaveRainmeterPackVars(
                                  pack.pack,
                                  pack.file_path,
                                  draft,
                                )
                              }
                              className="sett-btn rounded-lg bg-[#e5a93c] px-2.5 py-1 text-[10px] font-semibold text-[#12100b] hover:bg-[#f0b84f] disabled:opacity-50 cursor-pointer"
                            >
                              {savingPackVars === pack.pack
                                ? "Aplicando..."
                                : "Aplicar na Skin"}
                            </button>
                          </div>

                          <div className="grid gap-2 sm:grid-cols-2">
                            {draft.map((v, idx) => (
                              <div key={v.key} className="space-y-1">
                                <label className="block text-[10px] text-zinc-400">
                                  {v.label}
                                </label>
                                {v.kind === "color" ? (
                                  <div className="flex items-center gap-2 rounded-lg border border-white/10 bg-black/30 px-2 py-1">
                                    <input
                                      type="color"
                                      value={v.value}
                                      onChange={(e) => {
                                        const next = [...draft];
                                        next[idx] = {
                                          ...v,
                                          value: e.target.value,
                                        };
                                        setPackVarDrafts((prev) => ({
                                          ...prev,
                                          [pack.pack]: next,
                                        }));
                                      }}
                                      className="h-4 w-5 bg-transparent cursor-pointer"
                                    />
                                    <span className="font-mono text-[10px] text-zinc-300">
                                      {v.value.toUpperCase()}
                                    </span>
                                  </div>
                                ) : (
                                  <input
                                    type={v.kind === "number" ? "number" : "text"}
                                    step={v.kind === "number" ? "any" : undefined}
                                    value={v.value}
                                    onChange={(e) => {
                                      const next = [...draft];
                                      next[idx] = {
                                        ...v,
                                        value: e.target.value,
                                      };
                                      setPackVarDrafts((prev) => ({
                                        ...prev,
                                        [pack.pack]: next,
                                      }));
                                    }}
                                    className="w-full rounded-lg border border-white/10 bg-black/35 px-2.5 py-1 text-[11px] text-zinc-100 focus:border-[#e5a93c]/50 focus:outline-none"
                                  />
                                )}
                              </div>
                            ))}
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {/* Lista de Skins Instaladas (Ativar / Desativar) */}
              {groupedInstalledConfigs.length > 0 && (
                <div className="space-y-2.5 border-t border-white/[0.06] pt-3">
                  <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                    Skins Instaladas (Ativar / Desativar em 1 clique)
                  </div>
                  <div className="grid gap-2.5 md:grid-cols-2">
                    {groupedInstalledConfigs.map(([pack, list]) => (
                      <div
                        key={pack}
                        className="rounded-xl border border-white/[0.08] bg-black/20 p-3 space-y-2"
                      >
                        <div className="text-xs font-semibold text-zinc-200">
                          {pack}
                        </div>
                        <div className="space-y-1.5">
                          {list.map((cfg) => (
                            <div
                              key={`${cfg.config_name}\\${cfg.ini_file}`}
                              className="flex items-center justify-between gap-2 text-[11px]"
                            >
                              <span className="truncate text-zinc-300">
                                {cfg.label}
                              </span>
                              <ToggleSwitch
                                checked={cfg.active}
                                disabled={
                                  busyRainmeterConfig === cfg.config_name
                                }
                                label={`Alternar ${cfg.pack} ${cfg.label}`}
                                onChange={(next) =>
                                  onToggleRainmeterConfig(cfg, next)
                                }
                              />
                            </div>
                          ))}
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}
            </section>
          )}

          {!rainmeterState && loadingRainmeter ? (
            <div className="sett-panel rounded-xl py-12 text-center text-xs text-zinc-400">
              Verificando Rainmeter e pasta de skins...
            </div>
          ) : (
            groupedSkins.map(([category, skins]) => (
              <section key={category} className="space-y-2.5">
                <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  {category}
                </h2>
                <div className="grid gap-3 md:grid-cols-2">
                  {skins.map((skin) => {
                    const busy = busyRainmeterId === skin.id;
                    const isMond = skin.id === "mond";
                    return (
                      <div
                        key={skin.id}
                        className="sett-panel sett-panel-hover flex flex-col justify-between gap-3 rounded-xl p-4"
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-sm font-semibold text-zinc-50">
                                  {skin.name}
                                </h3>
                                <span className="rounded-full border border-[#e5a93c]/35 bg-[#e5a93c]/14 px-2 py-0.5 text-[10px] font-medium text-[#f7d288]">
                                  {skin.badge}
                                </span>
                              </div>
                              <div className="mt-0.5 text-[11px] text-zinc-500">
                                por {skin.author}
                              </div>
                            </div>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-medium shrink-0 ${
                                skin.installed
                                  ? "border-emerald-500/35 bg-emerald-500/14 text-emerald-300"
                                  : "border-white/10 bg-white/[0.04] text-zinc-400"
                              }`}
                            >
                              {skin.installed ? "Instalado" : "Disponível"}
                            </span>
                          </div>

                          <p className="text-xs leading-relaxed text-zinc-300">
                            {skin.description}
                          </p>

                          {isMond && rainmeterState?.mond_translated_ptbr && (
                            <div>
                              <span className="inline-flex items-center gap-1 rounded-full border border-emerald-500/35 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                                <CheckCircle2 className="h-3 w-3" />
                                Traduzido PT-BR
                              </span>
                            </div>
                          )}
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                          <button
                            type="button"
                            onClick={() => void openUrl(skin.source_url)}
                            aria-label={`Abrir página oficial de ${skin.name}`}
                            className="sett-btn inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 hover:border-white/25 hover:text-white cursor-pointer"
                          >
                            <ExternalLink className="h-3 w-3" />
                            <span>Página Oficial</span>
                          </button>

                          <div className="flex flex-wrap items-center gap-2">
                            {isMond && (
                              <button
                                type="button"
                                disabled={!skin.installed || translatingMond}
                                title={
                                  skin.installed
                                    ? "Cria Language\\Portuguese.inc e ativa no Mond automaticamente (sem acentos para preservar a fonte Anurati)."
                                    : "Instale o Mond primeiro para aplicar a tradução PT-BR."
                                }
                                onClick={onTranslateMond}
                                className="sett-btn inline-flex items-center gap-1.5 rounded-lg border border-sky-500/35 bg-sky-500/14 px-2.5 py-1.5 text-[11px] font-semibold text-sky-200 hover:bg-sky-500/24 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                              >
                                <Languages className="h-3.5 w-3.5" />
                                <span>
                                  {translatingMond
                                    ? "Traduzindo..."
                                    : "Traduzir Mond para PT-BR"}
                                </span>
                              </button>
                            )}

                            <button
                              type="button"
                              disabled={busy}
                              aria-label={`Baixar e instalar ${skin.name}`}
                              onClick={() => onInstallRainmeterSkin(skin.id)}
                              className="sett-btn inline-flex items-center gap-1.5 rounded-lg border border-[#e5a93c]/40 bg-[#e5a93c]/16 px-3 py-1.5 text-[11px] font-semibold text-[#f7d288] hover:bg-[#e5a93c]/28 disabled:opacity-50 cursor-pointer"
                            >
                              <Download className="h-3.5 w-3.5" />
                              <span>
                                {busy
                                  ? "Baixando..."
                                  : "Baixar & Instalar (.rmskin)"}
                              </span>
                            </button>
                          </div>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))
          )}

          {rainmeterState?.skins_dir && (
            <p className="px-1 text-[11px] text-zinc-500">
              Pasta monitorada:{" "}
              <code className="text-zinc-400">{rainmeterState.skins_dir}</code>
            </p>
          )}
        </div>
      )}

      {/* 4. MODS WINDHAWK */}
      {subTab === "windhawk" && (
        <div key="windhawk" className="animate-page-enter space-y-4">
          <div
            className={`sett-panel rounded-xl p-4 flex flex-wrap items-center justify-between gap-3 ${
              windhawkIsInstalled
                ? "border-emerald-500/30 bg-emerald-500/[0.05]"
                : "border-[#e5a93c]/35 bg-[#e5a93c]/[0.06]"
            }`}
          >
            <div className="space-y-0.5 max-w-xl">
              <div className="flex flex-wrap items-center gap-2">
                <Wrench className="h-4 w-4 text-[#e5a93c]" />
                <span className="text-sm font-semibold text-zinc-50">
                  {windhawkIsInstalled
                    ? "Windhawk instalado e pronto!"
                    : "Windhawk necessário para instalar mods do Windows 11"}
                </span>
                <span
                  className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                    windhawkIsRunning
                      ? "border-emerald-500/40 bg-emerald-500/18 text-emerald-300"
                      : windhawkIsInstalled
                        ? "border-white/15 bg-white/[0.05] text-zinc-300"
                        : "border-amber-500/35 bg-amber-500/12 text-amber-200"
                  }`}
                >
                  {windhawkIsRunning
                    ? "Rodando"
                    : windhawkIsInstalled
                      ? "Parado"
                      : "Não encontrado"}
                </span>
              </div>
              <p className="text-xs text-zinc-400">
                {windhawkIsRunning
                  ? "Todos os mods que você baixar no Windhawk aparecem automaticamente no painel interligado abaixo."
                  : windhawkIsInstalled
                    ? "Inicie o Windhawk para exibir os controles interligados e sincronizar seus mods."
                    : "Os mods do Windhawk são open-source e 100% reversíveis. Instale via WinGet abaixo para usar os 8 recomendados."}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-2">
              {!windhawkIsInstalled ? (
                <button
                  type="button"
                  disabled={busyHubId === "RamenSoftware.Windhawk"}
                  onClick={() => onInstallHubTool("RamenSoftware.Windhawk")}
                  className="sett-btn inline-flex items-center gap-1.5 rounded-lg bg-[#e5a93c] px-3.5 py-2 text-xs font-semibold text-[#12100b] hover:bg-[#f0b84f] disabled:opacity-50 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>
                    {busyHubId === "RamenSoftware.Windhawk"
                      ? "Instalando..."
                      : "Instalar Windhawk via WinGet"}
                  </span>
                </button>
              ) : (
                <button
                  type="button"
                  onClick={onLaunchWindhawk}
                  className="sett-btn inline-flex items-center gap-1.5 rounded-lg border border-emerald-500/35 bg-emerald-500/15 px-3 py-1.5 text-xs font-semibold text-emerald-200 hover:bg-emerald-500/25 cursor-pointer"
                >
                  <Play className="h-3.5 w-3.5" />
                  <span>Abrir Windhawk</span>
                </button>
              )}
              <button
                type="button"
                onClick={onRefreshWindhawk}
                disabled={loadingWindhawk}
                aria-label="Atualizar lista de mods Windhawk"
                className="sett-btn inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#e5a93c]/40 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loadingWindhawk ? "animate-spin" : ""}`}
                />
                <span>Atualizar lista</span>
              </button>
            </div>
          </div>

          {/* Controle do Windhawk (Interligado ao SettUp) — SOMENTE quando rodando */}
          {windhawkIsRunning && windhawkControl && (
            <section className="sett-panel rounded-xl p-4 space-y-4 border-emerald-500/25">
              <div className="flex flex-wrap items-center justify-between gap-3">
                <div className="space-y-0.5">
                  <div className="flex flex-wrap items-center gap-2">
                    <SlidersHorizontal className="h-4 w-4 text-[#e5a93c]" />
                    <h2 className="text-sm font-semibold text-zinc-50">
                      Controle do Windhawk (Interligado ao SettUp)
                    </h2>
                    <span className="rounded-full border border-emerald-500/35 bg-emerald-500/14 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                      Rodando
                    </span>
                    {windhawkControl.version && (
                      <span className="rounded-full border border-white/12 bg-white/[0.05] px-2 py-0.5 font-mono text-[10px] text-zinc-300">
                        v{windhawkControl.version}
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-400">
                    Sincronizado automaticamente com{" "}
                    <code className="text-zinc-300">
                      {windhawkControl.is_portable
                        ? "instalação portátil"
                        : "HKLM\\SOFTWARE\\Windhawk"}
                    </code>{" "}
                    ao abrir esta aba ou voltar para o SettUp.
                  </p>
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <button
                    type="button"
                    onClick={() => onRunWindhawkAction("open")}
                    className="sett-btn inline-flex items-center gap-1 rounded-lg border border-emerald-500/35 bg-emerald-500/14 px-2.5 py-1.5 text-[11px] font-semibold text-emerald-200 hover:bg-emerald-500/24 cursor-pointer"
                  >
                    <Play className="h-3 w-3" />
                    <span>Abrir Windhawk</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRunWindhawkAction("restart_tray")}
                    className="sett-btn inline-flex items-center gap-1 rounded-lg border border-[#e5a93c]/35 bg-[#e5a93c]/14 px-2.5 py-1.5 text-[11px] font-semibold text-[#f7d288] hover:bg-[#e5a93c]/25 cursor-pointer"
                  >
                    <RefreshCw className="h-3 w-3" />
                    <span>Reiniciar Bandeja</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRunWindhawkAction("safe_mode")}
                    className="sett-btn inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 hover:border-white/25 cursor-pointer"
                  >
                    <ShieldAlert className="h-3 w-3" />
                    <span>Modo Seguro</span>
                  </button>
                  <button
                    type="button"
                    onClick={() => onRunWindhawkAction("exit")}
                    className="sett-btn inline-flex items-center gap-1 rounded-lg border border-[#c9384a]/40 bg-[#c9384a]/14 px-2.5 py-1.5 text-[11px] font-medium text-rose-100 hover:bg-[#c9384a]/28 cursor-pointer"
                  >
                    <Power className="h-3 w-3" />
                    <span>Encerrar</span>
                  </button>
                </div>
              </div>

              {!windhawkControl.can_write_settings && !isAdmin && (
                <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-amber-500/35 bg-amber-500/12 px-3.5 py-2.5 text-[11px] text-amber-100">
                  <div className="flex items-center gap-2">
                    <ShieldAlert className="h-4 w-4 shrink-0 text-amber-300" />
                    <span>
                      A leitura e sincronização funcionam sem Admin. Para{" "}
                      <strong>ativar, desativar ou editar mods</strong> no{" "}
                      <code className="text-amber-200">HKLM\SOFTWARE\Windhawk</code>, reinicie o SettUp como Administrador.
                    </span>
                  </div>
                  <button
                    type="button"
                    onClick={onRelaunchAdmin}
                    className="sett-btn rounded-lg bg-amber-400 px-3 py-1 text-[11px] font-semibold text-[#1a1508] hover:bg-amber-300 cursor-pointer"
                  >
                    Reiniciar como Admin
                  </button>
                </div>
              )}

              {/* Lista dinâmica de mods instalados no Windhawk */}
              <div className="space-y-2.5 border-t border-white/[0.06] pt-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="text-xs font-semibold uppercase tracking-wider text-[#f7d288]">
                    Seus Mods Instalados no Windhawk (Sincronizado automaticamente)
                  </div>
                  <button
                    type="button"
                    onClick={onRefreshWindhawk}
                    disabled={loadingWindhawk}
                    className="sett-btn inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[10px] font-medium text-zinc-200 hover:border-[#e5a93c]/40 disabled:opacity-50 cursor-pointer"
                  >
                    <RefreshCw
                      className={`h-3 w-3 ${loadingWindhawk ? "animate-spin" : ""}`}
                    />
                    <span>Sincronizar Mods</span>
                  </button>
                </div>

                {windhawkControl.installed_mods.length === 0 ? (
                  <div className="rounded-xl border border-dashed border-white/15 bg-black/20 px-4 py-6 text-center text-xs text-zinc-400 space-y-1">
                    <p className="font-medium text-zinc-200">
                      Nenhum mod instalado no Windhawk ainda.
                    </p>
                    <p>
                      Clique em <strong>Abrir no Windhawk</strong> em qualquer mod recomendado abaixo (ou baixe qualquer mod na aba <em>Explore</em> do Windhawk). Assim que voltar para o SettUp, ele aparecerá aqui automaticamente!
                    </p>
                  </div>
                ) : (
                  <div className="space-y-2.5">
                    {windhawkControl.installed_mods.map((mod) => {
                      const isExpanded = expandedWhModId === mod.id && mod.enabled;
                      const draft =
                        whSettingDrafts[mod.id] ??
                        mod.settings.map((s) => ({ ...s }));
                      const busyToggle = busyWindhawkModId === mod.id;
                      const savingMod = savingWindhawkSettings === mod.id;

                      return (
                        <div
                          key={mod.id}
                          className="rounded-xl border border-white/10 bg-black/25 p-3.5 space-y-3"
                        >
                          <div className="flex flex-wrap items-center justify-between gap-3">
                            <div className="min-w-0 flex-1 space-y-1">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="text-sm font-semibold text-zinc-100">
                                  {mod.name}
                                </span>
                                <span
                                  className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                                    mod.enabled
                                      ? "border-emerald-500/35 bg-emerald-500/14 text-emerald-300"
                                      : "border-white/10 bg-white/[0.04] text-zinc-400"
                                  }`}
                                >
                                  {mod.enabled ? "Ativo" : "Desativado"}
                                </span>
                                {!mod.is_curated && (
                                  <span className="rounded-full border border-sky-500/35 bg-sky-500/12 px-2 py-0.5 text-[10px] font-medium text-sky-200">
                                    Biblioteca Windhawk
                                  </span>
                                )}
                                {mod.version && (
                                  <span className="font-mono text-[10px] text-zinc-500">
                                    v{mod.version}
                                  </span>
                                )}
                              </div>
                              <div className="font-mono text-[10px] text-zinc-500">
                                {mod.id}
                                {mod.author ? ` • por ${mod.author}` : ""}
                              </div>
                            </div>

                            <div className="flex flex-wrap items-center gap-2">
                              {mod.enabled &&
                                (mod.presets.length > 0 ||
                                  mod.settings.length > 0) && (
                                  <button
                                    type="button"
                                    onClick={() =>
                                      setExpandedWhModId((curr) =>
                                        curr === mod.id ? null : mod.id,
                                      )
                                    }
                                    className="sett-btn inline-flex items-center gap-1 rounded-lg border border-[#e5a93c]/35 bg-[#e5a93c]/14 px-2.5 py-1.5 text-[11px] font-semibold text-[#f7d288] hover:bg-[#e5a93c]/24 cursor-pointer"
                                  >
                                    <Settings2 className="h-3 w-3" />
                                    <span>Configurar</span>
                                    {isExpanded ? (
                                      <ChevronUp className="h-3 w-3" />
                                    ) : (
                                      <ChevronDown className="h-3 w-3" />
                                    )}
                                  </button>
                                )}
                              <button
                                type="button"
                                onClick={() => onOpenWindhawkMod(mod.id)}
                                className="sett-btn inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.04] px-2.5 py-1.5 text-[11px] text-zinc-200 hover:border-white/25 cursor-pointer"
                              >
                                <ExternalLink className="h-3 w-3" />
                                <span>Abrir no Windhawk</span>
                              </button>
                              <ToggleSwitch
                                checked={mod.enabled}
                                disabled={
                                  busyToggle || !windhawkControl.can_write_settings
                                }
                                label={`Alternar mod Windhawk ${mod.name}`}
                                onChange={(next) =>
                                  onToggleWindhawkMod(mod.id, next)
                                }
                              />
                            </div>
                          </div>

                          {/* Editor inline — SOMENTE quando mod está ATIVO */}
                          {isExpanded && (
                            <div className="space-y-3 border-t border-white/[0.07] pt-3">
                              {mod.presets.length > 0 && (
                                <div className="space-y-1.5">
                                  <div className="text-[11px] font-medium text-zinc-400">
                                    Presets Rápidos
                                  </div>
                                  <div className="flex flex-wrap gap-1.5">
                                    {mod.presets.map((preset) => (
                                      <button
                                        key={preset.id}
                                        type="button"
                                        disabled={
                                          savingMod ||
                                          !windhawkControl.can_write_settings
                                        }
                                        title={preset.description}
                                        onClick={() => {
                                          const merged = mergeWindhawkSettings(
                                            draft,
                                            preset.settings,
                                          );
                                          setWhSettingDrafts((prev) => ({
                                            ...prev,
                                            [mod.id]: merged,
                                          }));
                                          onSaveWindhawkModSettings(
                                            mod.id,
                                            merged,
                                          );
                                        }}
                                        className="sett-btn rounded-lg border border-[#e5a93c]/30 bg-[#e5a93c]/12 px-2.5 py-1 text-[11px] font-medium text-[#f7d288] hover:bg-[#e5a93c]/24 disabled:opacity-45 cursor-pointer"
                                      >
                                        {preset.label}
                                      </button>
                                    ))}
                                  </div>
                                </div>
                              )}

                              {draft.length > 0 && (
                                <div className="space-y-2">
                                  <div className="flex items-center justify-between gap-2">
                                    <span className="text-[11px] font-medium text-zinc-400">
                                      Configurações do Mod (HKLM\...\Settings)
                                    </span>
                                    <button
                                      type="button"
                                      disabled={
                                        savingMod ||
                                        !windhawkControl.can_write_settings
                                      }
                                      onClick={() =>
                                        onSaveWindhawkModSettings(mod.id, draft)
                                      }
                                      className="sett-btn rounded-lg bg-[#e5a93c] px-3 py-1 text-[11px] font-semibold text-[#12100b] hover:bg-[#f0b84f] disabled:opacity-50 cursor-pointer"
                                    >
                                      {savingMod
                                        ? "Aplicando..."
                                        : "Aplicar no Windhawk"}
                                    </button>
                                  </div>
                                  <div className="grid gap-2 sm:grid-cols-2">
                                    {draft.map((entry, idx) => (
                                      <div key={entry.key} className="space-y-1">
                                        <label className="flex items-center justify-between text-[10px] text-zinc-400">
                                          <span className="truncate font-mono">
                                            {entry.key}
                                          </span>
                                          <span className="text-zinc-500">
                                            {entry.value_type}
                                          </span>
                                        </label>
                                        <input
                                          type={
                                            entry.value_type === "dword"
                                              ? "number"
                                              : "text"
                                          }
                                          value={entry.value}
                                          disabled={
                                            !windhawkControl.can_write_settings
                                          }
                                          onChange={(e) => {
                                            const next = [...draft];
                                            next[idx] = {
                                              ...entry,
                                              value: e.target.value,
                                            };
                                            setWhSettingDrafts((prev) => ({
                                              ...prev,
                                              [mod.id]: next,
                                            }));
                                          }}
                                          className="w-full rounded-lg border border-white/10 bg-black/40 px-2.5 py-1.5 text-[11px] font-mono text-zinc-100 focus:border-[#e5a93c]/50 focus:outline-none disabled:opacity-50"
                                        />
                                      </div>
                                    ))}
                                  </div>
                                </div>
                              )}
                            </div>
                          )}
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            </section>
          )}

          <div className="rounded-xl border border-sky-500/20 bg-sky-500/5 px-4 py-2.5 text-[11px] text-sky-100/90">
            <strong>Como instalar/reverter um mod:</strong> clique em{" "}
            <strong>Abrir no Windhawk</strong> (ou copie o ID e cole em{" "}
            <em>Explore</em> no Windhawk), depois clique em <em>Install</em>.
            Qualquer mod que você baixar aparece automaticamente no painel acima.
          </div>

          {!windhawkState && loadingWindhawk ? (
            <div className="sett-panel rounded-xl py-12 text-center text-xs text-zinc-400">
              Verificando Windhawk e mods instalados...
            </div>
          ) : (
            groupedMods.map(([category, mods]) => (
              <section key={category} className="space-y-2.5">
                <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  {category}
                </h2>
                <div className="grid gap-3 md:grid-cols-2">
                  {mods.map((mod) => {
                    const busy = busyWindhawkId === mod.id;
                    const copied = copiedModId === mod.id;
                    const liveEnabled = installedWhMap.get(
                      mod.id.toLowerCase(),
                    );
                    const isInstalled =
                      liveEnabled !== undefined || mod.installed;
                    return (
                      <div
                        key={mod.id}
                        className="sett-panel sett-panel-hover flex flex-col justify-between gap-3 rounded-xl p-4"
                      >
                        <div className="space-y-2">
                          <div className="flex items-start justify-between gap-2">
                            <div>
                              <div className="flex flex-wrap items-center gap-2">
                                <h3 className="text-sm font-semibold text-zinc-50">
                                  {mod.name}
                                </h3>
                                {mod.recommended && (
                                  <span className="inline-flex items-center gap-1 rounded-full border border-[#e5a93c]/35 bg-[#e5a93c]/14 px-2 py-0.5 text-[10px] font-medium text-[#f7d288]">
                                    <Star className="h-2.5 w-2.5" />
                                    Recomendado
                                  </span>
                                )}
                              </div>
                              <div className="mt-0.5 font-mono text-[10px] text-zinc-500">
                                {mod.id} • por {mod.author}
                              </div>
                            </div>
                            <span
                              className={`rounded-full border px-2 py-0.5 text-[10px] font-medium shrink-0 ${
                                isInstalled
                                  ? liveEnabled === false
                                    ? "border-amber-500/35 bg-amber-500/12 text-amber-200"
                                    : "border-emerald-500/35 bg-emerald-500/14 text-emerald-300"
                                  : "border-white/10 bg-white/[0.04] text-zinc-400"
                              }`}
                            >
                              {isInstalled
                                ? liveEnabled === false
                                  ? "Instalado (Off)"
                                  : "Ativo"
                                : "Disponível"}
                            </span>
                          </div>

                          <p className="text-xs leading-relaxed text-zinc-300">
                            {mod.description}
                          </p>
                        </div>

                        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-white/[0.06] pt-3">
                          <div className="flex items-center gap-1.5">
                            <button
                              type="button"
                              onClick={() => void handleCopyModId(mod.id)}
                              aria-label={`Copiar ID do mod ${mod.name}`}
                              className="sett-btn inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 hover:border-white/25 hover:text-white cursor-pointer"
                            >
                              {copied ? (
                                <>
                                  <Check className="h-3 w-3 text-emerald-400" />
                                  <span className="text-emerald-300">
                                    Copiado!
                                  </span>
                                </>
                              ) : (
                                <>
                                  <Copy className="h-3 w-3" />
                                  <span>Copiar ID</span>
                                </>
                              )}
                            </button>
                            <button
                              type="button"
                              onClick={() => void openUrl(mod.web_url)}
                              aria-label={`Ver detalhes de ${mod.name}`}
                              className="sett-btn inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1.5 text-[11px] font-medium text-zinc-300 hover:border-white/25 hover:text-white cursor-pointer"
                            >
                              <ExternalLink className="h-3 w-3" />
                              <span>Ver detalhes</span>
                            </button>
                          </div>

                          <button
                            type="button"
                            disabled={!windhawkIsInstalled || busy}
                            title={
                              windhawkIsInstalled
                                ? "Abrir página do mod dentro do Windhawk"
                                : "Instale o Windhawk primeiro para abrir este mod."
                            }
                            onClick={() => onOpenWindhawkMod(mod.id)}
                            className="sett-btn inline-flex items-center gap-1.5 rounded-lg border border-[#e5a93c]/40 bg-[#e5a93c]/16 px-3 py-1.5 text-[11px] font-semibold text-[#f7d288] hover:bg-[#e5a93c]/28 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                          >
                            <Play className="h-3 w-3" />
                            <span>
                              {busy ? "Abrindo..." : "Abrir no Windhawk"}
                            </span>
                          </button>
                        </div>
                      </div>
                    );
                  })}
                </div>
              </section>
            ))
          )}
        </div>
      )}

      {/* 5. TEMA DO SETTUP */}
      {subTab === "theme" && (
        <div key="theme" className="animate-page-enter space-y-4">
          <div className="sett-panel rounded-xl p-4 flex items-center gap-2.5 text-xs text-zinc-300">
            <Sparkles className="h-4 w-4 text-[#e5a93c] shrink-0" />
            <span>
              Escolha a atmosfera visual do <strong>SettUp</strong>.
            </span>
          </div>

          <div className="grid gap-3 sm:grid-cols-2">
            {APP_THEMES.map((theme) => {
              const active = appTheme === theme.id;
              return (
                <button
                  key={theme.id}
                  type="button"
                  aria-label={`Tema ${theme.name}`}
                  onClick={() => onSelectAppTheme(theme.id)}
                  className={`sett-panel sett-btn flex flex-col gap-3 rounded-xl p-4 text-left cursor-pointer ${
                    active
                      ? "border-white/35 bg-white/[0.08]"
                      : "hover:border-white/20"
                  }`}
                >
                  <div
                    className="h-16 w-full rounded-lg border border-white/10 p-3 flex items-end justify-between"
                    style={{
                      background: `radial-gradient(circle at 18% 15%, ${theme.glowA}, transparent 55%), radial-gradient(circle at 85% 90%, ${theme.glowB}, transparent 55%), #0c0c12`,
                    }}
                  >
                    <div className="flex items-center gap-1.5">
                      <span
                        className="h-3.5 w-3.5 rounded-full shadow"
                        style={{ backgroundColor: theme.accent }}
                      />
                      <span
                        className="h-3.5 w-3.5 rounded-full shadow"
                        style={{ backgroundColor: theme.secondary }}
                      />
                    </div>
                    {active && (
                      <span className="inline-flex items-center gap-1 rounded-full bg-black/50 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                        <CheckCircle2 className="h-3 w-3" />
                        Ativo
                      </span>
                    )}
                  </div>
                  <div>
                    <div className="text-sm font-semibold text-zinc-100">
                      {theme.name}
                    </div>
                    <p className="mt-0.5 text-xs text-zinc-400">
                      {theme.description}
                    </p>
                  </div>
                </button>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
