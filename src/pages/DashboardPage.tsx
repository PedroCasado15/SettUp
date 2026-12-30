import { useState } from "react";
import {
  Cpu,
  MemoryStick,
  HardDrive,
  Sparkles,
  ShieldPlus,
  SlidersHorizontal,
  RefreshCw,
  ArrowRight,
  Clock,
  Laptop,
  Monitor,
  Zap,
  CheckCircle2,
  Battery,
} from "lucide-react";
import type {
  BatteryHealthInfo,
  CleanupCategory,
  SystemOverview,
  TweakItem,
} from "../lib/tauri";
import { formatBytes, formatUptime } from "../lib/tauri";
import type { TabId } from "../components/Sidebar";
import { RadialGauge } from "../components/RadialGauge";

interface DashboardPageProps {
  overview: SystemOverview | null;
  battery: BatteryHealthInfo | null;
  loading: boolean;
  onRefresh: () => void;
  cleanupCategories: CleanupCategory[] | null;
  scanningCleanup: boolean;
  onScanCleanup: () => void;
  tweaks: TweakItem[];
  onNavigate: (tab: TabId) => void;
  onQuickRestorePoint: () => void;
  creatingRestorePoint: boolean;
  applyingProfile: boolean;
  onApplyProfile: () => void;
}

