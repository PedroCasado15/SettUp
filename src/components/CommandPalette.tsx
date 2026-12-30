import { useEffect, useMemo, useRef, useState } from "react";
import {
  Search,
  LayoutDashboard,
  Sparkles,
  Rocket,
  SlidersHorizontal,
  Palette,
  Package,
  Activity,
  Timer,
  ShieldCheck,
  ArrowRight,
  RefreshCw,
  HelpCircle,
} from "lucide-react";
import type { TabId } from "./Sidebar";
import type { PersonalizationItem, TweakItem } from "../lib/tauri";

export interface CommandEntry {
  id: string;
  group: string;
  title: string;
  subtitle: string;
  keywords?: string;
  icon: typeof Search;
  action: () => void;
}

interface CommandPaletteProps {
  open: boolean;
  onClose: () => void;
  onNavigate: (tab: TabId) => void;
  onOpenPersonalizationSubTab: (
    sub: "windows" | "hub" | "rainmeter" | "windhawk" | "theme",
  ) => void;
  onRestartExplorer: () => void;
  onCreateRestorePoint: () => void;
  onScanCleanup: () => void;
  onOpenOnboarding: () => void;
  onToggleWallpaperPause: () => void;
  onOpenWallpaperSubTab: (sub: "engine" | "gallery") => void;
  tweaks: TweakItem[];
  personalizationItems: PersonalizationItem[];
}

