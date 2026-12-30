import { useMemo, useState } from "react";
import {
  Rocket,
  Search,
  RefreshCw,
  ShieldAlert,
  Trash2,
  AlertTriangle,
} from "lucide-react";
import type { StartupItem } from "../lib/tauri";
import { ToggleSwitch } from "../components/ToggleSwitch";

interface StartupPageProps {
  items: StartupItem[];
  loading: boolean;
  isAdmin: boolean;
  removingKey: string | null;
  onRefresh: () => void;
  onToggle: (item: StartupItem, enabled: boolean) => void;
  onRemoveOrphan: (item: StartupItem) => void;
  onRelaunchAdmin: () => void;
}

type FilterMode = "all" | "enabled" | "disabled" | "orphans";

export function StartupPage({
  items,
  loading,
  isAdmin,
  removingKey,
  onRefresh,
  onToggle,
  onRemoveOrphan,
  onRelaunchAdmin,
}: StartupPageProps) {
  const [query, setQuery] = useState("");
  const [filter, setFilter] = useState<FilterMode>("all");
  const [orphanToRemove, setOrphanToRemove] = useState<StartupItem | null>(null);

  const orphanCount = useMemo(
    () => items.filter((i) => i.target_missing).length,
    [items],
  );
  const enabledCount = useMemo(
    () => items.filter((i) => i.enabled).length,
    [items],
  );

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    return items.filter((item) => {
      if (filter === "enabled" && !item.enabled) return false;
      if (filter === "disabled" && item.enabled) return false;
      if (filter === "orphans" && !item.target_missing) return false;
      if (!q) return true;
      return (
        item.name.toLowerCase().includes(q) ||
        item.command.toLowerCase().includes(q) ||
        (item.resolved_path?.toLowerCase().includes(q) ?? false)
      );
    });
  }, [items, query, filter]);

  const confirmRemove = () => {
    if (!orphanToRemove) return;
    const item = orphanToRemove;
    setOrphanToRemove(null);
    onRemoveOrphan(item);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-50">
            Programas na Inicialização
          </h1>
          <p className="mt-0.5 text-xs text-zinc-400">
            Usa o mesmo mecanismo oficial do Gerenciador de Tarefas (StartupApproved): desativar nunca apaga a entrada original.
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

      {/* Filtros e busca */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="relative flex-1 min-w-[220px]">
          <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
          <input
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar programa ou caminho..."
            className="w-full rounded-lg border border-white/10 bg-black/25 py-2 pl-9 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#e5a93c]/50 focus:outline-none"
          />
        </div>

        <div className="flex flex-wrap items-center rounded-lg border border-white/10 bg-black/25 p-1 text-xs">
          {(
            [
              ["all", `Todos (${items.length})`],
              ["enabled", `Ativos (${enabledCount})`],
              ["disabled", `Desativados (${items.length - enabledCount})`],
              ["orphans", `Órfãos (${orphanCount})`],
            ] as [FilterMode, string][]
          ).map(([mode, label]) => (
            <button
              key={mode}
              onClick={() => setFilter(mode)}
              className={`rounded-md px-2.5 py-1 text-[11px] font-medium transition-colors cursor-pointer ${
                filter === mode
                  ? mode === "orphans"
                    ? "bg-[#c9384a]/25 text-rose-200"
                    : "bg-[#e5a93c]/20 text-[#f2c66d]"
                  : "text-zinc-400 hover:text-zinc-200"
              }`}
            >
              {label}
            </button>
          ))}
        </div>
      </div>

      {/* Banner de órfãos detectados */}
      {orphanCount > 0 && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#c9384a]/35 bg-[#c9384a]/10 px-4 py-3 text-xs text-rose-100">
          <div className="flex items-center gap-2.5">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#f06e7e]" />
            <span>
              <strong>
                {orphanCount}{" "}
                {orphanCount === 1
                  ? "entrada órfã encontrada"
                  : "entradas órfãs encontradas"}
              </strong>{" "}
              — o executável não existe mais no computador (geralmente sobra de programas desinstalados). A remoção faz backup automático no Histórico.
            </span>
          </div>
          {filter !== "orphans" && (
            <button
              onClick={() => setFilter("orphans")}
              className="rounded-lg border border-[#c9384a]/45 bg-[#c9384a]/22 px-3 py-1 text-[11px] font-semibold text-white transition-colors hover:bg-[#c9384a]/38 cursor-pointer"
            >
              Ver órfãos
            </button>
          )}
        </div>
      )}

      {!isAdmin && items.some((i) => i.requires_admin) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#e5a93c]/25 bg-[#e5a93c]/8 px-4 py-2.5 text-xs text-amber-100">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 text-[#e5a93c]" />
            <span>
              Itens marcados como{" "}
              <strong title="Registro global da máquina (HKEY_LOCAL_MACHINE)">
                Todos os usuários
              </strong>{" "}
              exigem Administrador para serem alterados ou removidos.
            </span>
          </div>
          <button
            onClick={onRelaunchAdmin}
            className="text-[11px] font-semibold text-[#f2c66d] hover:underline cursor-pointer"
          >
            Reiniciar como Admin
          </button>
        </div>
      )}

      {/* Lista */}
      {filtered.length === 0 ? (
        <div className="sett-panel flex flex-col items-center justify-center rounded-xl py-14 text-center">
          <Rocket className="h-8 w-8 text-zinc-500" />
          <p className="mt-3 text-sm font-medium text-zinc-300">
            {filter === "orphans"
              ? "Nenhuma entrada órfã encontrada"
              : "Nenhum item encontrado"}
          </p>
          <p className="mt-1 text-xs text-zinc-500">
            {filter === "orphans"
              ? "Todas as entradas da inicialização apontam para arquivos existentes."
              : "Ajuste o filtro ou clique em Atualizar para ler novamente as entradas do Registro."}
          </p>
        </div>
      ) : (
        <div className="space-y-2">
          {filtered.map((item) => {
            const key = `${item.scope}:${item.name}`;
            const locked = item.requires_admin && !isAdmin;
            const isRemoving = removingKey === key;
            return (
              <div
                key={key}
                className={`sett-panel sett-panel-hover flex flex-wrap items-center justify-between gap-4 rounded-xl px-4 py-3 ${
                  item.target_missing ? "border-[#c9384a]/30" : ""
                }`}
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="text-sm font-semibold text-zinc-100">
                      {item.name}
                    </span>
                    <span
                      title={
                        item.scope === "machine"
                          ? "Chave técnica: HKEY_LOCAL_MACHINE (todos os usuários)"
                          : "Chave técnica: HKEY_CURRENT_USER (somente sua conta)"
                      }
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                        item.scope === "machine"
                          ? "border-[#c9384a]/35 bg-[#c9384a]/12 text-rose-200"
                          : "border-white/10 bg-white/[0.04] text-zinc-300"
                      }`}
                    >
                      {item.scope === "machine" ? "Todos os usuários (Admin)" : "Somente sua conta"}
                    </span>
                    <span
                      className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                        item.enabled
                          ? "border-emerald-500/30 bg-emerald-500/10 text-emerald-300"
                          : "border-zinc-600/40 bg-zinc-700/25 text-zinc-400"
                      }`}
                    >
                      {item.enabled ? "Ativo" : "Desativado"}
                    </span>
                    {item.target_missing && (
                      <span className="rounded-full border border-[#c9384a]/45 bg-[#c9384a]/18 px-2 py-0.5 text-[10px] font-semibold text-rose-200">
                        Órfão • arquivo não encontrado
                      </span>
                    )}
                  </div>
                  <p
                    className="mt-1 truncate font-mono text-[11px] text-zinc-500"
                    title={item.command}
                  >
                    {item.command}
                  </p>
                </div>

                <div className="flex items-center gap-3 shrink-0">
                  {item.target_missing && (
                    <button
                      onClick={() => setOrphanToRemove(item)}
                      disabled={locked || isRemoving}
                      title={
                        locked
                          ? "Reinicie como Administrador para remover esta entrada de sistema."
                          : "Remover entrada órfã do Registro (com backup no Histórico)"
                      }
                      className="inline-flex items-center gap-1.5 rounded-lg border border-[#c9384a]/40 bg-[#c9384a]/15 px-2.5 py-1.5 text-[11px] font-medium text-rose-100 transition-colors hover:bg-[#c9384a]/30 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                    >
                      <Trash2 className="h-3.5 w-3.5 text-[#f06e7e]" />
                      <span>{isRemoving ? "Removendo..." : "Remover órfão"}</span>
                    </button>
                  )}
                  <ToggleSwitch
                    checked={item.enabled}
                    disabled={locked}
                    label={`Alternar inicialização de ${item.name}`}
                    onChange={(next) => onToggle(item, next)}
                  />
                </div>
              </div>
            );
          })}
        </div>
      )}

      {/* Modal de confirmação para remoção de entrada órfã */}
      {orphanToRemove && (
        <div className="animate-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
          <div className="animate-modal-pop w-full max-w-md rounded-2xl border border-white/12 bg-[#14141c] p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#c9384a]/40 bg-[#c9384a]/15 text-[#f06e7e]">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div className="min-w-0 flex-1">
                <h3 className="text-base font-semibold text-zinc-50">
                  Remover entrada órfã
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                  Deseja remover{" "}
                  <strong className="text-zinc-100">{orphanToRemove.name}</strong> da
                  inicialização do Windows (
                  <span
                    title={
                      orphanToRemove.scope === "machine"
                        ? "HKEY_LOCAL_MACHINE"
                        : "HKEY_CURRENT_USER"
                    }
                  >
                    {orphanToRemove.scope === "machine"
                      ? "Todos os usuários"
                      : "Somente sua conta"}
                  </span>
                  )?
                </p>
                <div className="mt-2.5 rounded-lg border border-white/10 bg-black/35 px-2.5 py-2 font-mono text-[10px] text-zinc-400 break-all">
                  {orphanToRemove.resolved_path ?? orphanToRemove.command}
                </div>
                <p className="mt-2 text-[11px] text-emerald-300/90">
                  Um backup completo da entrada será salvo em{" "}
                  <strong>Segurança &amp; Histórico</strong> para você poder restaurar com 1 clique se precisar.
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setOrphanToRemove(null)}
                className="rounded-lg border border-white/12 bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={confirmRemove}
                className="rounded-lg bg-[#c9384a] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#dc4458] cursor-pointer"
              >
                Remover entrada
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