export function DashboardPage({
  overview,
  battery,
  loading,
  onRefresh,
  cleanupCategories,
  scanningCleanup,
  onScanCleanup,
  tweaks,
  onNavigate,
  onQuickRestorePoint,
  creatingRestorePoint,
  applyingProfile,
  onApplyProfile,
}: DashboardPageProps) {
  const [confirmProfileOpen, setConfirmProfileOpen] = useState(false);

  const ramPercent =
    overview && overview.ram_total_bytes > 0
      ? Math.round((overview.ram_used_bytes / overview.ram_total_bytes) * 100)
      : 0;
  const cpuPercent = overview ? Math.round(overview.cpu_usage_percent) : 0;

  const reclaimableBytes = cleanupCategories
    ? cleanupCategories.reduce((acc, c) => acc + c.size_bytes, 0)
    : 0;
  const reclaimableFiles = cleanupCategories
    ? cleanupCategories.reduce((acc, c) => acc + c.file_count, 0)
    : 0;
  const optimizedCount = tweaks.filter((t) => t.optimized).length;
  const isLaptop = overview?.is_laptop ?? false;

  const handleConfirmProfile = () => {
    setConfirmProfileOpen(false);
    onApplyProfile();
  };

  return (
    <div className="space-y-5">
      {/* Cabeçalho */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-50">
            Visão Geral do Sistema
          </h1>
          <p className="mt-0.5 text-xs text-zinc-400">
            {overview
              ? `${overview.os_version} • ${isLaptop ? "Perfil Notebook" : "Perfil PC de Mesa"}`
              : "Lendo informações de hardware e sistema..."}
          </p>
        </div>
        <button
          onClick={onRefresh}
          disabled={loading}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-[#e5a93c]/40 hover:bg-white/[0.07] disabled:opacity-50 cursor-pointer"
        >
          <RefreshCw className={`h-3.5 w-3.5 ${loading ? "animate-spin" : ""}`} />
          <span>Atualizar</span>
        </button>
      </div>

      {/* Cards de métricas principais */}
      <div className="grid gap-3.5 sm:grid-cols-2 lg:grid-cols-4">
        <div className="animate-card-enter stagger-1 sett-panel sett-panel-hover rounded-xl p-4 flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
              <Cpu className="h-3.5 w-3.5 text-[#e5a93c]" />
              <span>CPU</span>
            </div>
            <div className="mt-1.5 text-lg font-semibold text-zinc-50">
              {overview ? `${overview.cpu_cores} núcleos` : "—"}
            </div>
            <div className="mt-1 truncate text-[11px] text-zinc-400" title={overview?.cpu_name}>
              {overview ? overview.cpu_name : "Carregando..."}
            </div>
          </div>
          <RadialGauge
            value={overview ? cpuPercent : 0}
            size={62}
            strokeWidth={6}
            color="gold"
            label={overview ? `${cpuPercent}%` : "—"}
          />
        </div>

        <div className="animate-card-enter stagger-2 sett-panel sett-panel-hover rounded-xl p-4 flex items-center justify-between gap-3">
          <div className="min-w-0 flex-1">
            <div className="flex items-center gap-1.5 text-[11px] font-medium text-zinc-400">
              <MemoryStick className="h-3.5 w-3.5 text-[#e66878]" />
              <span>Memória RAM</span>
            </div>
            <div className="mt-1.5 text-lg font-semibold text-zinc-50">
              {overview ? formatBytes(overview.ram_used_bytes) : "—"}
            </div>
            <div className="mt-1 truncate text-[11px] text-zinc-400">
              {overview ? `de ${formatBytes(overview.ram_total_bytes)}` : "Carregando..."}
            </div>
          </div>
          <RadialGauge
            value={overview ? ramPercent : 0}
            size={62}
            strokeWidth={6}
            color="crimson"
            label={overview ? `${ramPercent}%` : "—"}
          />
        </div>

        <div className="animate-card-enter stagger-3 sett-panel sett-panel-hover rounded-xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-zinc-400">Dispositivo</span>
            {isLaptop ? (
              <Laptop className="h-4 w-4 text-[#e5a93c]" />
            ) : (
              <Monitor className="h-4 w-4 text-[#e5a93c]" />
            )}
          </div>
          <div className="mt-2 text-lg font-semibold text-zinc-50">
            {overview ? (isLaptop ? "Notebook" : "PC de Mesa") : "—"}
          </div>
          <div className="mt-1.5 flex items-center gap-1.5 text-[11px] text-zinc-400">
            <Clock className="h-3 w-3 shrink-0" />
            <span>
              {overview ? `Ligado há ${formatUptime(overview.uptime_seconds)}` : "..."}
            </span>
          </div>
          {isLaptop && battery?.health_percent != null ? (
            <button
              onClick={() => onNavigate("health")}
              className="mt-1 inline-flex items-center gap-1 text-[11px] text-emerald-300 hover:underline cursor-pointer"
            >
              <Battery className="h-3 w-3" />
              <span>Saúde da bateria: {battery.health_percent.toFixed(1)}%</span>
            </button>
          ) : (
            <div className="mt-1 truncate text-[11px] text-zinc-500">
              {isLaptop && overview?.battery_percent !== null
                ? `Bateria: ${overview?.battery_percent}% ${overview?.on_ac_power ? "(na tomada)" : "(desconectado)"}`
                : overview?.hostname ?? ""}
            </div>
          )}
        </div>

        <div className="animate-card-enter stagger-4 sett-panel sett-panel-hover rounded-xl p-4">
          <div className="flex items-center justify-between">
            <span className="text-[11px] font-medium text-zinc-400">Ajustes Ativos</span>
            <SlidersHorizontal className="h-4 w-4 text-emerald-400" />
          </div>
          <div className="mt-2 text-2xl font-semibold text-zinc-50">
            {optimizedCount}
            <span className="text-sm font-normal text-zinc-400">
              {" "}
              / {tweaks.length || 8}
            </span>
          </div>
          <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
            <div
              className="h-full rounded-full bg-emerald-400 transition-all duration-500"
              style={{
                width: `${tweaks.length > 0 ? (optimizedCount / tweaks.length) * 100 : 0}%`,
              }}
            />
          </div>
          <button
            onClick={() => onNavigate("tweaks")}
            className="mt-2 inline-flex items-center gap-1 text-[11px] font-medium text-[#e5a93c] hover:text-[#f2bd57] cursor-pointer"
          >
            <span>Gerenciar ajustes</span>
            <ArrowRight className="h-3 w-3" />
          </button>
        </div>
      </div>

      {/* Destaque Perfil 1-Clique Seguro */}
      <div className="sett-hero-card sett-shimmer-line rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 backdrop-blur-xl">
        <div className="max-w-2xl">
          <div className="inline-flex items-center gap-1.5 rounded-full border border-[#e5a93c]/35 bg-[#e5a93c]/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#f7d288]">
            <Zap className="h-3 w-3" />
            Otimização Segura em 1 Clique
          </div>
          <h2 className="mt-2 text-base font-semibold text-zinc-50">
            Aplicar Perfil Recomendado ({isLaptop ? "Notebook" : "PC de Mesa"})
          </h2>
          <p className="mt-1 text-xs leading-relaxed text-zinc-400">
            Aplica os 6 ajustes seguros em <code className="text-zinc-300">HKCU</code> (privacidade, animações mais leves e Modo de Jogo) mantendo o efeito Mica e configura o plano de energia ideal ({isLaptop ? "Equilibrado" : "Alto Desempenho"}). Cria snapshot único para desfazer tudo em 1 clique pelo Histórico.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={() => setConfirmProfileOpen(true)}
            disabled={applyingProfile}
            className="inline-flex items-center gap-1.5 rounded-lg bg-gradient-to-r from-[#e5a93c] to-[#d9922c] px-4 py-2 text-xs font-semibold text-zinc-950 transition-opacity hover:opacity-95 disabled:opacity-60 cursor-pointer"
          >
            <Zap className="h-3.5 w-3.5" />
            <span>{applyingProfile ? "Aplicando..." : "Aplicar Perfil Recomendado"}</span>
          </button>
          <button
            onClick={() => onNavigate("safety")}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-3 py-2 text-xs font-medium text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
          >
            <span>Desfazer pelo Histórico</span>
          </button>
        </div>
      </div>

      {/* Destaques de ação rápida */}
      <div className="grid gap-3.5 lg:grid-cols-2">
        <div className="sett-panel rounded-xl p-5 flex flex-col justify-between gap-4 border-[#e5a93c]/20">
          <div className="flex items-start justify-between gap-3">
            <div>
              <div className="inline-flex items-center gap-1.5 rounded-full border border-[#e5a93c]/30 bg-[#e5a93c]/12 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-[#f2c66d]">
                <Sparkles className="h-3 w-3" />
                Limpeza Segura
              </div>
              <h2 className="mt-2.5 text-lg font-semibold text-zinc-50">
                {cleanupCategories
                  ? `${formatBytes(reclaimableBytes)} podem ser limpos`
                  : "Descubra quanto espaço pode ser liberado"}
              </h2>
              <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                {cleanupCategories
                  ? `${reclaimableFiles.toLocaleString("pt-BR")} arquivos encontrados em pastas temporárias, caches e Lixeira. Nenhum arquivo é apagado sem sua confirmação.`
                  : "Analisa temporários, caches, arquivos antigos e faz Raio-X de Disco em modo somente leitura."}
              </p>
            </div>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={onScanCleanup}
              disabled={scanningCleanup}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#e5a93c] px-3.5 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-[#f2bd57] disabled:opacity-60 cursor-pointer"
            >
              <Sparkles className="h-3.5 w-3.5" />
              <span>{scanningCleanup ? "Analisando..." : "Analisar agora"}</span>
            </button>
            <button
              onClick={() => onNavigate("cleaner")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.08] cursor-pointer"
            >
              <span>Abrir Limpeza</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>

        <div className="sett-panel rounded-xl p-5 flex flex-col justify-between gap-4 border-[#c9384a]/25">
          <div>
            <div className="inline-flex items-center gap-1.5 rounded-full border border-[#c9384a]/35 bg-[#c9384a]/15 px-2.5 py-0.5 text-[10px] font-semibold uppercase tracking-wider text-rose-200">
              <ShieldPlus className="h-3 w-3" />
              Rede de Segurança
            </div>
            <h2 className="mt-2.5 text-lg font-semibold text-zinc-50">
              Ponto de Restauração em 1 clique
            </h2>
            <p className="mt-1 text-xs leading-relaxed text-zinc-400">
              Antes de aplicar qualquer mudança no sistema, crie um ponto de restauração oficial do Windows. Tudo no SettUp é reversível e fica salvo no histórico local.
            </p>
          </div>
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              onClick={onQuickRestorePoint}
              disabled={creatingRestorePoint}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#c9384a] px-3.5 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#dc4458] disabled:opacity-60 cursor-pointer"
            >
              <ShieldPlus className="h-3.5 w-3.5" />
              <span>
                {creatingRestorePoint ? "Criando ponto..." : "Criar Ponto de Restauração"}
              </span>
            </button>
            <button
              onClick={() => onNavigate("safety")}
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-3.5 py-2 text-xs font-medium text-zinc-200 transition-colors hover:bg-white/[0.08] cursor-pointer"
            >
              <span>Ver Histórico</span>
              <ArrowRight className="h-3.5 w-3.5" />
            </button>
          </div>
        </div>
      </div>

      {/* Armazenamento */}
      <div className="sett-panel rounded-xl p-4">
        <div className="mb-3 flex items-center gap-2">
          <HardDrive className="h-4 w-4 text-[#e5a93c]" />
          <h3 className="text-sm font-semibold text-zinc-100">Discos detectados</h3>
        </div>
        {overview && overview.disks.length > 0 ? (
          <div className="grid gap-3 sm:grid-cols-2">
            {overview.disks.map((disk) => {
              const used = Math.max(0, disk.total_bytes - disk.available_bytes);
              const pct =
                disk.total_bytes > 0 ? Math.round((used / disk.total_bytes) * 100) : 0;
              return (
                <div
                  key={disk.mount_point}
                  className="rounded-lg border border-white/[0.06] bg-black/25 p-3"
                >
                  <div className="flex items-center justify-between text-xs">
                    <span className="font-semibold text-zinc-100">
                      {disk.mount_point} {disk.name ? `(${disk.name})` : ""}
                    </span>
                    <span className="text-zinc-400">{disk.file_system}</span>
                  </div>
                  <div className="mt-2 h-2 overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full transition-all ${
                        pct >= 90
                          ? "bg-[#c9384a]"
                          : pct >= 75
                            ? "bg-[#e5a93c]"
                            : "bg-emerald-500"
                      }`}
                      style={{ width: `${pct}%` }}
                    />
                  </div>
                  <div className="mt-1.5 flex items-center justify-between text-[11px] text-zinc-400">
                    <span>{formatBytes(used)} usados ({pct}%)</span>
                    <span className="text-zinc-200 font-medium">
                      {formatBytes(disk.available_bytes)} livres
                    </span>
                  </div>
                </div>
              );
            })}
          </div>
        ) : (
          <p className="text-xs text-zinc-400">Nenhum disco retornado ainda.</p>
        )}
      </div>

      {/* Modal de confirmação do Perfil 1-Clique */}
      {confirmProfileOpen && (
        <div className="animate-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
          <div className="animate-modal-pop w-full max-w-md rounded-2xl border border-white/12 bg-[#14141c] p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#e5a93c]/35 bg-[#e5a93c]/15 text-[#e5a93c]">
                <Zap className="h-5 w-5" />
              </div>
              <div className="space-y-2">
                <h3 className="text-base font-semibold text-zinc-50">
                  Aplicar Perfil Recomendado
                </h3>
                <p className="text-xs text-zinc-400">
                  Configurações que serão aplicadas para{" "}
                  <strong className="text-zinc-100">
                    {isLaptop ? "Notebook" : "PC de Mesa"}
                  </strong>
                  :
                </p>
                <ul className="space-y-1 text-[11px] text-zinc-300">
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                    <span>Desativar ID de publicidade, dicas e sugestões</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                    <span>Reduzir animações extras (mantendo transparência Mica)</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                    <span>Ativar Modo de Jogo do Windows</span>
                  </li>
                  <li className="flex items-center gap-1.5">
                    <CheckCircle2 className="h-3.5 w-3.5 text-emerald-400 shrink-0" />
                    <span>
                      Plano de energia:{" "}
                      <strong>{isLaptop ? "Equilibrado" : "Alto Desempenho"}</strong>
                    </span>
                  </li>
                </ul>
                <p className="rounded-lg border border-emerald-500/25 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-200">
                  Tudo é salvo em um snapshot único em{" "}
                  <strong>Segurança &amp; Histórico</strong> para você desfazer com 1 clique.
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setConfirmProfileOpen(false)}
                className="rounded-lg border border-white/12 bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmProfile}
                className="rounded-lg bg-[#e5a93c] px-4 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-[#f2bd57] cursor-pointer"
              >
                Aplicar Agora
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