export function CommandPalette({
  open,
  onClose,
  onNavigate,
  onOpenPersonalizationSubTab,
  onRestartExplorer,
  onCreateRestorePoint,
  onScanCleanup,
  onOpenOnboarding,
  onToggleWallpaperPause,
  onOpenWallpaperSubTab,
  tweaks,
  personalizationItems,
}: CommandPaletteProps) {
  const [query, setQuery] = useState("");
  const [selectedIndex, setSelectedIndex] = useState(0);
  const inputRef = useRef<HTMLInputElement>(null);

  const entries = useMemo<CommandEntry[]>(() => {
    const navItems: CommandEntry[] = [
      {
        id: "nav-dashboard",
        group: "Páginas",
        title: "Visão Geral",
        subtitle: "Resumo do hardware, CPU, RAM e bateria",
        icon: LayoutDashboard,
        action: () => onNavigate("dashboard"),
      },
      {
        id: "nav-cleaner",
        group: "Páginas",
        title: "Limpeza Segura",
        subtitle: "Temporários, arquivos antigos e Raio-X de disco",
        icon: Sparkles,
        action: () => onNavigate("cleaner"),
      },
      {
        id: "nav-startup",
        group: "Páginas",
        title: "Inicialização",
        subtitle: "Gerenciar programas e entradas órfãs",
        icon: Rocket,
        action: () => onNavigate("startup"),
      },
      {
        id: "nav-tweaks",
        group: "Páginas",
        title: "Ajustes do Windows",
        subtitle: "Privacidade, desempenho e planos de energia",
        icon: SlidersHorizontal,
        action: () => onNavigate("tweaks"),
      },
      {
        id: "nav-pers",
        group: "Páginas",
        title: "Personalização",
        subtitle: "Windows 11, Hub de Apps, Rainmeter, Windhawk e temas",
        icon: Palette,
        action: () => {
          onNavigate("personalization");
          onOpenPersonalizationSubTab("windows");
        },
      },
      {
        id: "nav-apps",
        group: "Páginas",
        title: "Apps (WinGet)",
        subtitle: "Verificar e atualizar programas instalados",
        icon: Package,
        action: () => onNavigate("apps"),
      },
      {
        id: "nav-health",
        group: "Páginas",
        title: "Saúde & Rede",
        subtitle: "Bateria, DNS, DISM e SFC",
        icon: Activity,
        action: () => onNavigate("health"),
      },
      {
        id: "nav-automation",
        group: "Páginas",
        title: "Automações",
        subtitle: "Rotina automática ao iniciar o SettUp ou Windows",
        icon: Timer,
        action: () => onNavigate("automation"),
      },
      {
        id: "nav-safety",
        group: "Páginas",
        title: "Segurança & Histórico",
        subtitle: "Pontos de restauração e reverter mudanças",
        icon: ShieldCheck,
        action: () => onNavigate("safety"),
      },
    ];

    const quickActions: CommandEntry[] = [
      {
        id: "nav-wallpaper",
        group: "Páginas",
        title: "Papel de Parede Animado",
        subtitle: "5 presets animados GPU e vídeos/imagens locais",
        keywords: "wallpaper engine fundo mp4 webm gif aurora arena sett",
        icon: Palette,
        action: () => {
          onNavigate("wallpaper");
          onOpenWallpaperSubTab("engine");
        },
      },
      {
        id: "act-wallpaper-gallery",
        group: "Ações rápidas",
        title: "Galeria & Repositórios de Wallpapers (Anime, 4K, GitHub)",
        subtitle: "Wallhaven SFW + 6 coleções open-source em várias resoluções",
        keywords: "baixar wallpaper anime 4k 2k full hd wallhaven github dharmx catppuccin",
        icon: Palette,
        action: () => {
          onNavigate("wallpaper");
          onOpenWallpaperSubTab("gallery");
        },
      },
      {
        id: "act-wallpaper-pause",
        group: "Ações rápidas",
        title: "Pausar / Retomar Papel de Parede",
        subtitle: "Alterna reprodução do fundo animado agora",
        keywords: "pausar continuar wallpaper engine",
        icon: RefreshCw,
        action: onToggleWallpaperPause,
      },
      {
        id: "act-rainmeter",
        group: "Ações rápidas",
        title: "Skins Rainmeter (Mond, JaxCore, Droptop)",
        subtitle: "Personalização → Skins Rainmeter",
        keywords: "rainmeter mond skin rmskin traducao ptbr visualizador musica cleartext polybar",
        icon: Palette,
        action: () => {
          onNavigate("personalization");
          onOpenPersonalizationSubTab("rainmeter");
        },
      },
      {
        id: "act-windhawk",
        group: "Ações rápidas",
        title: "Mods Windhawk (Barra de Tarefas & Menu Iniciar)",
        subtitle: "Personalização → Mods Windhawk",
        keywords: "windhawk taskbar styler start menu relogio notificacao icon size",
        icon: SlidersHorizontal,
        action: () => {
          onNavigate("personalization");
          onOpenPersonalizationSubTab("windhawk");
        },
      },
      {
        id: "act-hub",
        group: "Ações rápidas",
        title: "Abrir Hub de Apps (Rainmeter, Windhawk, TranslucentTB)",
        subtitle: "Personalização → Hub de Apps",
        keywords: "winget github nilesoft seelen yasb mods open source",
        icon: Package,
        action: () => {
          onNavigate("personalization");
          onOpenPersonalizationSubTab("hub");
        },
      },
      {
        id: "act-theme",
        group: "Ações rápidas",
        title: "Trocar Tema do SettUp",
        subtitle: "Personalização → Tema do SettUp",
        keywords: "cor paleta sett carmesim esmeralda obsidiana",
        icon: Palette,
        action: () => {
          onNavigate("personalization");
          onOpenPersonalizationSubTab("theme");
        },
      },
      {
        id: "act-explorer",
        group: "Ações rápidas",
        title: "Reiniciar Explorer do Windows",
        subtitle: "Aplica alterações da Barra de Tarefas e Menu de Contexto",
        keywords: "barra menu icones aplicar",
        icon: RefreshCw,
        action: onRestartExplorer,
      },
      {
        id: "act-scan-clean",
        group: "Ações rápidas",
        title: "Analisar arquivos temporários agora",
        subtitle: "Limpeza Segura",
        keywords: "temp cache lixeira espaco",
        icon: Sparkles,
        action: () => {
          onNavigate("cleaner");
          onScanCleanup();
        },
      },
      {
        id: "act-restore-point",
        group: "Ações rápidas",
        title: "Criar Ponto de Restauração",
        subtitle: "Segurança do Windows (requer Admin)",
        keywords: "backup seguranca restaurar",
        icon: ShieldCheck,
        action: onCreateRestorePoint,
      },
      {
        id: "act-help",
        group: "Ações rápidas",
        title: "Ver guia rápido de boas-vindas",
        subtitle: "Resumo do Modo Seguro e atalhos",
        keywords: "ajuda onboarding tutorial",
        icon: HelpCircle,
        action: onOpenOnboarding,
      },
    ];

    const tweakEntries: CommandEntry[] = tweaks.map((t) => ({
      id: `tw-${t.id}`,
      group: "Ajustes do Windows",
      title: t.title,
      subtitle: `${t.category} • ${t.optimized ? "Otimizado" : "Padrão"}`,
      keywords: t.description,
      icon: SlidersHorizontal,
      action: () => onNavigate("tweaks"),
    }));

    const persEntries: CommandEntry[] = personalizationItems.map((p) => ({
      id: `pers-${p.id}`,
      group: "Personalização Windows 11",
      title: p.title,
      subtitle: `${p.category} • ${p.enabled ? "Ativado" : "Padrão"}`,
      keywords: p.description,
      icon: Palette,
      action: () => {
        onNavigate("personalization");
        onOpenPersonalizationSubTab("windows");
      },
    }));

    return [...quickActions, ...navItems, ...persEntries, ...tweakEntries];
  }, [
    onNavigate,
    onOpenPersonalizationSubTab,
    onRestartExplorer,
    onCreateRestorePoint,
    onScanCleanup,
    onOpenOnboarding,
    tweaks,
    personalizationItems,
  ]);

  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    if (!q) return entries.slice(0, 14);
    return entries
      .filter((e) => {
        const hay = `${e.title} ${e.subtitle} ${e.group} ${e.keywords ?? ""}`.toLowerCase();
        return hay.includes(q);
      })
      .slice(0, 18);
  }, [entries, query]);

  useEffect(() => {
    if (open) {
      setQuery("");
      setSelectedIndex(0);
      window.setTimeout(() => inputRef.current?.focus(), 20);
    }
  }, [open]);

  useEffect(() => {
    setSelectedIndex(0);
  }, [query]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === "Escape") {
        e.preventDefault();
        onClose();
      } else if (e.key === "ArrowDown") {
        e.preventDefault();
        setSelectedIndex((prev) =>
          filtered.length > 0 ? (prev + 1) % filtered.length : 0,
        );
      } else if (e.key === "ArrowUp") {
        e.preventDefault();
        setSelectedIndex((prev) =>
          filtered.length > 0 ? (prev - 1 + filtered.length) % filtered.length : 0,
        );
      } else if (e.key === "Enter" && filtered[selectedIndex]) {
        e.preventDefault();
        const item = filtered[selectedIndex];
        onClose();
        item.action();
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [open, filtered, selectedIndex, onClose]);

  if (!open) return null;

  return (
    <div
      className="animate-modal-backdrop fixed inset-0 z-50 flex items-start justify-center bg-black/65 pt-[12vh] p-4 backdrop-blur-sm"
      onClick={onClose}
    >
      <div
        role="dialog"
        aria-modal="true"
        aria-label="Busca rápida"
        className="animate-modal-pop w-full max-w-xl overflow-hidden rounded-2xl border border-white/15 bg-[#12121a]/95 shadow-2xl"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center gap-3 border-b border-white/[0.08] px-4 py-3.5">
          <Search className="h-4 w-4 text-[#e5a93c] shrink-0" />
          <input
            ref={inputRef}
            type="text"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder="Buscar página, ajuste, widget ou ação..."
            aria-label="Buscar no SettUp"
            className="flex-1 bg-transparent text-sm text-zinc-100 placeholder:text-zinc-500 focus:outline-none"
          />
          <kbd className="rounded border border-white/12 bg-white/[0.05] px-1.5 py-0.5 font-mono text-[10px] text-zinc-400">
            Esc
          </kbd>
        </div>

        <div className="sett-scroll max-h-[52vh] overflow-y-auto p-2">
          {filtered.length === 0 ? (
            <div className="py-10 text-center text-xs text-zinc-400">
              Nenhum resultado para <strong className="text-zinc-200">"{query}"</strong>.
            </div>
          ) : (
            <div className="space-y-1">
              {filtered.map((item, idx) => {
                const Icon = item.icon;
                const active = idx === selectedIndex;
                return (
                  <button
                    key={item.id}
                    type="button"
                    onMouseEnter={() => setSelectedIndex(idx)}
                    onClick={() => {
                      onClose();
                      item.action();
                    }}
                    className={`flex w-full items-center gap-3 rounded-xl px-3 py-2.5 text-left transition-colors cursor-pointer ${
                      active
                        ? "bg-[#e5a93c]/16 text-white border border-[#e5a93c]/35"
                        : "text-zinc-300 border border-transparent hover:bg-white/[0.05]"
                    }`}
                  >
                    <div
                      className={`flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border ${
                        active
                          ? "border-[#e5a93c]/40 bg-[#e5a93c]/20 text-[#f7d288]"
                          : "border-white/10 bg-white/[0.04] text-zinc-400"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                    </div>
                    <div className="min-w-0 flex-1">
                      <div className="truncate text-xs font-semibold">
                        {item.title}
                      </div>
                      <div className="truncate text-[11px] text-zinc-400">
                        {item.subtitle}
                      </div>
                    </div>
                    <span className="hidden sm:inline text-[10px] text-zinc-500">
                      {item.group}
                    </span>
                    <ArrowRight
                      className={`h-3.5 w-3.5 shrink-0 ${
                        active ? "text-[#e5a93c]" : "text-zinc-600"
                      }`}
                    />
                  </button>
                );
              })}
            </div>
          )}
        </div>

        <div className="flex items-center justify-between border-t border-white/[0.08] bg-black/25 px-4 py-2 text-[10px] text-zinc-500">
          <span>Use ↑ ↓ para navegar e Enter para abrir</span>
          <span>Ctrl+K em qualquer tela</span>
        </div>
      </div>
    </div>
  );
}
