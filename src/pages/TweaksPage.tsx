import { useMemo } from "react";
import {
  RotateCcw,
  ShieldPlus,
  Zap,
  Laptop,
  Monitor,
  AlertTriangle,
  CheckCircle2,
  ShieldAlert,
} from "lucide-react";
import type { PowerPlan, SystemOverview, TweakItem } from "../lib/tauri";
import { ToggleSwitch } from "../components/ToggleSwitch";

interface TweaksPageProps {
  tweaks: TweakItem[];
  powerPlans: PowerPlan[];
  overview: SystemOverview | null;
  busyId: string | null;
  restoringAll: boolean;
  creatingRestorePoint: boolean;
  onToggleTweak: (tweak: TweakItem, optimized: boolean) => void;
  onRestoreAll: () => void;
  onSelectPowerPlan: (guid: string) => void;
  onQuickRestorePoint: () => void;
  onRelaunchAdmin: () => void;
}

export function TweaksPage({
  tweaks,
  powerPlans,
  overview,
  busyId,
  restoringAll,
  creatingRestorePoint,
  onToggleTweak,
  onRestoreAll,
  onSelectPowerPlan,
  onQuickRestorePoint,
  onRelaunchAdmin,
}: TweaksPageProps) {
  const grouped = useMemo(() => {
    const map = new Map<string, TweakItem[]>();
    for (const item of tweaks) {
      const list = map.get(item.category) ?? [];
      list.push(item);
      map.set(item.category, list);
    }
    return Array.from(map.entries());
  }, [tweaks]);

  const isLaptop = overview?.is_laptop ?? false;
  const isAdmin = overview?.is_admin ?? false;

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-50">
            Ajustes do Windows
          </h1>
          <p className="mt-0.5 text-xs text-zinc-400">
            Ajustes seguros e reversíveis com backup automático antes da primeira alteração.
          </p>
        </div>
        <button
          onClick={onRestoreAll}
          disabled={restoringAll}
          className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 transition-colors hover:border-[#c9384a]/45 hover:bg-[#c9384a]/12 disabled:opacity-50 cursor-pointer"
        >
          <RotateCcw className={`h-3.5 w-3.5 ${restoringAll ? "animate-spin" : ""}`} />
          <span>{restoringAll ? "Restaurando..." : "Restaurar Padrões"}</span>
        </button>
      </div>

      {/* Banner de recomendação */}
      <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#e5a93c]/25 bg-[#e5a93c]/8 px-4 py-3 text-xs text-amber-100">
        <div className="flex items-center gap-2.5">
          <ShieldPlus className="h-4 w-4 shrink-0 text-[#e5a93c]" />
          <span>
            Recomendado antes de aplicar várias mudanças: crie um <strong>Ponto de Restauração</strong> do Windows.
          </span>
        </div>
        <button
          onClick={onQuickRestorePoint}
          disabled={creatingRestorePoint}
          className="rounded-lg bg-[#e5a93c]/20 px-3 py-1 text-[11px] font-semibold text-[#f7d288] transition-colors hover:bg-[#e5a93c]/30 disabled:opacity-50 cursor-pointer"
        >
          {creatingRestorePoint ? "Criando..." : "Criar ponto agora"}
        </button>
      </div>

      {!isAdmin && tweaks.some((t) => t.requires_admin) && (
        <div className="flex flex-wrap items-center justify-between gap-2 rounded-xl border border-[#c9384a]/35 bg-[#c9384a]/10 px-4 py-2.5 text-xs text-rose-100">
          <div className="flex items-center gap-2">
            <ShieldAlert className="h-4 w-4 shrink-0 text-[#f06e7e]" />
            <span>
              Ajustes marcados com <strong>Requer Admin</strong> (como HAGS) alteram configurações{" "}
              <span
                className="underline decoration-dotted underline-offset-2"
                title="Chave técnica: HKEY_LOCAL_MACHINE (afeta todos os usuários do Windows)"
              >
                para todos os usuários
              </span>
              .
            </span>
          </div>
          <button
            onClick={onRelaunchAdmin}
            className="text-[11px] font-semibold text-rose-100 hover:underline cursor-pointer"
          >
            Reiniciar como Admin
          </button>
        </div>
      )}

      {/* Seções de ajustes */}
      <div className="space-y-4">
        {grouped.map(([category, list]) => (
          <section key={category} className="space-y-2.5">
            <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              {category}
            </h2>
            <div className="space-y-2">
              {list.map((item) => {
                const locked = item.requires_admin && !isAdmin;
                return (
                  <div
                    key={item.id}
                    className={`sett-panel sett-panel-hover flex items-center justify-between gap-4 rounded-xl px-4 py-3.5 ${
                      locked ? "opacity-75" : ""
                    }`}
                  >
                    <div className="min-w-0 flex-1">
                      <div className="flex flex-wrap items-center gap-2">
                        <span className="text-sm font-semibold text-zinc-100">
                          {item.title}
                        </span>
                        <span
                          className={`rounded-full border px-2 py-0.5 text-[10px] font-medium ${
                            item.optimized
                              ? "border-[#e5a93c]/35 bg-[#e5a93c]/15 text-[#f7d288]"
                              : "border-white/10 bg-white/[0.04] text-zinc-400"
                          }`}
                        >
                          {item.optimized ? "Otimizado" : "Padrão"}
                        </span>
                        {item.requires_admin && (
                          <span className="rounded-full border border-[#c9384a]/40 bg-[#c9384a]/15 px-2 py-0.5 text-[10px] font-medium text-rose-200">
                            Requer Admin
                          </span>
                        )}
                        {item.requires_reboot && (
                          <span className="rounded-full border border-amber-500/35 bg-amber-500/12 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                            Reiniciar PC
                          </span>
                        )}
                      </div>
                      <p className="mt-0.5 text-xs text-zinc-400">{item.description}</p>
                    </div>
                    <ToggleSwitch
                      checked={item.optimized}
                      disabled={locked || busyId === item.id || restoringAll}
                      label={`Alternar ${item.title}`}
                      onChange={(next) => onToggleTweak(item, next)}
                    />
                  </div>
                );
              })}
            </div>
          </section>
        ))}
      </div>

      {/* Plano de energia inteligente */}
      <section className="space-y-2.5 pt-1">
        <div className="flex items-center justify-between px-1">
          <div className="flex items-center gap-2">
            <Zap className="h-4 w-4 text-[#e5a93c]" />
            <h2 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
              Plano de Energia Inteligente
            </h2>
          </div>
          <div className="inline-flex items-center gap-1.5 text-[11px] text-zinc-400">
            {isLaptop ? (
              <>
                <Laptop className="h-3.5 w-3.5 text-[#e5a93c]" />
                <span>Recomendação para Notebook: Equilibrado</span>
              </>
            ) : (
              <>
                <Monitor className="h-3.5 w-3.5 text-[#e66878]" />
                <span>Recomendação para PC de Mesa: Alto Desempenho</span>
              </>
            )}
          </div>
        </div>

        {isLaptop && powerPlans.some((p) => p.active && p.is_high_performance) && (
          <div className="flex items-center gap-2 rounded-xl border border-[#c9384a]/35 bg-[#c9384a]/12 px-4 py-2.5 text-xs text-rose-100">
            <AlertTriangle className="h-4 w-4 shrink-0 text-[#f06e7e]" />
            <span>
              Atenção: seu notebook está em <strong>Alto Desempenho</strong>. Isso pode reduzir a duração da bateria e aumentar a temperatura fora da tomada.
            </span>
          </div>
        )}

        <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3">
          {powerPlans.map((plan) => {
            const recommended = isLaptop
              ? !plan.is_high_performance && !plan.is_power_saver
              : plan.is_high_performance;
            return (
              <button
                key={plan.guid}
                onClick={() => onSelectPowerPlan(plan.guid)}
                disabled={plan.active || busyId === plan.guid}
                className={`sett-panel flex flex-col items-start gap-1.5 rounded-xl p-4 text-left transition-all cursor-pointer disabled:cursor-default ${
                  plan.active
                    ? "border-[#e5a93c]/55 bg-[#e5a93c]/12"
                    : "hover:border-[#e5a93c]/35 hover:bg-white/[0.06]"
                }`}
              >
                <div className="flex w-full items-center justify-between gap-2">
                  <span className="text-sm font-semibold text-zinc-100 truncate">
                    {plan.name}
                  </span>
                  {plan.active && (
                    <CheckCircle2 className="h-4 w-4 shrink-0 text-[#e5a93c]" />
                  )}
                </div>
                <div className="flex flex-wrap items-center gap-1.5">
                  {plan.active && (
                    <span className="rounded-full border border-[#e5a93c]/35 bg-[#e5a93c]/15 px-2 py-0.5 text-[10px] font-medium text-[#f7d288]">
                      Ativo agora
                    </span>
                  )}
                  {recommended && (
                    <span className="rounded-full border border-emerald-500/30 bg-emerald-500/12 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
                      Recomendado
                    </span>
                  )}
                  {isLaptop && plan.is_high_performance && (
                    <span className="rounded-full border border-[#c9384a]/35 bg-[#c9384a]/15 px-2 py-0.5 text-[10px] font-medium text-rose-200">
                      Mais consumo
                    </span>
                  )}
                </div>
                <span className="mt-1 font-mono text-[10px] text-zinc-500 truncate w-full">
                  {plan.guid}
                </span>
              </button>
            );
          })}
        </div>
      </section>
    </div>
  );
}
