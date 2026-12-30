import { useCallback, useEffect, useRef, useState } from "react";
import { listen } from "@tauri-apps/api/event";
import { Titlebar } from "./components/Titlebar";
import { Sidebar, type TabId } from "./components/Sidebar";
import { ToastContainer, type ToastItem, type ToastKind } from "./components/Toast";
import { CommandPalette } from "./components/CommandPalette";
import { OnboardingModal } from "./components/OnboardingModal";
import { DashboardPage } from "./pages/DashboardPage";
import { CleanerPage } from "./pages/CleanerPage";
import { StartupPage } from "./pages/StartupPage";
import { TweaksPage } from "./pages/TweaksPage";
import {
  PersonalizationPage,
  type PersonalizationSubTab,
} from "./pages/PersonalizationPage";
import { WallpaperPage, type WallpaperSubTab } from "./pages/WallpaperPage";
import { AppsPage } from "./pages/AppsPage";
import { HealthPage } from "./pages/HealthPage";
import { AutomationPage } from "./pages/AutomationPage";
import { SafetyPage } from "./pages/SafetyPage";
import {
  applyAppTheme,
  loadSavedTheme,
  type AppThemeId,
} from "./lib/themes";
import {
  api,
  type AutomationConfig,
  type AutomationStatus,
  type BatteryHealthInfo,
  type CleanupCategory,
  type CleanupReport,
  type CommandOutputResult,
  type DiskXrayResult,
  type DnsLatencyResult,
  type GalleryDownloadRequest,
  type HistoryEntry,
  type HubLiveState,
  type HubToolItem,
  type MondSettings,
  type OldFileScanRequest,
  type OldFileScanResult,
  type PersonalizationItem,
  type PersonalizationState,
  type PowerPlan,
  type RainmeterActivePackVars,
  type RainmeterCatalogState,
  type RainmeterControlState,
  type RainmeterInstalledConfig,
  type RainmeterSkinVar,
  type StartupItem,
  type SystemOverview,
  type TrashFilesReport,
  type TweakItem,
  type WallpaperConfig,
  type WallpaperPlaybackState,
  type WallpaperStatus,
  type WindhawkCatalogState,
  type WindhawkControlState,
  type WindhawkModSettingEntry,
  type WingetListResult,
  type WingetUpgradeResult,
} from "./lib/tauri";

function errorMessage(err: unknown): string {
  if (typeof err === "string") return err;
  if (err instanceof Error) return err.message;
  return "Ocorreu um erro inesperado.";
}

