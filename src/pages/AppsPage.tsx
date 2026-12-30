import { useMemo, useState } from "react";
import {
  Package,
  RefreshCw,
  Download,
  Search,
  CheckCircle2,
  AlertTriangle,
  ArrowRight,
} from "lucide-react";
import type { WingetListResult, WingetUpgradeResult } from "../lib/tauri";

interface AppsPageProps {
  listResult: WingetListResult | null;
  loading: boolean;
  upgradingId: string | null;
  upgradingBatch: boolean;
  upgradeStatuses: Record<string, WingetUpgradeResult>;
  onScan: () => void;
  onUpgradeOne: (id: string) => void;
  onUpgradeMany: (ids: string[]) => void;
}

export function AppsPage({
  listResult,
  loading,
  upgradingId,
  upgradingBatch,
  upgradeStatuses,
  onScan,
  onUpgradeOne,
  onUpgradeMany,
}: AppsPageProps) {
  const [query, setQuery] = useState("");
  const [selectedIds, setSelectedIds] = useState<string[]>([]);

  const apps = listResult?.apps ?? [];

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return apps;
    return apps.filter(
      (a) => a.name.toLowerCase().includes(q) || a.id.toLowerCase().includes(q),
    );
  }, [apps, query]);

  const effectiveSelected = useMemo(
    () =>
      apps
        .map((a) => a.id)
        .filter((id) => selectedIds.includes(id) && !upgradeStatuses[id]?.success),
    [apps, selectedIds, upgradeStatuses],
  );

  const toggleId = (id: string) => {
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const allSelected =
    filtered.length > 0 &&
    filtered.every((a) => selectedIds.includes(a.id));

  const toggleSelectAll = () => {
    if (allSelected) {
      setSelectedIds([]);
    } else {
      setSelectedIds(filtered.map((a) => a.id));
    }
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-50">
            Atualizador de Apps (WinGet)
          </h1>
          <p className="mt-0.5 text-xs text-zinc-400">
            Atualize programas direto das fontes oficiais da Microsoft via WinGet
            {listResult?.winget_version ? ` (${listResult.winget_version})` : ""}.
          </p>
        </div>
        <div className="flex flex-wrap items-center gap-2">
          <button
            onClick={onScan}
            disabled={loading || upgradingBatch || upgradingId !== null}
            className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-zinc-100 transition-colors hover:border-[#e5a93c]/40 hover:bg-white/[0.08] disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-3.5 w-3.5 text-[#e5a93c] ${loading ? "animate-spin" : ""}`} />
            <span>{loading ? "Verificando..." : "Verificar Atualizações"}</span>
          </button>
          <button
            onClick={() => onUpgradeMany(effectiveSelected)}
            disabled={
              effectiveSelected.length === 0 ||
              upgradingBatch ||
              upgradingId !== null ||
              loading
            }
            className="inline-flex items-center gap-1.5 rounded-lg bg-[#e5a93c] px-3.5 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-[#f2bd57] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            <Download className="h-3.5 w-3.5" />
            <span>
              {upgradingBatch
                ? "Atualizando..."
                : `Atualizar Selecionados (${effectiveSelected.length})`}
            </span>
          </button>
        </div>
      </div>

      {!listResult ? (
        <div className="sett-panel flex flex-col items-center justify-center rounded-xl py-16 text-center px-6">
          <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#e5a93c]/30 bg-[#e5a93c]/12 text-[#e5a93c]">
            <Package className="h-6 w-6" />
          </div>
          <h2 className="mt-4 text-base font-semibold text-zinc-100">
            Mantenha seus programas atualizados
          </h2>
          <p className="mt-1 max-w-md text-xs text-zinc-400">
            Clique em <strong>Verificar Atualizações</strong> para consultar o WinGet e descobrir quais aplicativos têm novas versões oficiais disponíveis.
          </p>
          <button
            onClick={onScan}
            disabled={loading}
            className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-[#e5a93c] px-4 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-[#f2bd57] disabled:opacity-50 cursor-pointer"
          >
            <RefreshCw className={`h-4 w-4 ${loading ? "animate-spin" : ""}`} />
            <span>{loading ? "Verificando..." : "Verificar Atualizações"}</span>
          </button>
        </div>
      ) : !listResult.available ? (
        <div className="rounded-xl border border-[#c9384a]/35 bg-[#c9384a]/10 p-5 text-xs text-rose-100 flex items-start gap-3">
          <AlertTriangle className="h-5 w-5 shrink-0 text-[#f06e7e]" />
          <div>
            <p className="font-semibold text-sm">WinGet não disponível</p>
            <p className="mt-1 text-rose-100/80">{listResult.message}</p>
          </div>
        </div>
      ) : apps.length === 0 ? (
        <div className="sett-panel flex flex-col items-center justify-center rounded-xl py-14 text-center px-6">
          <CheckCircle2 className="h-9 w-9 text-emerald-400" />
          <p className="mt-3 text-sm font-semibold text-zinc-100">
            Tudo atualizado!
          </p>
          <p className="mt-1 text-xs text-zinc-400">
            {listResult.message ?? "Nenhuma atualização pendente encontrada pelo WinGet."}
          </p>
        </div>
      ) : (
        <div className="space-y-3">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <div className="relative flex-1 min-w-[220px]">
              <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
              <input
                type="text"
                value={query}
                onChange={(e) => setQuery(e.target.value)}
                placeholder="Buscar por nome ou ID do pacote..."
                className="w-full rounded-lg border border-white/10 bg-black/25 py-2 pl-9 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#e5a93c]/50 focus:outline-none"
              />
            </div>

            <label className="inline-flex items-center gap-2 text-xs text-zinc-200 cursor-pointer">
              <input
                type="checkbox"
                checked={allSelected}
                onChange={toggleSelectAll}
                className="h-4 w-4 rounded accent-[#e5a93c]"
              />
              <span>
                {allSelected ? "Desmarcar todos" : "Selecionar todos"} ({filtered.length})
              </span>
            </label>
          </div>

          <div className="space-y-2">
            {filtered.map((app) => {
              const status = upgradeStatuses[app.id];
              const isBusy = upgradingId === app.id || (upgradingBatch && selectedIds.includes(app.id));
              const checked = selectedIds.includes(app.id);
              return (
                <div
                  key={app.id}
                  className="sett-panel sett-panel-hover flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3"
                >
                  <label className="flex min-w-0 flex-1 items-start gap-3 cursor-pointer">
                    <input
                      type="checkbox"
                      checked={checked}
                      disabled={isBusy || status?.success}
                      onChange={() => toggleId(app.id)}
                      className="mt-1 h-4 w-4 shrink-0 rounded accent-[#e5a93c]"
                    />
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="truncate text-sm font-semibold text-zinc-100">
                          {app.name}
                        </span>
                        <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-zinc-400">
                          {app.source}
                        </span>
                        {status?.success && (
                          <span className="rounded-full border border-emerald-500/30 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                            Atualizado
                          </span>
                        )}
                        {status && !status.success && (
                          <span
                            className="rounded-full border border-[#c9384a]/40 bg-[#c9384a]/15 px-2 py-0.5 text-[10px] font-medium text-rose-200"
                            title={status.message}
                          >
                            Falhou
                          </span>
                        )}
                      </div>
                      <div className="mt-1 flex flex-wrap items-center gap-2 text-[11px] text-zinc-400">
                        <span className="font-mono text-zinc-500">{app.id}</span>
                        <span>•</span>
                        <span className="inline-flex items-center gap-1 font-mono">
                          <span>{app.installed_version || "?"}</span>
                          <ArrowRight className="h-3 w-3 text-[#e5a93c]" />
                          <span className="text-[#f2c66d]">{app.available_version}</span>
                        </span>
                      </div>
                      {status && !status.success && (
                        <p className="mt-1 text-[11px] text-rose-300/90 truncate" title={status.message}>
                          {status.message}
                        </p>
                      )}
                    </div>
                  </label>

                  <button
                    onClick={() => onUpgradeOne(app.id)}
                    disabled={isBusy || upgradingBatch || upgradingId !== null || status?.success}
                    className="inline-flex items-center gap-1.5 rounded-lg border border-[#e5a93c]/35 bg-[#e5a93c]/12 px-3 py-1.5 text-[11px] font-semibold text-[#f7d288] transition-colors hover:bg-[#e5a93c]/25 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer shrink-0"
                  >
                    <Download className={`h-3.5 w-3.5 ${isBusy ? "animate-pulse" : ""}`} />
                    <span>{status?.success ? "Concluído" : isBusy ? "Atualizando..." : "Atualizar"}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </div>
      )}
    </div>
  );
}
