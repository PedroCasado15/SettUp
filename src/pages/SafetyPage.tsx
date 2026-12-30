import { useState } from "react";
import {
  ShieldCheck,
  ShieldPlus,
  RotateCcw,
  Trash2,
  History,
  ShieldAlert,
} from "lucide-react";
import type { HistoryEntry } from "../lib/tauri";
import { formatDateTime } from "../lib/tauri";

interface SafetyPageProps {
  isAdmin: boolean;
  history: HistoryEntry[];
  creatingRestorePoint: boolean;
  revertingId: string | null;
  onCreateRestorePoint: (description?: string) => void;
  onRevertEntry: (id: string) => void;
  onClearHistory: () => void;
  onRelaunchAdmin: () => void;
}

const CATEGORY_LABELS: Record<string, string> = {
  cleanup: "Limpeza",
  startup: "Inicialização",
  tweaks: "Ajuste",
  personalization: "Personalização",
  power: "Energia",
  apps: "Apps",
  automation: "Automação",
  safety: "Segurança",
};

export function SafetyPage({
  isAdmin,
  history,
  creatingRestorePoint,
  revertingId,
  onCreateRestorePoint,
  onRevertEntry,
  onClearHistory,
  onRelaunchAdmin,
}: SafetyPageProps) {
  const [description, setDescription] = useState("SettUp - Antes de otimizar");

  const handleSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    onCreateRestorePoint(description);
  };

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-zinc-50">
          Segurança & Histórico
        </h1>
        <p className="mt-0.5 text-xs text-zinc-400">
          Crie Pontos de Restauração oficiais do Windows e reverta alterações registradas localmente.
        </p>
      </div>

      {/* Criar Ponto de Restauração */}
      <form
        onSubmit={handleSubmit}
        className="sett-panel rounded-xl p-5 space-y-4 border-[#c9384a]/25"
      >
        <div className="flex items-start gap-3">
          <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#c9384a]/35 bg-[#c9384a]/15 text-[#f06e7e]">
            <ShieldCheck className="h-5 w-5" />
          </div>
          <div>
            <h2 className="text-base font-semibold text-zinc-50">
              Ponto de Restauração do Windows
            </h2>
            <p className="mt-0.5 text-xs text-zinc-400">
              Permite voltar o Windows exatamente para como estava agora caso algo não fique do seu gosto.
              O Windows permite criar até 1 ponto automático a cada 24 horas.
            </p>
          </div>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <input
            type="text"
            value={description}
            onChange={(e) => setDescription(e.target.value)}
            maxLength={64}
            placeholder="Descrição do ponto (ex.: SettUp - Antes de otimizar)"
            className="flex-1 min-w-[240px] rounded-lg border border-white/10 bg-black/30 px-3 py-2 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#e5a93c]/50 focus:outline-none"
          />
          {isAdmin ? (
            <button
              type="submit"
              disabled={creatingRestorePoint}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#c9384a] px-4 py-2 text-xs font-semibold text-white transition-colors hover:bg-[#dc4458] disabled:opacity-60 cursor-pointer"
            >
              <ShieldPlus className="h-3.5 w-3.5" />
              <span>
                {creatingRestorePoint ? "Criando ponto..." : "Criar Ponto de Restauração"}
              </span>
            </button>
          ) : (
            <button
              type="button"
              onClick={onRelaunchAdmin}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#c9384a]/45 bg-[#c9384a]/20 px-4 py-2 text-xs font-semibold text-rose-100 transition-colors hover:bg-[#c9384a]/35 cursor-pointer"
            >
              <ShieldAlert className="h-3.5 w-3.5 text-[#f06e7e]" />
              <span>Reiniciar como Admin</span>
            </button>
          )}
        </div>
      </form>

      {/* Histórico */}
      <section className="space-y-3">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2">
            <History className="h-4 w-4 text-[#e5a93c]" />
            <h2 className="text-sm font-semibold text-zinc-100">
              Histórico local ({history.length})
            </h2>
          </div>
          {history.length > 0 && (
            <button
              onClick={onClearHistory}
              className="inline-flex items-center gap-1 rounded-lg border border-white/10 bg-white/[0.03] px-2.5 py-1 text-[11px] font-medium text-zinc-300 transition-colors hover:border-[#c9384a]/40 hover:text-rose-200 cursor-pointer"
            >
              <Trash2 className="h-3 w-3" />
              <span>Limpar log</span>
            </button>
          )}
        </div>

        {history.length === 0 ? (
          <div className="sett-panel rounded-xl py-12 text-center">
            <p className="text-sm font-medium text-zinc-300">
              Nenhuma ação registrada ainda
            </p>
            <p className="mt-1 text-xs text-zinc-500">
              Tudo o que você limpar, alterar ou restaurar aparecerá aqui.
            </p>
          </div>
        ) : (
          <div className="space-y-2">
            {history.map((entry) => (
              <div
                key={entry.id}
                className="sett-panel flex flex-wrap items-center justify-between gap-3 rounded-xl px-4 py-3"
              >
                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span className="rounded-full border border-white/10 bg-white/[0.05] px-2 py-0.5 text-[10px] font-medium text-[#f2c66d]">
                      {CATEGORY_LABELS[entry.category] ?? entry.category}
                    </span>
                    <span className="text-xs font-semibold text-zinc-100">
                      {entry.title}
                    </span>
                    <span className="text-[11px] text-zinc-500">
                      {formatDateTime(entry.timestamp)}
                    </span>
                  </div>
                  <p className="mt-1 text-xs text-zinc-400">{entry.details}</p>
                </div>

                {entry.reversible && (
                  <button
                    onClick={() => onRevertEntry(entry.id)}
                    disabled={revertingId === entry.id}
                    className="inline-flex items-center gap-1 rounded-lg border border-[#e5a93c]/35 bg-[#e5a93c]/12 px-2.5 py-1.5 text-[11px] font-medium text-[#f7d288] transition-colors hover:bg-[#e5a93c]/25 disabled:opacity-50 cursor-pointer"
                  >
                    <RotateCcw
                      className={`h-3 w-3 ${revertingId === entry.id ? "animate-spin" : ""}`}
                    />
                    <span>Reverter</span>
                  </button>
                )}
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}
