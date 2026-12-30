import { useState } from "react";
import {
  Timer,
  Play,
  Power,
  Sparkles,
  Wifi,
  Package,
  Trash2,
  AlertTriangle,
  Clock,
  CheckCircle2,
  RefreshCw,
} from "lucide-react";
import type { AutomationConfig, AutomationStatus } from "../lib/tauri";
import { formatDateTime } from "../lib/tauri";
import { ToggleSwitch } from "../components/ToggleSwitch";

interface AutomationPageProps {
  status: AutomationStatus | null;
  saving: boolean;
  running: boolean;
  onSaveConfig: (config: AutomationConfig) => void;
  onRunNow: () => void;
}

const FREQUENCY_OPTIONS: {
  id: "always" | "daily" | "weekly";
  label: string;
  hint: string;
}[] = [
  { id: "always", label: "Sempre", hint: "Em toda abertura/boot" },
  { id: "daily", label: "1x por dia", hint: "Recomendado (24h)" },
  { id: "weekly", label: "1x por semana", hint: "A cada 7 dias" },
];

const TRIGGER_LABELS: Record<string, string> = {
  windows_startup: "ao ligar o Windows",
  app_open: "ao abrir o SettUp",
  manual: "execução manual",
};

export function AutomationPage({
  status,
  saving,
  running,
  onSaveConfig,
  onRunNow,
}: AutomationPageProps) {
  const [confirmRecycleOpen, setConfirmRecycleOpen] = useState(false);

  if (!status) {
    return (
      <div className="sett-panel flex flex-col items-center justify-center rounded-xl py-16 text-center">
        <Timer className="h-8 w-8 text-[#e5a93c] animate-pulse" />
        <p className="mt-3 text-sm text-zinc-300">
          Carregando configurações de automação...
        </p>
      </div>
    );
  }

  const { config } = status;

  const updateField = <K extends keyof AutomationConfig>(
    key: K,
    value: AutomationConfig[K],
  ) => {
    onSaveConfig({ ...config, [key]: value });
  };

  const handleToggleRecycleBin = (next: boolean) => {
    if (next) {
      setConfirmRecycleOpen(true);
    } else {
      updateField("empty_recycle_bin", false);
    }
  };

  const confirmEnableRecycleBin = () => {
    setConfirmRecycleOpen(false);
    updateField("empty_recycle_bin", true);
  };

  const handleRepairPath = () => {
    onSaveConfig({ ...config });
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-50">
            Automações Seguras
          </h1>
          <p className="mt-0.5 text-xs text-zinc-400">
            Deixe a manutenção básica rodando sozinha — sem janelas pretas, sem Admin e gastando 0 MB de RAM depois de concluir.
          </p>
        </div>

        <button
          onClick={onRunNow}
          disabled={running || saving}
          className="inline-flex items-center gap-1.5 rounded-lg bg-[#e5a93c] px-3.5 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-[#f2bd57] disabled:opacity-50 cursor-pointer"
        >
          {running ? (
            <RefreshCw className="h-3.5 w-3.5 animate-spin" />
          ) : (
            <Play className="h-3.5 w-3.5" />
          )}
          <span>{running ? "Executando..." : "Executar Rotina Agora"}</span>
        </button>
      </div>

      {/* Card principal: Toggle Mestre + Última execução */}
      <div
        className={`sett-panel rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 ${
          config.enabled ? "border-[#e5a93c]/35 bg-[#e5a93c]/[0.06]" : ""
        }`}
      >
        <div className="flex items-start gap-3 min-w-0 flex-1">
          <div
            className={`flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border ${
              config.enabled
                ? "border-[#e5a93c]/40 bg-[#e5a93c]/18 text-[#e5a93c]"
                : "border-white/10 bg-white/[0.04] text-zinc-400"
            }`}
          >
            <Power className="h-5 w-5" />
          </div>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2">
              <h2 className="text-base font-semibold text-zinc-50">
                Ativar Automações
              </h2>
              <span
                className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                  config.enabled
                    ? "border-emerald-500/30 bg-emerald-500/12 text-emerald-300"
                    : "border-white/10 bg-white/[0.04] text-zinc-400"
                }`}
              >
                {config.enabled ? "Ativado" : "Desativado"}
              </span>
            </div>
            {config.last_run_at ? (
              <p className="mt-1 text-xs text-zinc-400">
                Última execução:{" "}
                <strong className="text-zinc-200">
                  {formatDateTime(config.last_run_at)}
                </strong>{" "}
                ({TRIGGER_LABELS[config.last_run_trigger ?? ""] ?? "manual"})
                {config.last_run_summary ? ` — ${config.last_run_summary}` : ""}
              </p>
            ) : (
              <p className="mt-1 text-xs text-zinc-400">
                Nenhuma execução automática registrada ainda.
              </p>
            )}
          </div>
        </div>

        <ToggleSwitch
          checked={config.enabled}
          disabled={saving}
          label="Ativar Automações"
          onChange={(next) => updateField("enabled", next)}
        />
      </div>

      {/* Aviso se o executável mudou de pasta */}
      {status.startup_registered && !status.startup_path_matches_current_exe && (
        <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e5a93c]/35 bg-[#e5a93c]/10 px-4 py-3 text-xs text-amber-100">
          <div className="flex items-center gap-2">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#e5a93c]" />
            <span>
              A inicialização automática aponta para um caminho antigo do SettUp. Atualize para apontar para este executável.
            </span>
          </div>
          <button
            onClick={handleRepairPath}
            disabled={saving}
            className="rounded-lg bg-[#e5a93c]/25 px-3 py-1 text-[11px] font-semibold text-[#f7d288] hover:bg-[#e5a93c]/35 cursor-pointer"
          >
            Atualizar caminho
          </button>
        </div>
      )}

      {/* Quando executar */}
      <section className="space-y-2.5">
        <div className="flex items-center gap-2 px-1">
          <Clock className="h-4 w-4 text-[#e5a93c]" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Quando Executar
          </h2>
        </div>

        <div className="sett-panel rounded-xl divide-y divide-white/[0.06]">
          <div className="flex items-center justify-between gap-4 px-4 py-3.5">
            <div>
              <div className="text-sm font-semibold text-zinc-100">
                Ao abrir o SettUp
              </div>
              <p className="mt-0.5 text-xs text-zinc-400">
                Roda discretamente em segundo plano assim que você abre o aplicativo (respeitando a frequência abaixo).
              </p>
            </div>
            <ToggleSwitch
              checked={config.run_on_app_open}
              disabled={saving}
              label="Executar ao abrir o SettUp"
              onChange={(next) => updateField("run_on_app_open", next)}
            />
          </div>

          <div className="flex items-center justify-between gap-4 px-4 py-3.5">
            <div>
              <div className="flex flex-wrap items-center gap-2">
                <span className="text-sm font-semibold text-zinc-100">
                  Iniciar com o Windows (silencioso)
                </span>
                {status.startup_registered && (
                  <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                    Registrado em HKCU\Run
                  </span>
                )}
              </div>
              <p className="mt-0.5 text-xs text-zinc-400">
                Executa com <code className="text-zinc-300">--autorun</code> sem abrir janela nem WebView2 e fecha sozinho para gastar <strong>0 MB de RAM</strong>.
              </p>
            </div>
            <ToggleSwitch
              checked={config.run_on_windows_startup}
              disabled={saving}
              label="Iniciar com o Windows silenciosamente"
              onChange={(next) => updateField("run_on_windows_startup", next)}
            />
          </div>

          <div className="px-4 py-3.5 space-y-2.5">
            <div className="text-xs font-semibold text-zinc-200">
              Frequência mínima entre execuções
            </div>
            <div className="grid gap-2 sm:grid-cols-3">
              {FREQUENCY_OPTIONS.map((opt) => {
                const active = config.frequency === opt.id;
                return (
                  <button
                    key={opt.id}
                    type="button"
                    disabled={saving}
                    onClick={() => updateField("frequency", opt.id)}
                    className={`rounded-lg border px-3 py-2.5 text-left transition-colors cursor-pointer disabled:opacity-50 ${
                      active
                        ? "border-[#e5a93c]/50 bg-[#e5a93c]/14 text-[#f7d288]"
                        : "border-white/10 bg-black/20 text-zinc-300 hover:border-white/25"
                    }`}
                  >
                    <div className="flex items-center justify-between text-xs font-semibold">
                      <span>{opt.label}</span>
                      {active && <CheckCircle2 className="h-3.5 w-3.5 text-[#e5a93c]" />}
                    </div>
                    <div className="mt-0.5 text-[11px] text-zinc-400">{opt.hint}</div>
                  </button>
                );
              })}
            </div>
          </div>
        </div>
      </section>

      {/* Tarefas incluídas */}
      <section className="space-y-2.5">
        <div className="flex items-center gap-2 px-1">
          <Sparkles className="h-4 w-4 text-[#e5a93c]" />
          <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
            Tarefas Incluídas na Rotina
          </h2>
        </div>

        <div className="space-y-2">
          <div className="sett-panel sett-panel-hover flex items-center justify-between gap-4 rounded-xl px-4 py-3.5">
            <div className="flex items-start gap-3">
              <Sparkles className="h-4 w-4 text-[#e5a93c] mt-0.5 shrink-0" />
              <div>
                <div className="text-sm font-semibold text-zinc-100">
                  Limpar Temporários do Usuário (%TEMP%)
                </div>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Remove arquivos temporários sem uso. Arquivos abertos são ignorados automaticamente.
                </p>
              </div>
            </div>
            <ToggleSwitch
              checked={config.clean_user_temp}
              disabled={saving}
              label="Limpar Temporários do Usuário"
              onChange={(next) => updateField("clean_user_temp", next)}
            />
          </div>

          <div className="sett-panel sett-panel-hover flex items-center justify-between gap-4 rounded-xl px-4 py-3.5">
            <div className="flex items-start gap-3">
              <Sparkles className="h-4 w-4 text-emerald-400 mt-0.5 shrink-0" />
              <div>
                <div className="text-sm font-semibold text-zinc-100">
                  Limpar Cache de Shaders DirectX e Miniaturas
                </div>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Limpa apenas <code className="text-zinc-300">D3DSCache</code>, <code className="text-zinc-300">thumbcache_*.db</code> e <code className="text-zinc-300">iconcache_*.db</code>.
                </p>
              </div>
            </div>
            <ToggleSwitch
              checked={config.clean_shaders_and_thumbs}
              disabled={saving}
              label="Limpar Shaders e Miniaturas"
              onChange={(next) => updateField("clean_shaders_and_thumbs", next)}
            />
          </div>

          <div className="sett-panel sett-panel-hover flex items-center justify-between gap-4 rounded-xl px-4 py-3.5">
            <div className="flex items-start gap-3">
              <Wifi className="h-4 w-4 text-sky-400 mt-0.5 shrink-0" />
              <div>
                <div className="text-sm font-semibold text-zinc-100">
                  Limpar Cache DNS (ipconfig /flushdns)
                </div>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Renova o cache de endereços de rede sem derrubar sua conexão <span className="text-amber-200/85">(requer Admin no Windows 11)</span>.
                </p>
              </div>
            </div>
            <ToggleSwitch
              checked={config.flush_dns}
              disabled={saving}
              label="Limpar Cache DNS"
              onChange={(next) => updateField("flush_dns", next)}
            />
          </div>

          <div className="sett-panel sett-panel-hover flex items-center justify-between gap-4 rounded-xl px-4 py-3.5">
            <div className="flex items-start gap-3">
              <Package className="h-4 w-4 text-[#e5a93c] mt-0.5 shrink-0" />
              <div>
                <div className="text-sm font-semibold text-zinc-100">
                  Verificar atualizações de Apps (WinGet)
                </div>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Apenas consulta (não instala sozinho) e exibe o contador dourado ao lado de <strong>Apps (WinGet)</strong> na barra lateral.
                </p>
              </div>
            </div>
            <ToggleSwitch
              checked={config.check_winget_updates}
              disabled={saving}
              label="Verificar atualizações WinGet"
              onChange={(next) => updateField("check_winget_updates", next)}
            />
          </div>

          <div className="sett-panel sett-panel-hover flex items-center justify-between gap-4 rounded-xl px-4 py-3.5 border-[#c9384a]/25">
            <div className="flex items-start gap-3">
              <Trash2 className="h-4 w-4 text-[#f06e7e] mt-0.5 shrink-0" />
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-sm font-semibold text-zinc-100">
                    Esvaziar a Lixeira automaticamente
                  </span>
                  <span className="rounded-full border border-[#c9384a]/40 bg-[#c9384a]/15 px-2 py-0.5 text-[10px] font-medium text-rose-200">
                    Desmarcada por padrão • Irreversível
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Atenção: arquivos que estiverem na Lixeira serão apagados permanentemente quando a rotina rodar.
                </p>
              </div>
            </div>
            <ToggleSwitch
              checked={config.empty_recycle_bin}
              disabled={saving}
              label="Esvaziar a Lixeira automaticamente"
              onChange={handleToggleRecycleBin}
            />
          </div>
        </div>
      </section>

      <div className="rounded-xl border border-emerald-500/20 bg-emerald-500/5 px-4 py-2.5 text-[11px] text-emerald-100/85">
        <strong>Proteção garantida:</strong> a busca de <strong>Arquivos Antigos</strong> (Downloads, Área de Trabalho e Documentos) nunca roda automaticamente — ela sempre exige sua revisão manual.
      </div>

      {/* Modal de confirmação para Lixeira automática */}
      {confirmRecycleOpen && (
        <div className="animate-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
          <div className="animate-modal-pop w-full max-w-md rounded-2xl border border-white/12 bg-[#14141c] p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#c9384a]/40 bg-[#c9384a]/15 text-[#f06e7e]">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-zinc-50">
                  Ativar esvaziamento automático da Lixeira?
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                  Toda vez que a automação rodar, os arquivos que estiverem na{" "}
                  <strong className="text-zinc-100">Lixeira do Windows</strong>{" "}
                  serão apagados permanentemente sem pedir confirmação novamente.
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setConfirmRecycleOpen(false)}
                className="rounded-lg border border-white/12 bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={confirmEnableRecycleBin}
                className="rounded-lg bg-[#c9384a] px-4 py-1.5 text-xs font-semibold text-white hover:bg-[#dc4458] cursor-pointer"
              >
                Sim, ativar mesmo assim
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
