import { useCallback, useEffect, useRef, useState } from "react";
import { Titlebar } from "./components/Titlebar";
import { Sidebar, type TabId } from "./components/Sidebar";
import { ToastContainer, type ToastItem, type ToastKind } from "./components/Toast";
import { DashboardPage } from "./pages/DashboardPage";
import { CleanerPage } from "./pages/CleanerPage";
import { StartupPage } from "./pages/StartupPage";
import { TweaksPage } from "./pages/TweaksPage";
import { AppsPage } from "./pages/AppsPage";
import { HealthPage } from "./pages/HealthPage";
import { AutomationPage } from "./pages/AutomationPage";
import { SafetyPage } from "./pages/SafetyPage";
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
  type HistoryEntry,
  type OldFileScanRequest,
  type OldFileScanResult,
  type PowerPlan,
  type StartupItem,
  type SystemOverview,
  type TrashFilesReport,
  type TweakItem,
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

  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const toastSeq = useRef(1);

  const pushToast = useCallback((kind: ToastKind, message: string) => {
    const id = toastSeq.current++;
    setToasts((prev) => [...prev.slice(-3), { id, kind, message }]);
    window.setTimeout(() => {
      setToasts((prev) => prev.filter((t) => t.id !== id));
    }, 4500);
  }, []);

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

  useEffect(() => {
    void loadOverview();
    void loadStartup();
    void loadTweaksAndPower();
    void loadHistory();
    void loadAutomation();
  }, [loadOverview, loadStartup, loadTweaksAndPower, loadHistory, loadAutomation]);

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
      await Promise.all([loadHistory(), loadTweaksAndPower(), loadStartup()]);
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
        <Titlebar isAdmin={isAdmin} onRelaunchAdmin={() => void handleRelaunchAdmin()} />

        <div className="flex min-h-0 flex-1 overflow-hidden">
          <Sidebar
            activeTab={activeTab}
            onSelect={setActiveTab}
            overview={overview}
            wingetUpdatesCount={wingetUpdatesCount}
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

      <ToastContainer toasts={toasts} onDismiss={dismissToast} />
    </div>
  );
}
