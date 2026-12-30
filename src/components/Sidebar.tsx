import {
  LayoutDashboard,
  Sparkles,
  Rocket,
  SlidersHorizontal,
  ShieldCheck,
  Package,
  Activity,
  Timer,
  Palette,
  Image as ImageIcon,
  Laptop,
  Monitor,
  BatteryCharging,
  Battery,
} from "lucide-react";
import type { SystemOverview } from "../lib/tauri";

export type TabId =
  | "dashboard"
  | "cleaner"
  | "startup"
  | "tweaks"
  | "personalization"
  | "wallpaper"
  | "apps"
  | "health"
  | "automation"
  | "safety";

interface SidebarProps {
  activeTab: TabId;
  onSelect: (tab: TabId) => void;
  overview: SystemOverview | null;
  wingetUpdatesCount?: number | null;
  wallpaperActive?: boolean;
}

const OPTIMIZATION_ITEMS: { id: TabId; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "dashboard", label: "Visão Geral", icon: LayoutDashboard },
  { id: "cleaner", label: "Limpeza Segura", icon: Sparkles },
  { id: "startup", label: "Inicialização", icon: Rocket },
  { id: "tweaks", label: "Ajustes do Windows", icon: SlidersHorizontal },
  { id: "personalization", label: "Personalização", icon: Palette },
  { id: "wallpaper", label: "Papel de Parede", icon: ImageIcon },
];

const TOOL_ITEMS: { id: TabId; label: string; icon: typeof LayoutDashboard }[] = [
  { id: "apps", label: "Apps (WinGet)", icon: Package },
  { id: "health", label: "Saúde & Rede", icon: Activity },
  { id: "automation", label: "Automações", icon: Timer },
  { id: "safety", label: "Segurança & Histórico", icon: ShieldCheck },
];

export function Sidebar({
  activeTab,
  onSelect,
  overview,
  wingetUpdatesCount,
  wallpaperActive,
}: SidebarProps) {
  const renderNavItem = (item: {
    id: TabId;
    label: string;
    icon: typeof LayoutDashboard;
  }) => {
    const Icon = item.icon;
    const isActive = activeTab === item.id;
    const showWingetBadge =
      item.id === "apps" &&
      typeof wingetUpdatesCount === "number" &&
      wingetUpdatesCount > 0;
    return (
      <button
        key={item.id}
        onClick={() => onSelect(item.id)}
        className={`sett-btn group relative flex w-full items-center gap-2.5 rounded-lg px-3 py-2 text-left text-[13px] font-medium transition-all duration-150 cursor-pointer ${
          isActive
            ? "bg-gradient-to-r from-[#e5a93c]/20 via-[#e5a93c]/9 to-transparent text-[#f7d288] border border-[#e5a93c]/30 shadow-[inset_0_1px_0_rgba(247,210,136,0.12)]"
            : "text-zinc-300 border border-transparent hover:bg-white/[0.06] hover:text-white"
        }`}
      >
        {isActive && (
          <span className="absolute left-0 top-2 bottom-2 w-0.5 rounded-full bg-gradient-to-b from-[#f7d288] via-[#e5a93c] to-[#c9384a] shadow-[0_0_8px_rgba(229,169,60,0.6)]" />
        )}
        <Icon
          className={`h-4 w-4 shrink-0 transition-colors ${
            isActive
              ? "text-[#e5a93c]"
              : "text-zinc-400 group-hover:text-zinc-200"
          }`}
        />
        <span className="flex-1 truncate">{item.label}</span>
        {showWingetBadge && (
          <span className="rounded-full border border-[#e5a93c]/40 bg-[#e5a93c]/18 px-1.5 py-0.5 text-[10px] font-semibold leading-none text-[#f7d288]">
            {wingetUpdatesCount}
          </span>
        )}
        {item.id === "wallpaper" && wallpaperActive && (
          <span
            title="Papel de parede animado ativo"
            className="h-2 w-2 rounded-full bg-emerald-400 shadow-[0_0_8px_rgba(52,211,153,0.75)]"
          />
        )}
      </button>
    );
  };

  return (
    <aside className="flex w-60 shrink-0 flex-col justify-between border-r border-white/[0.08] bg-black/20 p-3 backdrop-blur-md">
      <div className="space-y-4">
        <div className="space-y-1">
          <div className="px-2.5 pb-1 pt-1 text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
            Otimização
          </div>
          {OPTIMIZATION_ITEMS.map(renderNavItem)}
        </div>

        <div className="space-y-1">
          <div className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-widest text-zinc-500">
            Ferramentas
          </div>
          {TOOL_ITEMS.map(renderNavItem)}
        </div>
      </div>

      {/* Rodapé com tipo de dispositivo */}
      <div className="space-y-2">
        <div className="rounded-xl border border-white/[0.07] bg-white/[0.03] p-3">
          {overview ? (
            <div className="flex items-center gap-2.5">
              <div
                className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                  overview.is_laptop
                    ? "border-[#e5a93c]/30 bg-[#e5a93c]/12 text-[#e5a93c]"
                    : "border-[#c9384a]/30 bg-[#c9384a]/12 text-[#e66878]"
                }`}
              >
                {overview.is_laptop ? (
                  <Laptop className="h-4 w-4" />
                ) : (
                  <Monitor className="h-4 w-4" />
                )}
              </div>
              <div className="min-w-0 flex-1">
                <div className="truncate text-xs font-semibold text-zinc-100">
                  {overview.is_laptop ? "Notebook" : "PC de Mesa"}
                </div>
                {overview.is_laptop && overview.battery_percent !== null ? (
                  <div className="flex items-center gap-1 text-[11px] text-zinc-400">
                    {overview.on_ac_power ? (
                      <BatteryCharging className="h-3 w-3 text-emerald-400" />
                    ) : (
                      <Battery className="h-3 w-3 text-[#e5a93c]" />
                    )}
                    <span>
                      {overview.battery_percent}%{" "}
                      {overview.on_ac_power ? "• Carregando" : "• Na bateria"}
                    </span>
                  </div>
                ) : (
                  <div className="truncate text-[11px] text-zinc-400">
                    {overview.hostname}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="text-[11px] text-zinc-500">Detectando hardware...</div>
          )}
        </div>
        <div className="flex items-center justify-between px-1 text-[10px] text-zinc-500">
          <span>SettUp</span>
          <span className="font-mono text-zinc-400">v2.3.0</span>
        </div>
      </div>
    </aside>
  );
}
