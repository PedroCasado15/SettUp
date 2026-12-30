import {
  Battery,
  BatteryCharging,
  FileText,
  Wifi,
  Gauge,
  ShieldAlert,
  ShieldCheck,
  RefreshCw,
  Wrench,
  CheckCircle2,
  AlertTriangle,
  Monitor,
} from "lucide-react";
import type {
  BatteryHealthInfo,
  CommandOutputResult,
  DnsLatencyResult,
  SystemOverview,
} from "../lib/tauri";
import { RadialGauge } from "../components/RadialGauge";

interface HealthPageProps {
  overview: SystemOverview | null;
  battery: BatteryHealthInfo | null;
  loadingBattery: boolean;
  dnsResults: DnsLatencyResult[] | null;
  testingDns: boolean;
  flushingDns: boolean;
  runningCheck: string | null;
  commandOutput: CommandOutputResult | null;
  onRefreshBattery: () => void;
  onOpenBatteryReport: () => void;
  onFlushDns: () => void;
  onTestDns: () => void;
  onRunIntegrity: (mode: "dism_check" | "sfc_verify" | "sfc_scan") => void;
  onRelaunchAdmin: () => void;
}

export function HealthPage({
  overview,
  battery,
  loadingBattery,
  dnsResults,
  testingDns,
  flushingDns,
  runningCheck,
  commandOutput,
  onRefreshBattery,
  onOpenBatteryReport,
  onFlushDns,
  onTestDns,
  onRunIntegrity,
  onRelaunchAdmin,
}: HealthPageProps) {
  const isAdmin = overview?.is_admin ?? false;
  const isLaptop = overview?.is_laptop ?? false;
  const healthPct = battery?.health_percent ?? null;

  const healthGaugeColor: "emerald" | "gold" | "crimson" =
    healthPct === null
      ? "gold"
      : healthPct >= 80
        ? "emerald"
        : healthPct >= 60
          ? "gold"
          : "crimson";

  const healthLabel =
    healthPct === null
      ? "Sem leitura"
      : healthPct >= 80
        ? "Saudável"
        : healthPct >= 60
          ? "Desgaste moderado"
          : "Desgaste alto";

  const maxDnsLatency = dnsResults
    ? Math.max(...dnsResults.map((d) => d.latency_ms ?? 0), 100)
    : 100;

  return (
    <div className="space-y-5">
      <div>
        <h1 className="text-xl font-semibold tracking-tight text-zinc-50">
          Saúde, Bateria &amp; Rede
        </h1>
        <p className="mt-0.5 text-xs text-zinc-400">
          Acompanhe o desgaste real da bateria, otimize o cache DNS e rode diagnósticos oficiais do Windows.
        </p>
      </div>

      {/* Seção: Saúde da Bateria */}
      <section className="sett-panel rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#e5a93c]/30 bg-[#e5a93c]/12 text-[#e5a93c]">
              {isLaptop ? (
                battery?.on_ac_power ? (
                  <BatteryCharging className="h-5 w-5" />
                ) : (
                  <Battery className="h-5 w-5" />
                )
              ) : (
                <Monitor className="h-5 w-5" />
              )}
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Saúde da Bateria
              </h2>
              <p className="text-[11px] text-zinc-400">
                {isLaptop
                  ? "Leitura oficial via powercfg /batteryreport (não exige Administrador)"
                  : "Computador de mesa detectado (sem bateria instalada)"}
              </p>
            </div>
          </div>

          {isLaptop && (
            <div className="flex items-center gap-2">
              <button
                onClick={onRefreshBattery}
                disabled={loadingBattery}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/10 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#e5a93c]/40 disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw className={`h-3.5 w-3.5 ${loadingBattery ? "animate-spin" : ""}`} />
                <span>Atualizar</span>
              </button>
              <button
                onClick={onOpenBatteryReport}
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#e5a93c] px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-[#f2bd57] cursor-pointer"
              >
                <FileText className="h-3.5 w-3.5" />
                <span>Relatório Completo (HTML)</span>
              </button>
            </div>
          )}
        </div>

        {isLaptop && battery?.has_battery ? (
          <div className="flex flex-wrap items-center gap-5">
            <RadialGauge
              value={healthPct ?? 0}
              size={84}
              strokeWidth={7}
              color={healthGaugeColor}
              label={healthPct !== null ? `${Math.round(healthPct)}%` : "—"}
            />
            <div className="min-w-0 flex-1 space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
                <span className="text-zinc-300 font-medium">
                  Capacidade real vs. original de fábrica
                </span>
                <span className="font-semibold text-zinc-100">
                  {healthPct !== null ? `${healthPct.toFixed(1)}% • ${healthLabel}` : "Calculando..."}
                </span>
              </div>

              <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-4">
                <div className="rounded-lg border border-white/[0.07] bg-black/25 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                    Original (Projeto)
                  </div>
                  <div className="mt-1 text-sm font-semibold text-zinc-100">
                    {battery.design_capacity_mwh
                      ? `${battery.design_capacity_mwh.toLocaleString("pt-BR")} mWh`
                      : "—"}
                  </div>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-black/25 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                    Carga Máxima Atual
                  </div>
                  <div className="mt-1 text-sm font-semibold text-zinc-100">
                    {battery.full_charge_capacity_mwh
                      ? `${battery.full_charge_capacity_mwh.toLocaleString("pt-BR")} mWh`
                      : "—"}
                  </div>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-black/25 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                    Desgaste
                  </div>
                  <div className="mt-1 text-sm font-semibold text-[#f2c66d]">
                    {battery.wear_percent !== null ? `${battery.wear_percent.toFixed(1)}%` : "—"}
                  </div>
                </div>
                <div className="rounded-lg border border-white/[0.07] bg-black/25 p-3">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                    Ciclos de Carga
                  </div>
                  <div className="mt-1 text-sm font-semibold text-zinc-100">
                    {battery.cycle_count !== null ? battery.cycle_count : "Não reportado"}
                  </div>
                </div>
              </div>

              {(battery.device_name || battery.manufacturer || battery.chemistry) && (
                <div className="text-[11px] text-zinc-500">
                  {[battery.device_name, battery.manufacturer, battery.chemistry]
                    .filter(Boolean)
                    .join(" • ")}
                </div>
              )}
            </div>
          </div>
        ) : (
          <div className="rounded-lg border border-white/[0.06] bg-black/20 p-3 text-xs text-zinc-400">
            {isLaptop
              ? loadingBattery
                ? "Lendo dados da bateria..."
                : "Clique em Atualizar para consultar o relatório de bateria do Windows."
              : "Este módulo é exclusivo para notebooks. Use as ferramentas de Rede & DNS e Integridade do Windows logo abaixo."}
          </div>
        )}
      </section>

      {/* Seção: Rede & DNS */}
      <section className="sett-panel rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-emerald-500/30 bg-emerald-500/12 text-emerald-400">
              <Wifi className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Rede &amp; DNS
              </h2>
              <p className="text-[11px] text-zinc-400">
                Limpe rotas antigas em cache e compare a latência dos principais servidores DNS.
              </p>
            </div>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <button
              onClick={onFlushDns}
              disabled={flushingDns || !isAdmin}
              title={
                !isAdmin
                  ? "No Windows 11, limpar o cache DNS exige privilégios de Administrador."
                  : "Executa ipconfig /flushdns"
              }
              className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-zinc-100 hover:border-[#e5a93c]/40 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
            >
              <RefreshCw className={`h-3.5 w-3.5 text-[#e5a93c] ${flushingDns ? "animate-spin" : ""}`} />
              <span>
                {flushingDns
                  ? "Limpando..."
                  : !isAdmin
                    ? "Limpar Cache DNS (Admin)"
                    : "Limpar Cache DNS"}
              </span>
            </button>
            <button
              onClick={onTestDns}
              disabled={testingDns}
              className="inline-flex items-center gap-1.5 rounded-lg bg-[#e5a93c] px-3 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-[#f2bd57] disabled:opacity-50 cursor-pointer"
            >
              <Gauge className="h-3.5 w-3.5" />
              <span>{testingDns ? "Testando..." : "Testar Latência DNS"}</span>
            </button>
          </div>
        </div>

        {dnsResults && (
          <div className="grid gap-2.5 sm:grid-cols-2">
            {dnsResults.map((dns) => {
              const barPct =
                dns.reachable && dns.latency_ms !== null
                  ? Math.max(8, Math.round((dns.latency_ms / maxDnsLatency) * 100))
                  : 0;
              return (
                <div
                  key={dns.ip}
                  className={`rounded-lg border p-3 ${
                    dns.fastest
                      ? "border-emerald-500/40 bg-emerald-500/8"
                      : "border-white/[0.07] bg-black/25"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2 text-xs">
                    <div className="flex items-center gap-2">
                      <span className="font-semibold text-zinc-100">{dns.name}</span>
                      <span className="font-mono text-[10px] text-zinc-500">{dns.ip}</span>
                    </div>
                    <div className="flex items-center gap-1.5">
                      {dns.fastest && (
                        <span className="rounded-full border border-emerald-500/35 bg-emerald-500/15 px-2 py-0.5 text-[10px] font-semibold text-emerald-300">
                          Mais rápido
                        </span>
                      )}
                      <span className="font-mono font-semibold text-zinc-100">
                        {dns.reachable && dns.latency_ms !== null
                          ? `${dns.latency_ms} ms`
                          : "Sem resposta"}
                      </span>
                    </div>
                  </div>
                  <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-white/10">
                    <div
                      className={`h-full rounded-full ${
                        dns.fastest ? "bg-emerald-400" : "bg-[#e5a93c]/75"
                      }`}
                      style={{ width: `${barPct}%` }}
                    />
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </section>

      {/* Seção: Integridade do Windows */}
      <section className="sett-panel rounded-xl p-5 space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-center gap-2.5">
            <div className="flex h-9 w-9 items-center justify-center rounded-xl border border-[#c9384a]/35 bg-[#c9384a]/15 text-[#f06e7e]">
              <Wrench className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-sm font-semibold text-zinc-100">
                Integridade do Windows (DISM &amp; SFC)
              </h2>
              <p className="text-[11px] text-zinc-400">
                Ferramentas oficiais da Microsoft para detectar e reparar arquivos corrompidos do sistema.
              </p>
            </div>
          </div>

          {!isAdmin && (
            <button
              onClick={onRelaunchAdmin}
              className="inline-flex items-center gap-1.5 rounded-lg border border-[#c9384a]/45 bg-[#c9384a]/20 px-3 py-1.5 text-[11px] font-semibold text-rose-100 hover:bg-[#c9384a]/35 cursor-pointer"
            >
              <ShieldAlert className="h-3.5 w-3.5 text-[#f06e7e]" />
              <span>Reiniciar como Admin</span>
            </button>
          )}
        </div>

        <div className="grid gap-2.5 sm:grid-cols-3">
          <button
            onClick={() => onRunIntegrity("dism_check")}
            disabled={!isAdmin || runningCheck !== null}
            className="rounded-xl border border-white/10 bg-black/25 p-3.5 text-left transition-colors hover:border-[#e5a93c]/40 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
              <ShieldCheck className="h-4 w-4 text-emerald-400" />
              <span>DISM CheckHealth</span>
            </div>
            <p className="mt-1 text-[11px] text-zinc-400">
              Checagem rápida (segundos) da saúde da imagem do Windows.
            </p>
          </button>

          <button
            onClick={() => onRunIntegrity("sfc_verify")}
            disabled={!isAdmin || runningCheck !== null}
            className="rounded-xl border border-white/10 bg-black/25 p-3.5 text-left transition-colors hover:border-[#e5a93c]/40 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
              <ShieldCheck className="h-4 w-4 text-[#e5a93c]" />
              <span>SFC Verificar</span>
            </div>
            <p className="mt-1 text-[11px] text-zinc-400">
              Verifica arquivos protegidos do Windows sem alterar nada (pode levar alguns minutos).
            </p>
          </button>

          <button
            onClick={() => onRunIntegrity("sfc_scan")}
            disabled={!isAdmin || runningCheck !== null}
            className="rounded-xl border border-white/10 bg-black/25 p-3.5 text-left transition-colors hover:border-[#c9384a]/45 disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
          >
            <div className="flex items-center gap-2 text-xs font-semibold text-zinc-100">
              <Wrench className="h-4 w-4 text-[#e66878]" />
              <span>SFC Reparar</span>
            </div>
            <p className="mt-1 text-[11px] text-zinc-400">
              Executa <code className="text-zinc-300">sfc /scannow</code> e repara automaticamente arquivos corrompidos.
            </p>
          </button>
        </div>

        {runningCheck && (
          <div className="flex items-center gap-2 rounded-lg border border-[#e5a93c]/30 bg-[#e5a93c]/10 px-3 py-2 text-xs text-amber-100">
            <RefreshCw className="h-3.5 w-3.5 animate-spin text-[#e5a93c]" />
            <span>Executando diagnóstico oficial do Windows... aguarde sem fechar o SettUp.</span>
          </div>
        )}

        {commandOutput && (
          <div className="rounded-xl border border-white/10 bg-black/45 p-3.5 space-y-2">
            <div className="flex items-center gap-2 text-xs font-semibold">
              {commandOutput.success ? (
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
              ) : (
                <AlertTriangle className="h-4 w-4 text-[#f06e7e]" />
              )}
              <span className={commandOutput.success ? "text-emerald-200" : "text-rose-200"}>
                {commandOutput.title}
              </span>
            </div>
            <pre className="sett-scroll max-h-56 overflow-auto whitespace-pre-wrap rounded-lg bg-black/40 p-2.5 font-mono text-[11px] text-zinc-300">
              {commandOutput.output}
            </pre>
          </div>
        )}
      </section>
    </div>
  );
}