export default function App() {
  const [activeTab, setActiveTab] = useState<TabId>("dashboard");
  const [overview, setOverview] = useState<SystemOverview | null>(null);
  const [loadingOverview, setLoadingOverview] = useState(false);

  const [battery, setBattery] = useState<BatteryHealthInfo | null>(null);
  const [loadingBattery, setLoadingBattery] = useState(false);

  const [cleanupCategories, setCleanupCategories] = useState<CleanupCategory[] | null>(
    null,
  );
  const [scanningCleanup, setScanningCleanup] = useState(false);
  const [cleaning, setCleaning] = useState(false);
  const [lastCleanupReport, setLastCleanupReport] = useState<CleanupReport | null>(
    null,
  );

  const [oldFilesResult, setOldFilesResult] = useState<OldFileScanResult | null>(
    null,
  );
  const [lastOldFileRequest, setLastOldFileRequest] =
    useState<OldFileScanRequest | null>(null);
  const [scanningOldFiles, setScanningOldFiles] = useState(false);
  const [trashingOldFiles, setTrashingOldFiles] = useState(false);
  const [lastTrashReport, setLastTrashReport] = useState<TrashFilesReport | null>(
    null,
  );

  const [xrayResult, setXrayResult] = useState<DiskXrayResult | null>(null);
  const [scanningXray, setScanningXray] = useState(false);

  const [startupItems, setStartupItems] = useState<StartupItem[]>([]);
  const [loadingStartup, setLoadingStartup] = useState(false);
  const [removingStartupKey, setRemovingStartupKey] = useState<string | null>(
    null,
  );

  const [tweaks, setTweaks] = useState<TweakItem[]>([]);
  const [powerPlans, setPowerPlans] = useState<PowerPlan[]>([]);
  const [busyTweakId, setBusyTweakId] = useState<string | null>(null);
  const [restoringAll, setRestoringAll] = useState(false);
  const [applyingProfile, setApplyingProfile] = useState(false);

  const [wingetList, setWingetList] = useState<WingetListResult | null>(null);
  const [loadingWinget, setLoadingWinget] = useState(false);
  const [upgradingAppId, setUpgradingAppId] = useState<string | null>(null);
  const [upgradingBatch, setUpgradingBatch] = useState(false);
  const [upgradeStatuses, setUpgradeStatuses] = useState<
    Record<string, WingetUpgradeResult>
  >({});

  const [dnsResults, setDnsResults] = useState<DnsLatencyResult[] | null>(null);
  const [testingDns, setTestingDns] = useState(false);
  const [flushingDns, setFlushingDns] = useState(false);
  const [runningCheck, setRunningCheck] = useState<string | null>(null);
  const [commandOutput, setCommandOutput] = useState<CommandOutputResult | null>(
    null,
  );

  const [history, setHistory] = useState<HistoryEntry[]>([]);
  const [creatingRestorePoint, setCreatingRestorePoint] = useState(false);
  const [revertingId, setRevertingId] = useState<string | null>(null);

  const [automationStatus, setAutomationStatus] =
    useState<AutomationStatus | null>(null);
  const [savingAutomation, setSavingAutomation] = useState(false);
  const [runningAutomation, setRunningAutomation] = useState(false);
  const [wingetUpdatesCount, setWingetUpdatesCount] = useState<number | null>(
    null,
  );
  const autoRunTriggered = useRef(false);

  const [personalization, setPersonalization] =
    useState<PersonalizationState | null>(null);
  const [personalizationSubTab, setPersonalizationSubTab] =
    useState<PersonalizationSubTab>("windows");
  const [busyPersonalizationId, setBusyPersonalizationId] = useState<
    string | null
  >(null);
  const [restoringPersonalization, setRestoringPersonalization] = useState(false);
  const [restartingExplorer, setRestartingExplorer] = useState(false);
  const [pendingExplorerRestart, setPendingExplorerRestart] = useState(false);

  const [hubTools, setHubTools] = useState<HubToolItem[] | null>(null);
  const [hubLiveControls, setHubLiveControls] = useState<HubLiveState | null>(
    null,
  );
  const [loadingHub, setLoadingHub] = useState(false);
  const [busyHubId, setBusyHubId] = useState<string | null>(null);
  const [busyHubLiveId, setBusyHubLiveId] = useState<string | null>(null);

  const [rainmeterState, setRainmeterState] =
    useState<RainmeterCatalogState | null>(null);
  const [rainmeterControl, setRainmeterControl] =
    useState<RainmeterControlState | null>(null);
  const [rainmeterPackVars, setRainmeterPackVars] = useState<
    RainmeterActivePackVars[]
  >([]);
  const [loadingRainmeter, setLoadingRainmeter] = useState(false);
  const [busyRainmeterId, setBusyRainmeterId] = useState<string | null>(null);
  const [busyRainmeterConfig, setBusyRainmeterConfig] = useState<string | null>(
    null,
  );
  const [savingMond, setSavingMond] = useState(false);
  const [savingPackVars, setSavingPackVars] = useState<string | null>(null);
  const [translatingMond, setTranslatingMond] = useState(false);

  const [windhawkState, setWindhawkState] =
    useState<WindhawkCatalogState | null>(null);
  const [windhawkControl, setWindhawkControl] =
    useState<WindhawkControlState | null>(null);
  const [loadingWindhawk, setLoadingWindhawk] = useState(false);
  const [busyWindhawkId, setBusyWindhawkId] = useState<string | null>(null);
  const [busyWindhawkModId, setBusyWindhawkModId] = useState<string | null>(
    null,
  );
  const [savingWindhawkSettings, setSavingWindhawkSettings] = useState<
    string | null
  >(null);

  const [wallpaperStatus, setWallpaperStatus] =
    useState<WallpaperStatus | null>(null);
  const [wallpaperSubTab, setWallpaperSubTab] =
    useState<WallpaperSubTab>("engine");
  const [savingWallpaper, setSavingWallpaper] = useState(false);
  const [pickingWallpaper, setPickingWallpaper] = useState(false);

  const [commandPaletteOpen, setCommandPaletteOpen] = useState(false);
  const [onboardingOpen, setOnboardingOpen] = useState(() => {
    try {
      return window.localStorage.getItem("settup_onboarding_seen_v1") !== "1";
    } catch {
      return false;
    }
  });

  const closeOnboarding = useCallback(() => {
    setOnboardingOpen(false);
    try {
      window.localStorage.setItem("settup_onboarding_seen_v1", "1");
    } catch {
      // ignora erro de storage
    }
  }, []);

  const [appTheme, setAppTheme] = useState<AppThemeId>(() => loadSavedTheme());

  useEffect(() => {
    applyAppTheme(appTheme);
  }, [appTheme]);

  useEffect(() => {
    const onKeyDown = (e: KeyboardEvent) => {
      if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === "k") {
        e.preventDefault();
        setCommandPaletteOpen((prev) => !prev);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, []);

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeq = useRef(1);

  const pushToast = useCallback(
    (
      kind: ToastKind,
      message: string,
      options?: { actionLabel?: string; onAction?: () => void },
    ) => {
      const id = toastSeq.current++;
      setToasts((prev) => [
        ...prev.slice(-3),
        {
          id,
          kind,
          message,
          actionLabel: options?.actionLabel,
          onAction: options?.onAction,
        },
      ]);
      window.setTimeout(() => {
        setToasts((prev) => prev.filter((t) => t.id !== id));
      }, options?.actionLabel ? 6500 : 4500);
    },
    [],
  );

  const dismissToast = useCallback((id: number) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const loadBattery = useCallback(async () => {
    setLoadingBattery(true);
    try {
      const info = await api.getBatteryHealth();
      setBattery(info);
    } catch {
      // Silencioso em inicialização caso WMI/powercfg falhe
    } finally {
      setLoadingBattery(false);
    }
  }, []);

  const loadOverview = useCallback(async () => {
    setLoadingOverview(true);
    try {
      const data = await api.getSystemOverview();
      setOverview(data);
      if (data.is_laptop) {
        void loadBattery();
      }
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setLoadingOverview(false);
    }
  }, [pushToast, loadBattery]);

  const loadStartup = useCallback(async () => {
    setLoadingStartup(true);
    try {
      const list = await api.listStartupItems();
      setStartupItems(list);
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setLoadingStartup(false);
    }
  }, [pushToast]);

  const loadTweaksAndPower = useCallback(async () => {
    try {
      const [tw, pp] = await Promise.all([api.listTweaks(), api.listPowerPlans()]);
      setTweaks(tw);
      setPowerPlans(pp);
    } catch (err) {
      pushToast("error", errorMessage(err));
    }
  }, [pushToast]);

  const loadHistory = useCallback(async () => {
    try {
      const entries = await api.getHistory();
      setHistory(entries);
    } catch (err) {
      pushToast("error", errorMessage(err));
    }
  }, [pushToast]);

  const loadAutomation = useCallback(async () => {
    try {
      const status = await api.getAutomationStatus();
      setAutomationStatus(status);
      if (status.config.last_winget_count != null) {
        setWingetUpdatesCount((curr) => curr ?? status.config.last_winget_count);
      }
    } catch {
      // Silencioso na inicialização
    }
  }, []);

  const loadPersonalization = useCallback(async () => {
    try {
      const st = await api.getPersonalizationState();
      setPersonalization(st);
    } catch {
      // Silencioso na inicialização
    }
  }, []);

  const loadHub = useCallback(async () => {
    setLoadingHub(true);
    try {
      const [tools, live] = await Promise.all([
        api.listCustomizationHub(),
        api.getHubLiveControls(),
      ]);
      setHubTools(tools);
      setHubLiveControls(live);
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setLoadingHub(false);
    }
  }, [pushToast]);

  const loadHubLiveOnly = useCallback(async () => {
    try {
      const live = await api.getHubLiveControls();
      setHubLiveControls(live);
    } catch {
      // silencioso no refresh de foco
    }
  }, []);

  const loadRainmeter = useCallback(async () => {
    setLoadingRainmeter(true);
    try {
      const [cat, ctrl, vars] = await Promise.all([
        api.listRainmeterSkins(),
        api.getRainmeterControlState(),
        api.getActiveRainmeterPackVars(),
      ]);
      setRainmeterState(cat);
      setRainmeterControl(ctrl);
      setRainmeterPackVars(vars);
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setLoadingRainmeter(false);
    }
  }, [pushToast]);

  const loadWindhawk = useCallback(async () => {
    setLoadingWindhawk(true);
    try {
      const [res, ctrl] = await Promise.all([
        api.listWindhawkMods(),
        api.getWindhawkControlState(),
      ]);
      setWindhawkState(res);
      setWindhawkControl(ctrl);
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setLoadingWindhawk(false);
    }
  }, [pushToast]);

  const loadWallpaper = useCallback(async () => {
    try {
      const st = await api.getWallpaperStatus();
      setWallpaperStatus(st);
    } catch {
      // Silencioso na inicialização
    }
  }, []);

  const revertLatestHistoryEntry = useCallback(async () => {
    try {
      const entries = await api.getHistory();
      setHistory(entries);
      const latest = entries.find((e) => e.reversible);
      if (!latest) {
        pushToast("info", "Nenhuma ação reversível recente encontrada.");
        return;
      }
      const msg = await api.revertHistoryEntry(latest.id);
      await Promise.all([
        loadHistory(),
        loadTweaksAndPower(),
        loadStartup(),
        loadPersonalization(),
      ]);
      pushToast("success", msg);
    } catch (err) {
      pushToast("error", errorMessage(err));
    }
  }, [loadHistory, loadTweaksAndPower, loadStartup, loadPersonalization, pushToast]);

  useEffect(() => {
    void loadOverview();
    void loadStartup();
    void loadTweaksAndPower();
    void loadHistory();
    void loadAutomation();
    void loadPersonalization();
    void loadWallpaper();
  }, [
    loadOverview,
    loadStartup,
    loadTweaksAndPower,
    loadHistory,
    loadAutomation,
    loadPersonalization,
    loadWallpaper,
  ]);

  useEffect(() => {
    const unlistenPromise = listen<WallpaperPlaybackState>(
      "settup://wallpaper-playback",
      (ev) => {
        setWallpaperStatus((prev) =>
          prev ? { ...prev, playback: ev.payload } : prev,
        );
      },
    );
    return () => {
      void unlistenPromise.then((u) => u());
    };
  }, []);

  useEffect(() => {
    if (activeTab !== "personalization") return;
    if (personalizationSubTab === "hub" && hubTools === null && !loadingHub) {
      void loadHub();
    } else if (
      personalizationSubTab === "rainmeter" &&
      rainmeterState === null &&
      !loadingRainmeter
    ) {
      void loadRainmeter();
    } else if (
      personalizationSubTab === "windhawk" &&
      windhawkState === null &&
      !loadingWindhawk
    ) {
      void loadWindhawk();
    }
  }, [
    activeTab,
    personalizationSubTab,
    hubTools,
    loadingHub,
    loadHub,
    rainmeterState,
    loadingRainmeter,
    loadRainmeter,
    windhawkState,
    loadingWindhawk,
    loadWindhawk,
  ]);

  // Auto-sincroniza apps e mods quando o usuário volta para a janela do SettUp
  useEffect(() => {
    if (activeTab !== "personalization") return;
    const onFocus = () => {
      if (personalizationSubTab === "windhawk") {
        void loadWindhawk();
      } else if (personalizationSubTab === "rainmeter") {
        void loadRainmeter();
      } else if (personalizationSubTab === "hub") {
        void loadHubLiveOnly();
      }
    };
    window.addEventListener("focus", onFocus);
    return () => window.removeEventListener("focus", onFocus);
  }, [
    activeTab,
    personalizationSubTab,
    loadWindhawk,
    loadRainmeter,
    loadHubLiveOnly,
  ]);

  useEffect(() => {
    if (autoRunTriggered.current) return;
    autoRunTriggered.current = true;
    void api
      .runAutomationNow(false, "app_open")
      .then((res) => {
        setAutomationStatus(res.status);
        if (res.winget_updates_count != null) {
          setWingetUpdatesCount(res.winget_updates_count);
        } else if (res.status.config.last_winget_count != null) {
          setWingetUpdatesCount(res.status.config.last_winget_count);
        }
        if (res.ran) {
          void loadHistory();
          pushToast("info", `Automação executada: ${res.summary}`);
        }
      })
      .catch(() => {
        // Nunca bloqueia abertura do app se automação falhar
      });
  }, [loadHistory, pushToast]);

  const handleRelaunchAdmin = async () => {
    try {
      await api.relaunchAsAdmin();
    } catch (err) {
      pushToast("error", errorMessage(err));
    }
  };

  const handleScanCleanup = async () => {
    setScanningCleanup(true);
    setLastCleanupReport(null);
    try {
      const result = await api.scanCleanupTargets();
      setCleanupCategories(result);
      const totalMb =
        result.reduce((acc, c) => acc + c.size_bytes, 0) / (1024 * 1024);
      pushToast("info", `Análise concluída: ${totalMb.toFixed(1)} MB encontrados.`);
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setScanningCleanup(false);
    }
  };

  const handleRunCleanup = async (categoryIds: string[]) => {
    setCleaning(true);
    try {
      const report = await api.runCleanup(categoryIds);
      setLastCleanupReport(report);
      const updated = await api.scanCleanupTargets();
      setCleanupCategories(updated);
      await loadHistory();
      const freedMb = report.total_freed_bytes / (1024 * 1024);
      pushToast(
        "success",
        `Limpeza concluída: ${freedMb.toFixed(1)} MB liberados (${report.total_deleted_files} arquivos).`,
      );
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setCleaning(false);
    }
  };

  const handleScanOldFiles = async (request: OldFileScanRequest) => {
    setScanningOldFiles(true);
    setLastTrashReport(null);
    setLastOldFileRequest(request);
    try {
      const result = await api.scanOldFiles(request);
      setOldFilesResult(result);
      const totalMb = result.total_bytes / (1024 * 1024);
      pushToast(
        "info",
        `${result.total_count} arquivo(s) antigo(s) encontrado(s) (${totalMb.toFixed(1)} MB).`,
      );
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setScanningOldFiles(false);
    }
  };

  const handleMoveOldFilesToTrash = async (paths: string[]) => {
    setTrashingOldFiles(true);
    try {
      const report = await api.moveFilesToTrash(paths);
      setLastTrashReport(report);
      const tasks: Promise<unknown>[] = [loadHistory()];
      if (lastOldFileRequest) {
        tasks.push(
          api.scanOldFiles(lastOldFileRequest).then((res) => setOldFilesResult(res)),
        );
      }
      if (cleanupCategories) {
        tasks.push(
          api.scanCleanupTargets().then((res) => setCleanupCategories(res)),
        );
      }
      await Promise.all(tasks);
      const freedMb = report.freed_bytes / (1024 * 1024);
      pushToast(
        report.moved_count > 0 ? "success" : "error",
        report.moved_count > 0
          ? `${report.moved_count} arquivo(s) (${freedMb.toFixed(1)} MB) enviados para a Lixeira.`
          : report.failed[0] ?? "Nenhum arquivo foi movido.",
      );
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setTrashingOldFiles(false);
    }
  };

  const handleRevealInExplorer = async (path: string) => {
    try {
      await api.revealInExplorer(path);
    } catch (err) {
      pushToast("error", errorMessage(err));
    }
  };

  const handleScanXray = async (targetPath?: string | null) => {
    setScanningXray(true);
    try {
      const res = await api.scanDiskXray(targetPath);
      setXrayResult(res);
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setScanningXray(false);
    }
  };

  const handleOpenPathInExplorer = async (path: string) => {
    try {
      await api.openPathInExplorer(path);
    } catch (err) {
      pushToast("error", errorMessage(err));
    }
  };

  const handleToggleStartup = async (item: StartupItem, enabled: boolean) => {
    try {
      const updated = await api.toggleStartupItem(item.scope, item.name, enabled);
      setStartupItems((prev) =>
        prev.map((curr) =>
          curr.scope === updated.scope && curr.name === updated.name
            ? updated
            : curr,
        ),
      );
      await loadHistory();
      pushToast(
        "success",
        `${updated.name} ${updated.enabled ? "ativado" : "desativado"} na inicialização.`,
        {
          actionLabel: "Desfazer",
          onAction: () => void revertLatestHistoryEntry(),
        },
      );
    } catch (err) {
      pushToast("error", errorMessage(err));
    }
  };

  const handleRemoveOrphanStartup = async (item: StartupItem) => {
    const key = `${item.scope}:${item.name}`;
    setRemovingStartupKey(key);
    try {
      const msg = await api.removeOrphanStartupItem(item.scope, item.name);
      setStartupItems((prev) =>
        prev.filter(
          (curr) => !(curr.scope === item.scope && curr.name === item.name),
        ),
      );
      await loadHistory();
      pushToast("success", msg);
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setRemovingStartupKey(null);
    }
  };

  const handleToggleTweak = async (tweak: TweakItem, optimized: boolean) => {
    setBusyTweakId(tweak.id);
    try {
      const updated = await api.applyTweak(tweak.id, optimized);
      setTweaks((prev) =>
        prev.map((curr) => (curr.id === updated.id ? updated : curr)),
      );
      await loadHistory();
      pushToast(
        "success",
        `${updated.title}: ${updated.optimized ? "Otimizado" : "Padrão"}.${
          updated.requires_reboot ? " Reinicie o PC para aplicar totalmente." : ""
        }`,
        {
          actionLabel: "Desfazer",
          onAction: () => void revertLatestHistoryEntry(),
        },
      );
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setBusyTweakId(null);
    }
  };

  const handleRestoreAll = async () => {
    setRestoringAll(true);
    try {
      const restored = await api.restoreAllTweaks();
      setTweaks(restored);
      await loadHistory();
      pushToast("success", "Todos os ajustes foram restaurados para o padrão.");
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setRestoringAll(false);
    }
  };

  const handleApplyProfile = async () => {
    setApplyingProfile(true);
    try {
      const res = await api.applyRecommendedProfile();
      await Promise.all([loadTweaksAndPower(), loadHistory()]);
      pushToast("success", res.message);
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setApplyingProfile(false);
    }
  };

  const handleSelectPowerPlan = async (guid: string) => {
    setBusyTweakId(guid);
    try {
      const plans = await api.setPowerPlan(guid);
      setPowerPlans(plans);
      await loadHistory();
      const active = plans.find((p) => p.active);
      pushToast(
        "success",
        `Plano de energia alterado${active ? ` para ${active.name}` : ""}.`,
      );
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setBusyTweakId(null);
    }
  };

  const handleScanWinget = async () => {
    setLoadingWinget(true);
    setUpgradeStatuses({});
    try {
      const res = await api.listWingetUpgrades();
      setWingetList(res);
      if (res.available) {
        setWingetUpdatesCount(res.apps.length);
      }
      pushToast(
        "info",
        res.available
          ? `${res.apps.length} atualização(ões) encontrada(s) via WinGet.`
          : res.message ?? "WinGet não disponível.",
      );
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setLoadingWinget(false);
    }
  };

  const handleUpgradeOneApp = async (id: string) => {
    setUpgradingAppId(id);
    try {
      const res = await api.upgradeWingetApp(id);
      setUpgradeStatuses((prev) => ({ ...prev, [id]: res }));
      if (res.success) {
        setWingetUpdatesCount((curr) =>
          curr != null ? Math.max(0, curr - 1) : curr,
        );
      }
      await loadHistory();
      pushToast(
        res.success ? "success" : "error",
        res.success ? `${id} atualizado com sucesso.` : `${id}: ${res.message}`,
      );
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setUpgradingAppId(null);
    }
  };

  const handleUpgradeManyApps = async (ids: string[]) => {
    setUpgradingBatch(true);
    try {
      const results = await api.upgradeAllWingetApps(ids);
      setUpgradeStatuses((prev) => {
        const next = { ...prev };
        for (const r of results) next[r.id] = r;
        return next;
      });
      await loadHistory();
      const ok = results.filter((r) => r.success).length;
      if (ok > 0) {
        setWingetUpdatesCount((curr) =>
          curr != null ? Math.max(0, curr - ok) : curr,
        );
      }
      pushToast(
        ok > 0 ? "success" : "error",
        `${ok} de ${results.length} aplicativo(s) atualizado(s) com sucesso.`,
      );
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setUpgradingBatch(false);
    }
  };

  const handleSaveAutomation = async (config: AutomationConfig) => {
    setSavingAutomation(true);
    try {
      const updated = await api.saveAutomationConfig(config);
      setAutomationStatus(updated);
      await Promise.all([loadHistory(), loadStartup()]);
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setSavingAutomation(false);
    }
  };

  const handleTogglePersonalization = async (
    item: PersonalizationItem,
    enabled: boolean,
  ) => {
    setBusyPersonalizationId(item.id);
    try {
      const updated = await api.applyPersonalizationItem(item.id, enabled);
      setPersonalization((prev) =>
        prev
          ? {
              ...prev,
              items: prev.items.map((curr) =>
                curr.id === updated.id ? updated : curr,
              ),
            }
          : prev,
      );
      await loadHistory();
      if (updated.requires_explorer_restart) {
        setPendingExplorerRestart(true);
      }
      pushToast(
        "success",
        `${updated.title}: ${updated.enabled ? "Ativado" : "Padrão"}.${
          updated.requires_explorer_restart
            ? " Clique em 'Reiniciar Explorer' para aplicar."
            : ""
        }`,
        {
          actionLabel: "Desfazer",
          onAction: () => void revertLatestHistoryEntry(),
        },
      );
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setBusyPersonalizationId(null);
    }
  };

  const handleSelectAccent = async (hex: string) => {
    try {
      const updated = await api.setWindowsAccentColor(hex);
      setPersonalization(updated);
      await loadHistory();
      pushToast(
        "success",
        `Cor de destaque alterada para ${hex.toUpperCase()}. Reinicie o Explorer se quiser ver imediatamente na barra.`,
      );
    } catch (err) {
      pushToast("error", errorMessage(err));
    }
  };

  const handleRestorePersonalization = async () => {
    setRestoringPersonalization(true);
    try {
      const updated = await api.restoreAllPersonalization();
      setPersonalization(updated);
      await loadHistory();
      pushToast("success", "Personalização do Windows restaurada para o padrão.");
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setRestoringPersonalization(false);
    }
  };

  const handleRestartExplorer = async () => {
    setRestartingExplorer(true);
    try {
      const msg = await api.restartExplorer();
      setPendingExplorerRestart(false);
      pushToast("success", msg);
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setRestartingExplorer(false);
    }
  };

  const handleInstallHubTool = async (id: string) => {
    setBusyHubId(id);
    try {
      const res = await api.installHubTool(id);
      if (res.success) {
        setHubTools((prev) =>
          prev
            ? prev.map((t) =>
                t.id.toLowerCase() === id.toLowerCase()
                  ? { ...t, installed: true }
                  : t,
              )
            : prev,
        );
      }
      await loadHistory();
      if (id.toLowerCase() === "rainmeter.rainmeter") {
        void loadRainmeter();
      } else if (id.toLowerCase() === "ramensoftware.windhawk") {
        void loadWindhawk();
      }
      pushToast(res.success ? "success" : "error", res.message);
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setBusyHubId(null);
    }
  };

  const handleUninstallHubTool = async (id: string) => {
    setBusyHubId(id);
    try {
      const res = await api.uninstallHubTool(id);
      if (res.success) {
        setHubTools((prev) =>
          prev
            ? prev.map((t) =>
                t.id.toLowerCase() === id.toLowerCase()
                  ? { ...t, installed: false }
                  : t,
              )
            : prev,
        );
      }
      await loadHistory();
      if (id.toLowerCase() === "rainmeter.rainmeter") {
        void loadRainmeter();
      } else if (id.toLowerCase() === "ramensoftware.windhawk") {
        void loadWindhawk();
      }
      pushToast(res.success ? "success" : "error", res.message);
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setBusyHubId(null);
    }
  };

  const handleInstallRainmeterSkin = async (id: string) => {
    setBusyRainmeterId(id);
    try {
      const msg = await api.installRainmeterSkin(id);
      await loadHistory();
      pushToast("info", msg);
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setBusyRainmeterId(null);
    }
  };

  const handleTranslateMond = async () => {
    setTranslatingMond(true);
    try {
      const msg = await api.translateMondPtBr();
      await Promise.all([loadRainmeter(), loadHistory()]);
      pushToast("success", msg);
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setTranslatingMond(false);
    }
  };

  const handleLaunchRainmeter = async () => {
    try {
      const msg = await api.launchRainmeter();
      pushToast("info", msg);
      window.setTimeout(() => void loadRainmeter(), 700);
    } catch (err) {
      pushToast("error", errorMessage(err));
    }
  };

  const handleToggleRainmeterConfig = async (
    cfg: RainmeterInstalledConfig,
    active: boolean,
  ) => {
    setBusyRainmeterConfig(cfg.config_name);
    try {
      const next = await api.toggleRainmeterSkinConfig(
        cfg.config_name,
        cfg.ini_file,
        active,
      );
      setRainmeterControl(next);
      const vars = await api.getActiveRainmeterPackVars();
      setRainmeterPackVars(vars);
      pushToast(
        "success",
        `${cfg.pack} (${cfg.label}): ${active ? "Ativado" : "Desativado"}.`,
      );
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setBusyRainmeterConfig(null);
    }
  };

  const handleSaveRainmeterPackVars = async (
    pack: string,
    filePath: string,
    updates: RainmeterSkinVar[],
  ) => {
    setSavingPackVars(pack);
    try {
      const next = await api.saveRainmeterPackVars(pack, filePath, updates);
      setRainmeterPackVars(next);
      await loadHistory();
      pushToast("success", `Variáveis da skin ${pack} aplicadas!`);
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setSavingPackVars(null);
    }
  };

  const handleSaveMondSettings = async (settings: MondSettings) => {
    setSavingMond(true);
    try {
      const next = await api.saveMondSettings(settings);
      setRainmeterControl(next);
      await loadHistory();
      pushToast("success", "Configurações do Mond aplicadas no Rainmeter!");
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setSavingMond(false);
    }
  };

  const handleRunRainmeterBang = async (
    action: "refresh" | "manage" | "quit",
  ) => {
    try {
      const msg = await api.runRainmeterBang(action);
      pushToast("info", msg);
      window.setTimeout(() => void loadRainmeter(), 700);
    } catch (err) {
      pushToast("error", errorMessage(err));
    }
  };

  const handleOpenWindhawkMod = async (id: string) => {
    setBusyWindhawkId(id);
    try {
      const msg = await api.openWindhawkMod(id);
      pushToast("info", msg);
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setBusyWindhawkId(null);
    }
  };

  const handleLaunchWindhawk = async () => {
    try {
      const msg = await api.launchWindhawk();
      pushToast("info", msg);
      window.setTimeout(() => void loadWindhawk(), 800);
    } catch (err) {
      pushToast("error", errorMessage(err));
    }
  };

  const handleToggleWindhawkMod = async (id: string, enabled: boolean) => {
    setBusyWindhawkModId(id);
    try {
      const next = await api.toggleWindhawkMod(id, enabled);
      setWindhawkControl(next);
      await loadHistory();
      pushToast(
        "success",
        `Mod ${id}: ${enabled ? "Ativado" : "Desativado"} no Windhawk.`,
      );
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setBusyWindhawkModId(null);
    }
  };

  const handleSaveWindhawkModSettings = async (
    id: string,
    settings: WindhawkModSettingEntry[],
  ) => {
    setSavingWindhawkSettings(id);
    try {
      const next = await api.saveWindhawkModSettings(id, settings);
      setWindhawkControl(next);
      await loadHistory();
      pushToast("success", `Configurações aplicadas em ${id}!`);
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setSavingWindhawkSettings(null);
    }
  };

  const handleRunWindhawkAction = async (
    action: "open" | "restart_tray" | "safe_mode" | "exit",
  ) => {
    try {
      const msg = await api.runWindhawkAction(action);
      pushToast("info", msg);
      window.setTimeout(() => void loadWindhawk(), 900);
    } catch (err) {
      pushToast("error", errorMessage(err));
    }
  };

  const handleApplyTranslucentTb = async (
    accent: string,
    showLine: boolean,
  ) => {
    setBusyHubLiveId("CharlesMilette.TranslucentTB");
    try {
      const next = await api.applyTranslucentTbStyle(accent, showLine);
      setHubLiveControls(next);
      await loadHistory();
      pushToast("success", `TranslucentTB alterado para ${accent}.`);
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setBusyHubLiveId(null);
    }
  };

  const handleApplyNilesoftTheme = async (theme: string) => {
    setBusyHubLiveId("Nilesoft.Shell");
    try {
      const next = await api.applyNilesoftTheme(theme);
      setHubLiveControls(next);
      await loadHistory();
      pushToast(
        "success",
        isAdmin
          ? `Tema do Nilesoft Shell alterado para ${theme}!`
          : `Tema salvo (${theme}). Use Ctrl + Botão Direito para recarregar o menu.`,
      );
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setBusyHubLiveId(null);
    }
  };

  const handleApplySeelenToggles = async (
    fancyToolbar: boolean,
    dockWeg: boolean,
  ) => {
    setBusyHubLiveId("Seelen.SeelenUI");
    try {
      const next = await api.applySeelenUiToggles(fancyToolbar, dockWeg);
      setHubLiveControls(next);
      await loadHistory();
      pushToast("success", "Configurações do Seelen UI atualizadas.");
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setBusyHubLiveId(null);
    }
  };

  const handleRunHubAppAction = async (
    appId: string,
    action: "launch" | "open_config" | "open_styles" | "reload" | "quit",
  ) => {
    setBusyHubLiveId(appId);
    try {
      const msg = await api.runHubAppAction(appId, action);
      pushToast("info", msg);
      window.setTimeout(() => void loadHubLiveOnly(), 800);
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setBusyHubLiveId(null);
    }
  };

  const handleSaveWallpaper = async (cfg: WallpaperConfig) => {
    setSavingWallpaper(true);
    try {
      const st = await api.saveWallpaperConfig(cfg);
      setWallpaperStatus(st);
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setSavingWallpaper(false);
    }
  };

  const handleToggleWallpaperPause = async () => {
    try {
      const playback = await api.toggleWallpaperPause();
      setWallpaperStatus((prev) => (prev ? { ...prev, playback } : prev));
    } catch (err) {
      pushToast("error", errorMessage(err));
    }
  };

  const handleStopWallpaper = async () => {
    setSavingWallpaper(true);
    try {
      const st = await api.stopWallpaper();
      setWallpaperStatus(st);
      await loadHistory();
      pushToast("info", "Papel de parede animado desativado (0 MB RAM).");
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setSavingWallpaper(false);
    }
  };

  const handlePickWallpaperFile = async () => {
    setPickingWallpaper(true);
    try {
      const picked = await api.pickWallpaperFile();
      if (!picked || !wallpaperStatus) return;
      const existing = wallpaperStatus.config.library.some(
        (item) => item.path.toLowerCase() === picked.path.toLowerCase(),
      );
      const nextLib = existing
        ? wallpaperStatus.config.library
        : [picked, ...wallpaperStatus.config.library];
      await handleSaveWallpaper({
        ...wallpaperStatus.config,
        enabled: true,
        source_kind: picked.kind === "video" ? "video" : "image",
        custom_path: picked.path,
        library: nextLib,
      });
      pushToast("success", `Aplicado: ${picked.name}`);
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setPickingWallpaper(false);
    }
  };

  const handleDownloadGalleryItem = async (req: GalleryDownloadRequest) => {
    try {
      const res = await api.downloadGalleryWallpaper(req);
      await Promise.all([loadWallpaper(), loadHistory()]);
      pushToast("success", res.message);
    } catch (err) {
      pushToast("error", errorMessage(err));
      throw err;
    }
  };

  const handleOpenWallpapersFolder = async () => {
    try {
      await api.openWallpapersFolder();
    } catch (err) {
      pushToast("error", errorMessage(err));
    }
  };

  const handleSelectAppTheme = async (theme: AppThemeId) => {
    setAppTheme(theme);
    applyAppTheme(theme);
  };

  const handleRunAutomationNow = async () => {
    setRunningAutomation(true);
    try {
      const res = await api.runAutomationNow(true, "manual");
      setAutomationStatus(res.status);
      if (res.winget_updates_count != null) {
        setWingetUpdatesCount(res.winget_updates_count);
      }
      await loadHistory();
      pushToast("success", `Rotina concluída: ${res.summary}`);
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setRunningAutomation(false);
    }
  };

  const handleOpenBatteryReport = async () => {
    try {
      await api.openBatteryReport();
      pushToast("info", "Relatório completo da bateria aberto no navegador.");
    } catch (err) {
      pushToast("error", errorMessage(err));
    }
  };

  const handleFlushDns = async () => {
    setFlushingDns(true);
    try {
      const res = await api.flushDns();
      setCommandOutput(res);
      await loadHistory();
      pushToast(res.success ? "success" : "error", res.output);
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setFlushingDns(false);
    }
  };

  const handleTestDns = async () => {
    setTestingDns(true);
    try {
      const res = await api.testDnsLatency();
      setDnsResults(res);
      const best = res.find((r) => r.fastest);
      if (best?.latency_ms != null) {
        pushToast("info", `DNS mais rápido: ${best.name} (${best.latency_ms} ms).`);
      }
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setTestingDns(false);
    }
  };

  const handleRunIntegrity = async (
    mode: "dism_check" | "sfc_verify" | "sfc_scan",
  ) => {
    setRunningCheck(mode);
    setCommandOutput(null);
    try {
      const res = await api.runSystemIntegrityCheck(mode);
      setCommandOutput(res);
      await loadHistory();
      pushToast(
        res.success ? "success" : "info",
        `${res.title} finalizado.`,
      );
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setRunningCheck(null);
    }
  };

  const handleCreateRestorePoint = async (description?: string) => {
    setCreatingRestorePoint(true);
    try {
      const res = await api.createRestorePoint(description);
      await loadHistory();
      pushToast("success", res.message);
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setCreatingRestorePoint(false);
    }
  };

  const handleRevertEntry = async (id: string) => {
    setRevertingId(id);
    try {
      const msg = await api.revertHistoryEntry(id);
      await Promise.all([
        loadHistory(),
        loadTweaksAndPower(),
        loadStartup(),
        loadPersonalization(),
      ]);
      pushToast("success", msg);
    } catch (err) {
      pushToast("error", errorMessage(err));
    } finally {
      setRevertingId(null);
    }
  };

  const handleClearHistory = async () => {
    try {
      await api.clearHistory();
      setHistory([]);
      pushToast("info", "Histórico local limpo.");
    } catch (err) {
      pushToast("error", errorMessage(err));
    }
  };

  const isAdmin = overview?.is_admin ?? false;

  return (
    <div className="sett-shell flex h-screen w-screen flex-col overflow-hidden rounded-xl border border-white/[0.1] text-zinc-100 shadow-2xl">
      <div className="sett-ambient-glow" aria-hidden="true" />
      <div className="relative z-10 flex min-h-0 flex-1 flex-col overflow-hidden">
        <Titlebar
          isAdmin={isAdmin}
          onRelaunchAdmin={() => void handleRelaunchAdmin()}
          onOpenCommandPalette={() => setCommandPaletteOpen(true)}
          onOpenOnboarding={() => setOnboardingOpen(true)}
        />

        <div className="flex min-h-0 flex-1 overflow-hidden">
          <Sidebar
            activeTab={activeTab}
            onSelect={setActiveTab}
            overview={overview}
            wingetUpdatesCount={wingetUpdatesCount}
            wallpaperActive={Boolean(wallpaperStatus?.config.enabled)}
          />

          <main className="sett-scroll flex-1 overflow-y-auto p-6">
            <div key={activeTab} className="animate-page-enter mx-auto max-w-5xl">
            {activeTab === "dashboard" && (
              <DashboardPage
                overview={overview}
                battery={battery}
                loading={loadingOverview}
                onRefresh={() => void loadOverview()}
                cleanupCategories={cleanupCategories}
                scanningCleanup={scanningCleanup}
                onScanCleanup={() => void handleScanCleanup()}
                tweaks={tweaks}
                onNavigate={setActiveTab}
                onQuickRestorePoint={() => void handleCreateRestorePoint()}
                creatingRestorePoint={creatingRestorePoint}
                applyingProfile={applyingProfile}
                onApplyProfile={() => void handleApplyProfile()}
              />
            )}

            {activeTab === "cleaner" && (
              <CleanerPage
                categories={cleanupCategories}
                scanning={scanningCleanup}
                cleaning={cleaning}
                isAdmin={isAdmin}
                disks={overview?.disks ?? []}
                lastReport={lastCleanupReport}
                oldFilesResult={oldFilesResult}
                scanningOldFiles={scanningOldFiles}
                trashingOldFiles={trashingOldFiles}
                lastTrashReport={lastTrashReport}
                xrayResult={xrayResult}
                scanningXray={scanningXray}
                onScan={() => void handleScanCleanup()}
                onClean={(ids) => void handleRunCleanup(ids)}
                onScanOldFiles={(req) => void handleScanOldFiles(req)}
                onMoveOldFilesToTrash={handleMoveOldFilesToTrash}
                onRevealInExplorer={(path) => void handleRevealInExplorer(path)}
                onScanXray={(path) => void handleScanXray(path)}
                onOpenPathInExplorer={(path) => void handleOpenPathInExplorer(path)}
                onRelaunchAdmin={() => void handleRelaunchAdmin()}
              />
            )}

            {activeTab === "startup" && (
              <StartupPage
                items={startupItems}
                loading={loadingStartup}
                isAdmin={isAdmin}
                removingKey={removingStartupKey}
                onRefresh={() => void loadStartup()}
                onToggle={(item, enabled) => void handleToggleStartup(item, enabled)}
                onRemoveOrphan={(item) => void handleRemoveOrphanStartup(item)}
                onRelaunchAdmin={() => void handleRelaunchAdmin()}
              />
            )}

            {activeTab === "tweaks" && (
              <TweaksPage
                tweaks={tweaks}
                powerPlans={powerPlans}
                overview={overview}
                busyId={busyTweakId}
                restoringAll={restoringAll}
                creatingRestorePoint={creatingRestorePoint}
                onToggleTweak={(tweak, opt) => void handleToggleTweak(tweak, opt)}
                onRestoreAll={() => void handleRestoreAll()}
                onSelectPowerPlan={(guid) => void handleSelectPowerPlan(guid)}
                onQuickRestorePoint={() => void handleCreateRestorePoint()}
                onRelaunchAdmin={() => void handleRelaunchAdmin()}
              />
            )}

            {activeTab === "personalization" && (
              <PersonalizationPage
                subTab={personalizationSubTab}
                onChangeSubTab={setPersonalizationSubTab}
                isAdmin={isAdmin}
                onRelaunchAdmin={() => void handleRelaunchAdmin()}
                state={personalization}
                busyId={busyPersonalizationId}
                restoringAll={restoringPersonalization}
                restartingExplorer={restartingExplorer}
                pendingExplorerRestart={pendingExplorerRestart}
                appTheme={appTheme}
                hubTools={hubTools}
                hubLiveControls={hubLiveControls}
                loadingHub={loadingHub}
                busyHubId={busyHubId}
                busyHubLiveId={busyHubLiveId}
                rainmeterState={rainmeterState}
                rainmeterControl={rainmeterControl}
                rainmeterPackVars={rainmeterPackVars}
                loadingRainmeter={loadingRainmeter}
                busyRainmeterId={busyRainmeterId}
                busyRainmeterConfig={busyRainmeterConfig}
                savingMond={savingMond}
                savingPackVars={savingPackVars}
                translatingMond={translatingMond}
                windhawkState={windhawkState}
                windhawkControl={windhawkControl}
                loadingWindhawk={loadingWindhawk}
                busyWindhawkId={busyWindhawkId}
                busyWindhawkModId={busyWindhawkModId}
                savingWindhawkSettings={savingWindhawkSettings}
                onToggleItem={(item, en) =>
                  void handleTogglePersonalization(item, en)
                }
                onSelectAccent={(hex) => void handleSelectAccent(hex)}
                onRestoreAll={() => void handleRestorePersonalization()}
                onRestartExplorer={() => void handleRestartExplorer()}
                onSelectAppTheme={(t) => void handleSelectAppTheme(t)}
                onRefreshHub={() => void loadHub()}
                onInstallHubTool={(id) => void handleInstallHubTool(id)}
                onUninstallHubTool={(id) => void handleUninstallHubTool(id)}
                onApplyTranslucentTb={(acc, line) =>
                  void handleApplyTranslucentTb(acc, line)
                }
                onApplyNilesoftTheme={(th) => void handleApplyNilesoftTheme(th)}
                onApplySeelenToggles={(ft, weg) =>
                  void handleApplySeelenToggles(ft, weg)
                }
                onRunHubAppAction={(appId, act) =>
                  void handleRunHubAppAction(appId, act)
                }
                onRefreshRainmeter={() => void loadRainmeter()}
                onInstallRainmeterSkin={(id) =>
                  void handleInstallRainmeterSkin(id)
                }
                onTranslateMond={() => void handleTranslateMond()}
                onLaunchRainmeter={() => void handleLaunchRainmeter()}
                onToggleRainmeterConfig={(cfg, active) =>
                  void handleToggleRainmeterConfig(cfg, active)
                }
                onSaveMondSettings={(s) => void handleSaveMondSettings(s)}
                onSaveRainmeterPackVars={(pack, fp, upd) =>
                  void handleSaveRainmeterPackVars(pack, fp, upd)
                }
                onRunRainmeterBang={(a) => void handleRunRainmeterBang(a)}
                onRefreshWindhawk={() => void loadWindhawk()}
                onOpenWindhawkMod={(id) => void handleOpenWindhawkMod(id)}
                onLaunchWindhawk={() => void handleLaunchWindhawk()}
                onToggleWindhawkMod={(id, en) =>
                  void handleToggleWindhawkMod(id, en)
                }
                onSaveWindhawkModSettings={(id, settings) =>
                  void handleSaveWindhawkModSettings(id, settings)
                }
                onRunWindhawkAction={(a) => void handleRunWindhawkAction(a)}
              />
            )}

            {activeTab === "wallpaper" && (
              <WallpaperPage
                subTab={wallpaperSubTab}
                onChangeSubTab={setWallpaperSubTab}
                status={wallpaperStatus}
                saving={savingWallpaper}
                pickingFile={pickingWallpaper}
                onSaveConfig={(cfg) => void handleSaveWallpaper(cfg)}
                onTogglePause={() => void handleToggleWallpaperPause()}
                onStop={() => void handleStopWallpaper()}
                onPickFile={() => void handlePickWallpaperFile()}
                onDownloadGalleryItem={handleDownloadGalleryItem}
                onOpenWallpapersFolder={() => void handleOpenWallpapersFolder()}
              />
            )}

            {activeTab === "apps" && (
              <AppsPage
                listResult={wingetList}
                loading={loadingWinget}
                upgradingId={upgradingAppId}
                upgradingBatch={upgradingBatch}
                upgradeStatuses={upgradeStatuses}
                onScan={() => void handleScanWinget()}
                onUpgradeOne={(id) => void handleUpgradeOneApp(id)}
                onUpgradeMany={(ids) => void handleUpgradeManyApps(ids)}
              />
            )}

            {activeTab === "health" && (
              <HealthPage
                overview={overview}
                battery={battery}
                loadingBattery={loadingBattery}
                dnsResults={dnsResults}
                testingDns={testingDns}
                flushingDns={flushingDns}
                runningCheck={runningCheck}
                commandOutput={commandOutput}
                onRefreshBattery={() => void loadBattery()}
                onOpenBatteryReport={() => void handleOpenBatteryReport()}
                onFlushDns={() => void handleFlushDns()}
                onTestDns={() => void handleTestDns()}
                onRunIntegrity={(mode) => void handleRunIntegrity(mode)}
                onRelaunchAdmin={() => void handleRelaunchAdmin()}
              />
            )}

            {activeTab === "automation" && (
              <AutomationPage
                status={automationStatus}
                saving={savingAutomation}
                running={runningAutomation}
                onSaveConfig={(cfg) => void handleSaveAutomation(cfg)}
                onRunNow={() => void handleRunAutomationNow()}
              />
            )}

            {activeTab === "safety" && (
              <SafetyPage
                isAdmin={isAdmin}
                history={history}
                creatingRestorePoint={creatingRestorePoint}
                revertingId={revertingId}
                onCreateRestorePoint={(desc) => void handleCreateRestorePoint(desc)}
                onRevertEntry={(id) => void handleRevertEntry(id)}
                onClearHistory={() => void handleClearHistory()}
                onRelaunchAdmin={() => void handleRelaunchAdmin()}
              />
            )}
            </div>
          </main>
        </div>
      </div>

      <CommandPalette
        open={commandPaletteOpen}
        onClose={() => setCommandPaletteOpen(false)}
        onNavigate={setActiveTab}
        onOpenPersonalizationSubTab={setPersonalizationSubTab}
        onRestartExplorer={() => void handleRestartExplorer()}
        onCreateRestorePoint={() => void handleCreateRestorePoint()}
        onScanCleanup={() => void handleScanCleanup()}
        onOpenOnboarding={() => setOnboardingOpen(true)}
        onToggleWallpaperPause={() => void handleToggleWallpaperPause()}
        onOpenWallpaperSubTab={setWallpaperSubTab}
        tweaks={tweaks}
        personalizationItems={personalization?.items ?? []}
      />

      <OnboardingModal open={onboardingOpen} onClose={closeOnboarding} />

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
