import { getCurrentWindow } from "@tauri-apps/api/window";
import {
  Minus,
  Square,
  X,
  ShieldCheck,
  ShieldAlert,
  Search,
  HelpCircle,
} from "lucide-react";
import settupIcon from "../assets/settup-icon.png";

interface TitlebarProps {
  isAdmin: boolean;
  onRelaunchAdmin: () => void;
  onOpenCommandPalette: () => void;
  onOpenOnboarding: () => void;
}

export function Titlebar({
  isAdmin,
  onRelaunchAdmin,
  onOpenCommandPalette,
  onOpenOnboarding,
}: TitlebarProps) {
  const handleMinimize = () => {
    void getCurrentWindow().minimize();
  };

  const handleMaximize = () => {
    void getCurrentWindow().toggleMaximize();
  };

  const handleClose = () => {
    void getCurrentWindow().close();
  };

  return (
    <header
      data-tauri-drag-region
      className="flex h-11 shrink-0 items-center justify-between border-b border-white/[0.08] bg-black/28 px-3.5 backdrop-blur-md"
    >
      {/* Marca SettUp com ícone oficial */}
      <div data-tauri-drag-region className="flex items-center gap-2.5 group">
        <div
          data-tauri-drag-region
          className="flex h-6 w-6 items-center justify-center overflow-hidden rounded-md border border-[#e5a93c]/40 shadow-[0_0_10px_rgba(229,169,60,0.18)] transition-shadow duration-200 group-hover:shadow-[0_0_14px_rgba(229,169,60,0.4)]"
        >
          <img
            src={settupIcon}
            alt="SettUp"
            data-tauri-drag-region
            className="h-full w-full object-cover"
          />
        </div>
        <div data-tauri-drag-region className="flex items-center gap-2">
          <span
            data-tauri-drag-region
            className="text-sm font-semibold tracking-wide text-zinc-100"
          >
            Sett<span className="text-[#e5a93c]">Up</span>
          </span>
          <span className="rounded-full border border-emerald-500/25 bg-emerald-500/10 px-2 py-0.5 text-[10px] font-medium text-emerald-300">
            Modo Seguro
          </span>
        </div>
      </div>

      {/* Status Admin + Busca Rápida + Ajuda + Controles da janela */}
      <div className="flex items-center gap-2">
        <button
          type="button"
          onClick={onOpenCommandPalette}
          className="sett-btn hidden sm:inline-flex items-center gap-2 rounded-full border border-white/10 bg-white/[0.04] px-2.5 py-1 text-[11px] text-zinc-300 hover:border-[#e5a93c]/40 hover:text-white cursor-pointer"
          aria-label="Abrir busca rápida (Ctrl+K)"
          title="Buscar páginas, ajustes e ações (Ctrl+K)"
        >
          <Search className="h-3 w-3 text-[#e5a93c]" />
          <span>Buscar</span>
          <kbd className="rounded bg-white/10 px-1 py-0.2 font-mono text-[9px] text-zinc-400">
            Ctrl+K
          </kbd>
        </button>

        <button
          type="button"
          onClick={onOpenOnboarding}
          className="sett-btn flex h-7 w-7 items-center justify-center rounded-full border border-white/10 bg-white/[0.04] text-zinc-300 hover:border-[#e5a93c]/40 hover:text-[#f7d288] cursor-pointer"
          aria-label="Abrir guia rápido de ajuda"
          title="Guia rápido do SettUp"
        >
          <HelpCircle className="h-3.5 w-3.5" />
        </button>

        {isAdmin ? (
          <div className="flex items-center gap-1.5 rounded-full border border-[#e5a93c]/35 bg-[#e5a93c]/14 px-2.5 py-1 text-[11px] font-medium text-[#f2c66d] shadow-[0_0_10px_rgba(229,169,60,0.15)]">
            <ShieldCheck className="h-3.5 w-3.5" />
            <span>Administrador</span>
          </div>
        ) : (
          <button
            onClick={onRelaunchAdmin}
            className="sett-btn flex items-center gap-1.5 rounded-full border border-[#c9384a]/40 bg-[#c9384a]/15 px-2.5 py-1 text-[11px] font-medium text-rose-200 hover:bg-[#c9384a]/28 cursor-pointer"
            title="Reiniciar com privilégios de Administrador para liberar limpeza de sistema e Ponto de Restauração"
          >
            <ShieldAlert className="h-3.5 w-3.5 text-[#f06e7e]" />
            <span>Reiniciar como Admin</span>
          </button>
        )}

        <div className="ml-1 flex items-center gap-0.5">
          <button
            onClick={handleMinimize}
            className="sett-btn flex h-7 w-8 items-center justify-center rounded-md text-zinc-400 hover:bg-white/10 hover:text-zinc-100 cursor-pointer"
            aria-label="Minimizar"
          >
            <Minus className="h-3.5 w-3.5" />
          </button>
          <button
            onClick={handleMaximize}
            className="sett-btn flex h-7 w-8 items-center justify-center rounded-md text-zinc-400 hover:bg-white/10 hover:text-zinc-100 cursor-pointer"
            aria-label="Maximizar"
          >
            <Square className="h-3 w-3" />
          </button>
          <button
            onClick={handleClose}
            className="sett-btn flex h-7 w-8 items-center justify-center rounded-md text-zinc-400 hover:bg-[#c9384a] hover:text-white cursor-pointer"
            aria-label="Fechar"
          >
            <X className="h-3.5 w-3.5" />
          </button>
        </div>
      </div>
    </header>
  );
}
