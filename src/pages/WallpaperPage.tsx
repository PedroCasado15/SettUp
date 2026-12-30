import { useCallback, useEffect, useState } from "react";
import { openUrl } from "@tauri-apps/plugin-opener";
import {
  Play,
  Pause,
  Square,
  Plus,
  Trash2,
  CheckCircle2,
  Volume2,
  VolumeX,
  Film,
  Image as ImageIcon,
  Monitor,
  BatteryCharging,
  AlertTriangle,
  Sparkles,
  Search,
  FolderOpen,
  Download,
  ExternalLink,
  ChevronLeft,
  ChevronRight,
  X,
  Globe,
  RefreshCw,
} from "lucide-react";
import {
  api,
  formatBytes,
  type CustomWallpaperItem,
  type GalleryDownloadRequest,
  type GallerySearchResult,
  type GalleryWallpaperItem,
  type WallpaperConfig,
  type WallpaperStatus,
} from "../lib/tauri";
import { ToggleSwitch } from "../components/ToggleSwitch";

export type WallpaperSubTab = "engine" | "gallery";

interface WallpaperPageProps {
  subTab: WallpaperSubTab;
  onChangeSubTab: (tab: WallpaperSubTab) => void;
  status: WallpaperStatus | null;
  saving: boolean;
  pickingFile: boolean;
  onSaveConfig: (cfg: WallpaperConfig) => void;
  onTogglePause: () => void;
  onStop: () => void;
  onPickFile: () => void;
  onDownloadGalleryItem: (req: GalleryDownloadRequest) => Promise<void>;
  onOpenWallpapersFolder: () => void;
}

const PRESETS: {
  id: WallpaperConfig["preset_id"];
  name: string;
  desc: string;
  preview: string;
}[] = [
  {
    id: "sett-arena",
    name: "Arena do Sett",
    desc: "Brasas douradas e carmesim flutuando sobre obsidiana.",
    preview:
      "radial-gradient(circle at 25% 88%, rgba(229,169,60,0.45), transparent 55%), radial-gradient(circle at 80% 18%, rgba(201,56,74,0.35), transparent 50%), linear-gradient(135deg, #120c14 0%, #09080c 100%)",
  },
  {
    id: "aurora-borealis",
    name: "Aurora Boreal",
    desc: "Ondas luminosas em esmeralda, ciano e violeta sob estrelas.",
    preview:
      "radial-gradient(ellipse at 50% 42%, rgba(16,185,129,0.42), transparent 58%), radial-gradient(ellipse at 72% 58%, rgba(56,189,248,0.28), transparent 55%), linear-gradient(180deg, #050914 0%, #071426 100%)",
  },
  {
    id: "cyber-waves",
    name: "Ondas Neon",
    desc: "Linhas fluídas em ciano, violeta e dourado com brilho suave.",
    preview:
      "radial-gradient(circle at 50% 50%, rgba(139,92,246,0.32), transparent 58%), radial-gradient(circle at 20% 70%, rgba(56,189,248,0.28), transparent 48%), linear-gradient(135deg, #080811 0%, #0e1022 100%)",
  },
  {
    id: "deep-starfield",
    name: "Espaço Profundo",
    desc: "Campo estelar em paralaxe 3D com nebulosa azul-violeta.",
    preview:
      "radial-gradient(circle at 30% 40%, rgba(59,130,246,0.32), transparent 55%), radial-gradient(circle at 70% 60%, rgba(139,92,246,0.2), transparent 50%), #05070e",
  },
  {
    id: "emerald-matrix",
    name: "Trilhas Esmeralda",
    desc: "Feixes verticais suaves e minimalistas em verde esmeralda.",
    preview:
      "linear-gradient(180deg, rgba(16,185,129,0.08) 0%, rgba(16,185,129,0.35) 60%, rgba(5,11,10,0.95) 100%)",
  },
];

const RATES = [0.5, 0.75, 1.0, 1.25, 1.5];

const ANIMATED_SOURCES = [
  { id: "gh_anim_anime", label: "Animados: Anime & JJK" },
  { id: "gh_anim_games", label: "Animados: Games & RPG" },
  { id: "gh_anim_cars_scenery", label: "Animados: Carros & Cenários" },
  { id: "gh_anim_abstract", label: "Animados: Abstrato & 4K" },
];

const STATIC_SOURCES = [
  { id: "wallhaven", label: "Wallhaven (HD/4K)" },
  { id: "gh_dharmx_anime", label: "GitHub: Anime" },
  { id: "gh_dharmx_manga", label: "GitHub: Mangá" },
  { id: "gh_dharmx_minimal", label: "GitHub: Minimalista" },
  { id: "gh_d3ext_aesthetic", label: "GitHub: Aesthetic" },
  { id: "gh_catppuccin", label: "GitHub: Dark Mocha" },
  { id: "gh_ml4w", label: "GitHub: Moderno" },
];

const QUICK_THEMES: { label: string; category: string; query: string }[] = [
  { label: "Anime", category: "anime", query: "" },
  { label: "League of Legends", category: "all", query: "league of legends" },
  { label: "Minimal Dark", category: "general", query: "minimal dark" },
  { label: "Cyberpunk", category: "all", query: "cyberpunk" },
  { label: "Natureza", category: "general", query: "nature" },
  { label: "Espaço", category: "general", query: "space" },
  { label: "Carros", category: "general", query: "car" },
  { label: "Pixel Art", category: "all", query: "pixel art" },
];

const DOWNLOAD_RESOLUTIONS = [
  { id: "original", label: "Original" },
  { id: "3840x2160", label: "4K (3840×2160)" },
  { id: "2560x1440", label: "2K (2560×1440)" },
  { id: "1920x1080", label: "Full HD (1920×1080)" },
  { id: "1366x768", label: "HD (1366×768)" },
];

export function WallpaperPage({
  subTab,
  onChangeSubTab,
  status,
  saving,
  pickingFile,
  onSaveConfig,
  onTogglePause,
  onStop,
  onPickFile,
  onDownloadGalleryItem,
  onOpenWallpapersFolder,
}: WallpaperPageProps) {
  const [source, setSource] = useState("gh_anim_anime");
  const [queryInput, setQueryInput] = useState("");
  const [activeQuery, setActiveQuery] = useState("");
  const [category, setCategory] = useState("anime");
  const [resolution, setResolution] = useState("1080p");
  const [sorting, setSorting] = useState("toplist");
  const [page, setPage] = useState(1);

  const [galleryResult, setGalleryResult] = useState<GallerySearchResult | null>(null);
  const [loadingGallery, setLoadingGallery] = useState(false);
  const [galleryError, setGalleryError] = useState<string | null>(null);

  const [selectedItem, setSelectedItem] = useState<GalleryWallpaperItem | null>(null);
  const [targetResolution, setTargetResolution] = useState("original");
  const [busyAction, setBusyAction] = useState<string | null>(null);

  const fetchGallery = useCallback(
    async (opts: {
      source: string;
      query: string;
      category: string;
      resolution: string;
      sorting: string;
      page: number;
    }) => {
      setLoadingGallery(true);
      setGalleryError(null);
      try {
        const res = await api.searchWallpaperGallery(opts);
        setGalleryResult(res);
      } catch (err) {
        setGalleryError(
          typeof err === "string"
            ? err
            : err instanceof Error
              ? err.message
              : "Falha ao carregar galeria.",
        );
      } finally {
        setLoadingGallery(false);
      }
    },
    [],
  );

  useEffect(() => {
    if (subTab === "gallery") {
      void fetchGallery({
        source,
        query: activeQuery,
        category,
        resolution,
        sorting,
        page,
      });
    }
  }, [subTab, source, activeQuery, category, resolution, sorting, page, fetchGallery]);

  const handleSelectSource = (nextSource: string) => {
    setSource(nextSource);
    setPage(1);
    setQueryInput("");
    setActiveQuery("");
  };

  const handleQuickTheme = (cat: string, q: string) => {
    setSource("wallhaven");
    setCategory(cat);
    setQueryInput(q);
    setActiveQuery(q);
    setPage(1);
  };

  const handleSearchSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    setActiveQuery(queryInput.trim());
    setPage(1);
  };

  const handleModalAction = async (
    action: "save_only" | "apply_windows" | "add_engine",
  ) => {
    if (!selectedItem) return;
    setBusyAction(action);
    try {
      await onDownloadGalleryItem({
        id: selectedItem.id,
        title: selectedItem.title,
        full_url: selectedItem.full_url,
        target_resolution: targetResolution,
        action,
      });
      setSelectedItem(null);
    } finally {
      setBusyAction(null);
    }
  };

  const cfg = status?.config;
  const playback = status?.playback;

  if (!cfg) {
    return (
      <div className="sett-panel rounded-xl p-10 text-center text-xs text-zinc-400">
        Carregando motor de papel de parede...
      </div>
    );
  }

  const update = <K extends keyof WallpaperConfig>(
    key: K,
    value: WallpaperConfig[K],
  ) => {
    onSaveConfig({ ...cfg, [key]: value });
  };

  const applyPreset = (presetId: WallpaperConfig["preset_id"]) => {
    onSaveConfig({
      ...cfg,
      enabled: true,
      source_kind: "preset",
      preset_id: presetId,
    });
  };

  const applyLibraryItem = (item: CustomWallpaperItem) => {
    onSaveConfig({
      ...cfg,
      enabled: true,
      source_kind: item.kind === "video" ? "video" : "image",
      custom_path: item.path,
    });
  };

  const removeLibraryItem = (item: CustomWallpaperItem) => {
    const nextLib = cfg.library.filter((l) => l.id !== item.id);
    const clearedActive = cfg.custom_path === item.path;
    onSaveConfig({
      ...cfg,
      library: nextLib,
      source_kind: clearedActive ? "preset" : cfg.source_kind,
      custom_path: clearedActive ? null : cfg.custom_path,
    });
  };

  const statusBadge = !cfg.enabled
    ? {
        label: "Desligado • 0 MB RAM",
        cls: "border-white/12 bg-white/[0.04] text-zinc-400",
      }
    : playback?.paused
      ? {
          label: `Pausado${playback.reason ? ` — ${playback.reason}` : ""}`,
          cls: "border-amber-500/35 bg-amber-500/14 text-amber-200",
        }
      : {
          label: "Ativo atrás dos ícones",
          cls: "border-emerald-500/35 bg-emerald-500/14 text-emerald-300",
        };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-50">
            Papel de Parede
          </h1>
          <p className="mt-0.5 text-xs text-zinc-400">
            Motor animado próprio e galeria com repositórios em várias resoluções (Anime, Minimal, 4K e mais).
          </p>
        </div>

        <div className="flex flex-wrap items-center rounded-xl border border-white/10 bg-black/30 p-1 text-xs">
          <button
            type="button"
            aria-label="Abrir aba Motor Animado"
            onClick={() => onChangeSubTab("engine")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              subTab === "engine"
                ? "bg-[#e5a93c]/20 text-[#f7d288] border border-[#e5a93c]/30"
                : "text-zinc-400 border border-transparent hover:text-zinc-200"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Motor Animado</span>
          </button>
          <button
            type="button"
            aria-label="Abrir aba Galeria & Repositórios"
            onClick={() => onChangeSubTab("gallery")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              subTab === "gallery"
                ? "bg-[#e5a93c]/20 text-[#f7d288] border border-[#e5a93c]/30"
                : "text-zinc-400 border border-transparent hover:text-zinc-200"
            }`}
          >
            <Globe className="h-3.5 w-3.5" />
            <span>Galeria &amp; Repositórios</span>
          </button>
        </div>
      </div>

      {/* SUB-ABA 1: MOTOR ANIMADO */}
      {subTab === "engine" && (
        <div key="engine" className="animate-page-enter space-y-5">
          {/* Card mestre */}
          <div
            className={`sett-panel rounded-xl p-5 flex flex-wrap items-center justify-between gap-4 ${
              cfg.enabled ? "border-[#e5a93c]/35 bg-[#e5a93c]/[0.06]" : ""
            }`}
          >
            <div className="flex items-start gap-3">
              <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl border border-[#e5a93c]/35 bg-[#e5a93c]/15 text-[#e5a93c]">
                <Sparkles className="h-5 w-5" />
              </div>
              <div>
                <div className="flex flex-wrap items-center gap-2">
                  <h2 className="text-base font-semibold text-zinc-50">
                    Ativar Papel de Parede Animado
                  </h2>
                  <span
                    className={`rounded-full border px-2.5 py-0.5 text-[10px] font-medium ${statusBadge.cls}`}
                  >
                    {statusBadge.label}
                  </span>
                </div>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Renderiza atrás dos seus ícones. Desligado ={" "}
                  <strong>0 MB de RAM e 0% de GPU</strong>.
                </p>
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              {cfg.enabled && (
                <>
                  <button
                    type="button"
                    onClick={onTogglePause}
                    disabled={saving}
                    aria-label={
                      playback?.manual_paused
                        ? "Retomar papel de parede"
                        : "Pausar papel de parede"
                    }
                    className="sett-btn inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.05] px-3 py-1.5 text-xs font-medium text-zinc-100 hover:border-[#e5a93c]/40 disabled:opacity-50 cursor-pointer"
                  >
                    {playback?.manual_paused ? (
                      <>
                        <Play className="h-3.5 w-3.5 text-emerald-400" />
                        <span>Retomar</span>
                      </>
                    ) : (
                      <>
                        <Pause className="h-3.5 w-3.5 text-amber-300" />
                        <span>Pausar</span>
                      </>
                    )}
                  </button>
                  <button
                    type="button"
                    onClick={onStop}
                    disabled={saving}
                    aria-label="Desativar papel de parede"
                    className="sett-btn inline-flex items-center gap-1.5 rounded-lg border border-[#c9384a]/40 bg-[#c9384a]/15 px-3 py-1.5 text-xs font-semibold text-rose-100 hover:bg-[#c9384a]/28 disabled:opacity-50 cursor-pointer"
                  >
                    <Square className="h-3 w-3" />
                    <span>Desativar</span>
                  </button>
                </>
              )}
              <ToggleSwitch
                checked={cfg.enabled}
                disabled={saving}
                label="Ativar papel de parede animado"
                onChange={(next) => update("enabled", next)}
              />
            </div>
          </div>

          {status?.raised_desktop_detected && status.desktop_icons_hidden && (
            <div className="flex items-start gap-2.5 rounded-xl border border-amber-500/35 bg-amber-500/10 px-4 py-3 text-xs text-amber-100">
              <AlertTriangle className="h-4 w-4 shrink-0 text-amber-300 mt-0.5" />
              <span>
                <strong>Dica para Windows 11 (24H2+):</strong> detectamos que os ícones da Área de Trabalho estão ocultos. Se o papel de parede não aparecer atrás do desktop, clique com o botão direito na Área de Trabalho → <strong>Exibir</strong> → <strong>Mostrar ícones</strong>.
              </span>
            </div>
          )}

          {/* Presets Animados */}
          <section className="space-y-2.5">
            <h2 className="px-1 text-xs font-semibold uppercase tracking-wider text-zinc-400">
              5 Presets Animados Embutidos (Leves &amp; Offline)
            </h2>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {PRESETS.map((preset) => {
                const active =
                  cfg.enabled &&
                  cfg.source_kind === "preset" &&
                  cfg.preset_id === preset.id;
                return (
                  <button
                    key={preset.id}
                    type="button"
                    aria-label={`Aplicar preset ${preset.name}`}
                    onClick={() => applyPreset(preset.id)}
                    className={`sett-panel sett-btn flex flex-col gap-2.5 rounded-xl p-3 text-left cursor-pointer ${
                      active
                        ? "border-[#e5a93c]/55 bg-[#e5a93c]/10"
                        : "hover:border-white/25"
                    }`}
                  >
                    <div
                      className="relative h-24 w-full overflow-hidden rounded-lg border border-white/10"
                      style={{ background: preset.preview }}
                    >
                      {active && (
                        <span className="absolute right-2 top-2 inline-flex items-center gap-1 rounded-full bg-black/65 px-2 py-0.5 text-[10px] font-semibold text-emerald-300 backdrop-blur-sm">
                          <CheckCircle2 className="h-3 w-3" />
                          Ativo
                        </span>
                      )}
                    </div>
                    <div>
                      <div className="text-sm font-semibold text-zinc-100">
                        {preset.name}
                      </div>
                      <p className="mt-0.5 text-[11px] text-zinc-400">
                        {preset.desc}
                      </p>
                    </div>
                  </button>
                );
              })}
            </div>
          </section>

          {/* Biblioteca local */}
          <section className="sett-panel rounded-xl p-4 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div>
                <h2 className="text-sm font-semibold text-zinc-100">
                  Minha Biblioteca (MP4, WebM, GIF, WebP, PNG, JPG)
                </h2>
                <p className="mt-0.5 text-xs text-zinc-400">
                  Adicione seus próprios vídeos/imagens ou baixe da aba <strong>Galeria &amp; Repositórios</strong>. Remover da lista nunca apaga o arquivo do PC.
                </p>
              </div>
              <button
                type="button"
                onClick={onPickFile}
                disabled={pickingFile}
                aria-label="Adicionar vídeo ou imagem"
                className="sett-btn inline-flex items-center gap-1.5 rounded-lg bg-[#e5a93c] px-3.5 py-2 text-xs font-semibold text-[#12100b] hover:bg-[#f0b84f] disabled:opacity-50 cursor-pointer"
              >
                <Plus className="h-3.5 w-3.5" />
                <span>
                  {pickingFile ? "Abrindo seletor..." : "Adicionar Vídeo / Imagem"}
                </span>
              </button>
            </div>

            {cfg.library.length === 0 ? (
              <div className="rounded-lg border border-dashed border-white/12 bg-black/20 py-7 text-center text-xs text-zinc-500">
                Nenhum arquivo adicionado ainda. Clique em{" "}
                <strong>Adicionar Vídeo / Imagem</strong> ou baixe direto da{" "}
                <strong>Galeria &amp; Repositórios</strong>.
              </div>
            ) : (
              <div className="space-y-2">
                {cfg.library.map((item) => {
                  const active =
                    cfg.enabled &&
                    cfg.source_kind !== "preset" &&
                    cfg.custom_path === item.path;
                  const isVideo = item.kind === "video";
                  return (
                    <div
                      key={item.id}
                      className={`flex flex-wrap items-center justify-between gap-3 rounded-lg border px-3.5 py-2.5 ${
                        active
                          ? "border-[#e5a93c]/45 bg-[#e5a93c]/10"
                          : "border-white/[0.08] bg-black/25"
                      }`}
                    >
                      <div className="flex items-center gap-2.5 min-w-0 flex-1">
                        <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-[#e5a93c]">
                          {isVideo ? (
                            <Film className="h-4 w-4" />
                          ) : (
                            <ImageIcon className="h-4 w-4" />
                          )}
                        </div>
                        <div className="min-w-0">
                          <div className="flex items-center gap-2">
                            <span className="truncate text-xs font-semibold text-zinc-100">
                              {item.name}
                            </span>
                            <span className="rounded border border-white/10 bg-white/[0.04] px-1.5 py-0.5 font-mono text-[9px] uppercase text-zinc-400">
                              {isVideo ? "Vídeo" : "Imagem"}
                            </span>
                            {active && (
                              <span className="text-[10px] font-semibold text-emerald-300">
                                Em uso
                              </span>
                            )}
                          </div>
                          <p className="truncate font-mono text-[10px] text-zinc-500">
                            {item.path}
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2 shrink-0">
                        <button
                          type="button"
                          onClick={() => applyLibraryItem(item)}
                          className="sett-btn rounded-lg border border-[#e5a93c]/40 bg-[#e5a93c]/16 px-3 py-1 text-[11px] font-semibold text-[#f7d288] hover:bg-[#e5a93c]/28 cursor-pointer"
                        >
                          Aplicar
                        </button>
                        <button
                          type="button"
                          onClick={() => removeLibraryItem(item)}
                          aria-label={`Remover ${item.name} da lista`}
                          className="sett-btn rounded-lg border border-white/10 bg-white/[0.04] p-1.5 text-zinc-400 hover:border-[#c9384a]/45 hover:text-rose-200 cursor-pointer"
                        >
                          <Trash2 className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            )}
          </section>

          {/* Controles de Reprodução & Economia */}
          <div className="grid gap-4 lg:grid-cols-2">
            <section className="sett-panel rounded-xl divide-y divide-white/[0.06]">
              <div className="px-4 py-3 text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Economia &amp; Comportamento
              </div>
              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div className="flex items-start gap-2.5">
                  <Monitor className="h-4 w-4 text-[#e5a93c] mt-0.5 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-zinc-100">
                      Pausar em jogos / tela cheia
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      Libera CPU e GPU automaticamente ao abrir um jogo ou vídeo em tela cheia.
                    </p>
                  </div>
                </div>
                <ToggleSwitch
                  checked={cfg.pause_on_fullscreen}
                  disabled={saving}
                  label="Pausar em jogos ou tela cheia"
                  onChange={(next) => update("pause_on_fullscreen", next)}
                />
              </div>

              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div className="flex items-start gap-2.5">
                  <BatteryCharging className="h-4 w-4 text-emerald-400 mt-0.5 shrink-0" />
                  <div>
                    <div className="text-xs font-semibold text-zinc-100">
                      Pausar quando na bateria
                    </div>
                    <p className="text-[11px] text-zinc-400">
                      Recomendado para notebooks economizarem bateria fora da tomada.
                    </p>
                  </div>
                </div>
                <ToggleSwitch
                  checked={cfg.pause_on_battery}
                  disabled={saving}
                  label="Pausar quando na bateria"
                  onChange={(next) => update("pause_on_battery", next)}
                />
              </div>

              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div>
                  <div className="text-xs font-semibold text-zinc-100">
                    Abrir papel de parede junto com o SettUp
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    Restaura automaticamente seu wallpaper ao abrir o aplicativo.
                  </p>
                </div>
                <ToggleSwitch
                  checked={cfg.launch_with_app}
                  disabled={saving}
                  label="Abrir papel de parede junto com o SettUp"
                  onChange={(next) => update("launch_with_app", next)}
                />
              </div>

              <div className="flex items-center justify-between gap-4 px-4 py-3">
                <div>
                  <div className="text-xs font-semibold text-zinc-100">
                    Manter na bandeja ao fechar janela
                  </div>
                  <p className="text-[11px] text-zinc-400">
                    Quando ativo, clicar no X oculta para a bandeja para manter o papel de parede rodando.
                  </p>
                </div>
                <ToggleSwitch
                  checked={cfg.minimize_to_tray_on_close}
                  disabled={saving}
                  label="Manter na bandeja do sistema ao fechar"
                  onChange={(next) => update("minimize_to_tray_on_close", next)}
                />
              </div>
            </section>

            <section className="sett-panel rounded-xl p-4 space-y-4">
              <div className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                Reprodução &amp; Ajuste
              </div>

              <div className="space-y-2">
                <span className="text-xs text-zinc-300">Ajuste na tela</span>
                <div className="grid grid-cols-2 gap-2">
                  {(
                    [
                      ["cover", "Preencher tela"],
                      ["contain", "Ajustar inteiro"],
                    ] as ["cover" | "contain", string][]
                  ).map(([mode, label]) => (
                    <button
                      key={mode}
                      type="button"
                      onClick={() => update("fit_mode", mode)}
                      className={`sett-btn rounded-lg border py-2 text-xs font-medium cursor-pointer ${
                        cfg.fit_mode === mode
                          ? "border-[#e5a93c]/50 bg-[#e5a93c]/16 text-[#f7d288]"
                          : "border-white/10 bg-black/25 text-zinc-300 hover:border-white/25"
                      }`}
                    >
                      {label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="flex items-center justify-between text-xs">
                  <span className="text-zinc-300">Velocidade</span>
                  <span className="font-mono text-zinc-200">
                    {cfg.playback_rate.toFixed(2)}x
                  </span>
                </div>
                <div className="grid grid-cols-5 gap-1.5">
                  {RATES.map((rate) => (
                    <button
                      key={rate}
                      type="button"
                      onClick={() => update("playback_rate", rate)}
                      className={`sett-btn rounded-lg border py-1.5 font-mono text-[11px] font-semibold cursor-pointer ${
                        Math.abs(cfg.playback_rate - rate) < 0.01
                          ? "border-[#e5a93c]/50 bg-[#e5a93c]/16 text-[#f7d288]"
                          : "border-white/10 bg-black/25 text-zinc-300 hover:border-white/25"
                      }`}
                    >
                      {rate}x
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2 border-t border-white/[0.06] pt-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 text-xs text-zinc-300">
                    {cfg.muted ? (
                      <VolumeX className="h-4 w-4 text-zinc-400" />
                    ) : (
                      <Volume2 className="h-4 w-4 text-[#e5a93c]" />
                    )}
                    <span>Áudio (vídeos MP4/WebM)</span>
                  </div>
                  <ToggleSwitch
                    checked={!cfg.muted}
                    disabled={saving}
                    label="Ativar áudio do papel de parede"
                    onChange={(soundOn) => update("muted", !soundOn)}
                  />
                </div>

                <div className="flex items-center gap-3">
                  <input
                    type="range"
                    min={0}
                    max={100}
                    step={5}
                    disabled={cfg.muted}
                    aria-label="Volume do papel de parede"
                    value={cfg.volume}
                    onChange={(e) => update("volume", Number(e.target.value))}
                    className="flex-1 accent-[#e5a93c] disabled:opacity-40 cursor-pointer"
                  />
                  <span className="w-9 text-right font-mono text-xs text-zinc-300">
                    {cfg.volume}%
                  </span>
                </div>
              </div>
            </section>
          </div>
        </div>
      )}

      {/* SUB-ABA 2: GALERIA & REPOSITÓRIOS */}
      {subTab === "gallery" && (
        <div key="gallery" className="animate-page-enter space-y-4">
          {/* Fontes / Repositórios */}
          <div className="sett-panel rounded-xl p-3.5 space-y-3">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div className="space-y-2 flex-1 min-w-[260px]">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-[#e5a93c] mr-1">
                    <Film className="h-3 w-3" />
                    Animados (MP4/WebM):
                  </span>
                  {ANIMATED_SOURCES.map((src) => {
                    const active = source === src.id;
                    return (
                      <button
                        key={src.id}
                        type="button"
                        aria-label={`Fonte ${src.label}`}
                        onClick={() => handleSelectSource(src.id)}
                        className={`sett-btn rounded-lg border px-2.5 py-1.5 text-[11px] font-semibold cursor-pointer ${
                          active
                            ? "border-[#e5a93c]/60 bg-[#e5a93c]/22 text-[#f7d288] shadow-[0_0_10px_rgba(229,169,60,0.18)]"
                            : "border-[#e5a93c]/22 bg-[#e5a93c]/[0.06] text-amber-100/85 hover:border-[#e5a93c]/45"
                        }`}
                      >
                        {src.label}
                      </button>
                    );
                  })}
                </div>

                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="inline-flex items-center gap-1 text-[10px] font-semibold uppercase tracking-wider text-zinc-400 mr-1">
                    <ImageIcon className="h-3 w-3" />
                    Estáticos (HD/4K):
                  </span>
                  {STATIC_SOURCES.map((src) => {
                    const active = source === src.id;
                    return (
                      <button
                        key={src.id}
                        type="button"
                        aria-label={`Fonte ${src.label}`}
                        onClick={() => handleSelectSource(src.id)}
                        className={`sett-btn rounded-lg border px-2.5 py-1.5 text-[11px] font-medium cursor-pointer ${
                          active
                            ? "border-[#e5a93c]/50 bg-[#e5a93c]/18 text-[#f7d288]"
                            : "border-white/10 bg-black/25 text-zinc-300 hover:border-white/25"
                        }`}
                      >
                        {src.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <button
                type="button"
                onClick={onOpenWallpapersFolder}
                aria-label="Abrir pasta de wallpapers baixados"
                className="sett-btn inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1.5 text-[11px] font-medium text-zinc-200 hover:border-[#e5a93c]/40 cursor-pointer shrink-0"
              >
                <FolderOpen className="h-3.5 w-3.5 text-[#e5a93c]" />
                <span>Pasta de Downloads</span>
              </button>
            </div>

            {/* Atalhos rápidos de tema (Wallhaven) */}
            {source === "wallhaven" && (
              <div className="flex flex-wrap items-center gap-1.5 border-t border-white/[0.06] pt-2.5">
                <span className="text-[10px] font-semibold uppercase tracking-wider text-zinc-500 mr-1">
                  Temas:
                </span>
                {QUICK_THEMES.map((t) => {
                  const active =
                    category === t.category && activeQuery === t.query;
                  return (
                    <button
                      key={t.label}
                      type="button"
                      onClick={() => handleQuickTheme(t.category, t.query)}
                      className={`rounded-full border px-2.5 py-0.5 text-[11px] font-medium transition-colors cursor-pointer ${
                        active
                          ? "border-[#e5a93c]/45 bg-[#e5a93c]/16 text-[#f7d288]"
                          : "border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {t.label}
                    </button>
                  );
                })}
              </div>
            )}

            {/* Barra de busca e filtros */}
            <form
              onSubmit={handleSearchSubmit}
              className="flex flex-wrap items-center gap-2 border-t border-white/[0.06] pt-2.5"
            >
              <div className="relative flex-1 min-w-[200px]">
                <Search className="pointer-events-none absolute left-3 top-1/2 h-3.5 w-3.5 -translate-y-1/2 text-zinc-400" />
                <input
                  type="text"
                  value={queryInput}
                  onChange={(e) => setQueryInput(e.target.value)}
                  placeholder={
                    source === "wallhaven"
                      ? "Buscar anime, personagem, cidade, dark..."
                      : "Filtrar por nome nesta coleção..."
                  }
                  className="w-full rounded-lg border border-white/10 bg-black/30 py-1.5 pl-9 pr-3 text-xs text-zinc-100 placeholder:text-zinc-500 focus:border-[#e5a93c]/50 focus:outline-none"
                />
              </div>

              {source === "wallhaven" && (
                <>
                  <select
                    aria-label="Categoria"
                    value={category}
                    onChange={(e) => {
                      setCategory(e.target.value);
                      setPage(1);
                    }}
                    className="rounded-lg border border-white/10 bg-[#14141d] px-2.5 py-1.5 text-xs text-zinc-200 focus:border-[#e5a93c]/50 focus:outline-none"
                  >
                    <option value="anime">Anime</option>
                    <option value="all">Todos (SFW)</option>
                    <option value="general">Geral</option>
                  </select>

                  <select
                    aria-label="Resolução mínima"
                    value={resolution}
                    onChange={(e) => {
                      setResolution(e.target.value);
                      setPage(1);
                    }}
                    className="rounded-lg border border-white/10 bg-[#14141d] px-2.5 py-1.5 text-xs text-zinc-200 focus:border-[#e5a93c]/50 focus:outline-none"
                  >
                    <option value="any">Qualquer resolução</option>
                    <option value="1080p">Full HD (1080p+)</option>
                    <option value="1440p">2K (1440p+)</option>
                    <option value="4k">4K UHD (2160p+)</option>
                    <option value="ultrawide">Ultrawide (21:9)</option>
                  </select>

                  <select
                    aria-label="Ordenar por"
                    value={sorting}
                    onChange={(e) => {
                      setSorting(e.target.value);
                      setPage(1);
                    }}
                    className="rounded-lg border border-white/10 bg-[#14141d] px-2.5 py-1.5 text-xs text-zinc-200 focus:border-[#e5a93c]/50 focus:outline-none"
                  >
                    <option value="toplist">Top</option>
                    <option value="favorites">Mais curtidos</option>
                    <option value="views">Mais vistos</option>
                    <option value="date_added">Recentes</option>
                    <option value="random">Aleatório</option>
                  </select>
                </>
              )}

              <button
                type="submit"
                disabled={loadingGallery}
                className="sett-btn inline-flex items-center gap-1.5 rounded-lg bg-[#e5a93c] px-3.5 py-1.5 text-xs font-semibold text-[#12100b] hover:bg-[#f0b84f] disabled:opacity-50 cursor-pointer"
              >
                <RefreshCw
                  className={`h-3.5 w-3.5 ${loadingGallery ? "animate-spin" : ""}`}
                />
                <span>Buscar</span>
              </button>
            </form>
          </div>

          {/* Info de resultados */}
          {galleryResult && !loadingGallery && !galleryError && (
            <div className="flex items-center justify-between px-1 text-[11px] text-zinc-400">
              <span>
                <strong className="text-zinc-200">
                  {galleryResult.source_label}
                </strong>{" "}
                • {galleryResult.total} wallpaper(s) encontrado(s)
              </span>
              <span>
                Página {galleryResult.page} de {galleryResult.last_page}
              </span>
            </div>
          )}

          {/* Erro */}
          {galleryError && (
            <div className="rounded-xl border border-[#c9384a]/40 bg-[#c9384a]/12 p-4 text-xs text-rose-100">
              {galleryError}
            </div>
          )}

          {/* Loading */}
          {loadingGallery && (
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, i) => (
                <div
                  key={i}
                  className="sett-panel aspect-video animate-pulse rounded-xl bg-white/[0.04]"
                />
              ))}
            </div>
          )}

          {/* Grade de wallpapers */}
          {!loadingGallery && !galleryError && galleryResult && (
            <>
              {galleryResult.items.length === 0 ? (
                <div className="sett-panel rounded-xl py-14 text-center text-xs text-zinc-400">
                  Nenhum wallpaper encontrado para esse filtro. Tente outra palavra-chave ou resolução.
                </div>
              ) : (
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                  {galleryResult.items.map((item) => {
                    const isVideo = item.media_kind === "video";
                    const thumbIsVideo =
                      isVideo && /\.(mp4|webm)(\?|$)/i.test(item.thumb_url);
                    return (
                      <button
                        key={item.id}
                        type="button"
                        onClick={() => {
                          setTargetResolution("original");
                          setSelectedItem(item);
                        }}
                        className="group relative overflow-hidden rounded-xl border border-white/10 bg-black/40 text-left transition-all hover:border-[#e5a93c]/50 hover:shadow-xl cursor-pointer"
                      >
                        <div className="aspect-video w-full overflow-hidden bg-zinc-900">
                          {thumbIsVideo ? (
                            <video
                              src={`${item.thumb_url}#t=0.5`}
                              preload="metadata"
                              muted
                              loop
                              playsInline
                              onMouseEnter={(e) => {
                                void e.currentTarget.play().catch(() => {});
                              }}
                              onMouseLeave={(e) => {
                                e.currentTarget.pause();
                              }}
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                          ) : (
                            <img
                              src={item.thumb_url}
                              alt={item.title}
                              loading="lazy"
                              className="h-full w-full object-cover transition-transform duration-300 group-hover:scale-105"
                            />
                          )}
                        </div>
                        {isVideo && (
                          <span className="absolute left-2 top-2 inline-flex items-center gap-1 rounded-md border border-[#e5a93c]/45 bg-black/75 px-1.5 py-0.5 text-[9px] font-bold uppercase tracking-wider text-[#f7d288] backdrop-blur-sm">
                            <Film className="h-2.5 w-2.5" />
                            Vídeo
                          </span>
                        )}
                        <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/90 via-black/55 to-transparent p-2.5 flex items-end justify-between gap-2">
                          <div className="min-w-0">
                            <div className="truncate text-xs font-semibold text-white">
                              {item.title}
                            </div>
                            <div className="text-[10px] text-zinc-300">
                              {item.resolution}
                              {item.file_size > 0
                                ? ` • ${formatBytes(item.file_size)}`
                                : ""}
                            </div>
                          </div>
                          <span className="shrink-0 rounded-md bg-[#e5a93c] px-2 py-1 text-[10px] font-semibold text-[#12100b] opacity-90 group-hover:opacity-100">
                            {isVideo ? "Ativar" : "Baixar"}
                          </span>
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}

              {/* Paginação */}
              {galleryResult.last_page > 1 && (
                <div className="flex items-center justify-center gap-3 pt-2">
                  <button
                    type="button"
                    disabled={galleryResult.page <= 1}
                    onClick={() => setPage((p) => Math.max(1, p - 1))}
                    className="sett-btn inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#e5a93c]/40 disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronLeft className="h-3.5 w-3.5" />
                    <span>Anterior</span>
                  </button>
                  <span className="text-xs text-zinc-400">
                    Página{" "}
                    <strong className="text-zinc-100">
                      {galleryResult.page}
                    </strong>{" "}
                    de {galleryResult.last_page}
                  </span>
                  <button
                    type="button"
                    disabled={galleryResult.page >= galleryResult.last_page}
                    onClick={() =>
                      setPage((p) => Math.min(galleryResult.last_page, p + 1))
                    }
                    className="sett-btn inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#e5a93c]/40 disabled:opacity-40 cursor-pointer"
                  >
                    <span>Próxima</span>
                    <ChevronRight className="h-3.5 w-3.5" />
                  </button>
                </div>
              )}
            </>
          )}
        </div>
      )}

      {/* Modal de Pré-visualização & Download em Múltiplas Resoluções */}
      {selectedItem && (
        <div
          className="animate-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/75 p-4 backdrop-blur-sm"
          onClick={() => !busyAction && setSelectedItem(null)}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-label="Baixar wallpaper"
            className="animate-modal-pop w-full max-w-2xl overflow-hidden rounded-2xl border border-white/14 bg-[#14141d] shadow-2xl"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="relative aspect-video w-full bg-black">
              {selectedItem.media_kind === "video" ? (
                <video
                  src={selectedItem.full_url}
                  autoPlay
                  loop
                  muted
                  playsInline
                  controls
                  className="h-full w-full object-contain"
                />
              ) : (
                <img
                  src={selectedItem.thumb_url}
                  alt={selectedItem.title}
                  className="h-full w-full object-contain"
                />
              )}
              <button
                type="button"
                disabled={Boolean(busyAction)}
                onClick={() => setSelectedItem(null)}
                aria-label="Fechar pré-visualização"
                className="absolute right-3 top-3 rounded-full bg-black/70 p-1.5 text-zinc-200 hover:bg-black cursor-pointer"
              >
                <X className="h-4 w-4" />
              </button>
            </div>

            <div className="p-5 space-y-4">
              <div className="flex flex-wrap items-start justify-between gap-2">
                <div>
                  <div className="flex items-center gap-2">
                    <h3 className="text-base font-semibold text-zinc-50">
                      {selectedItem.title}
                    </h3>
                    {selectedItem.media_kind === "video" && (
                      <span className="rounded bg-[#e5a93c]/20 px-1.5 py-0.5 text-[10px] font-bold uppercase text-[#f7d288]">
                        Animado
                      </span>
                    )}
                  </div>
                  <p className="text-xs text-zinc-400">
                    {selectedItem.category} • {selectedItem.resolution}
                    {selectedItem.file_size > 0
                      ? ` • ${formatBytes(selectedItem.file_size)}`
                      : ""}
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() => void openUrl(selectedItem.page_url)}
                  className="sett-btn inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.04] px-2.5 py-1 text-[11px] font-medium text-zinc-200 hover:border-white/25 cursor-pointer"
                >
                  <ExternalLink className="h-3 w-3" />
                  <span>Ver fonte</span>
                </button>
              </div>

              {selectedItem.media_kind !== "video" && (
                <div className="space-y-2">
                  <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                    Escolha a resolução para baixar:
                  </div>
                  <div className="flex flex-wrap gap-1.5">
                    {DOWNLOAD_RESOLUTIONS.map((r) => {
                      const active = targetResolution === r.id;
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setTargetResolution(r.id)}
                          className={`sett-btn rounded-lg border px-2.5 py-1.5 text-[11px] font-medium cursor-pointer ${
                            active
                              ? "border-[#e5a93c]/55 bg-[#e5a93c]/18 text-[#f7d288]"
                              : "border-white/10 bg-black/25 text-zinc-300 hover:border-white/25"
                          }`}
                        >
                          {r.label}
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-white/[0.08] pt-3">
                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => void handleModalAction("save_only")}
                  className="sett-btn inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.05] px-3 py-2 text-xs font-medium text-zinc-200 hover:border-white/25 disabled:opacity-50 cursor-pointer"
                >
                  <Download className="h-3.5 w-3.5" />
                  <span>
                    {busyAction === "save_only"
                      ? "Baixando..."
                      : selectedItem.media_kind === "video"
                        ? "Apenas Baixar (.mp4)"
                        : "Apenas Baixar"}
                  </span>
                </button>

                <button
                  type="button"
                  disabled={Boolean(busyAction)}
                  onClick={() => void handleModalAction("add_engine")}
                  className={
                    selectedItem.media_kind === "video"
                      ? "sett-btn inline-flex items-center gap-1.5 rounded-lg bg-[#e5a93c] px-4 py-2 text-xs font-semibold text-[#12100b] hover:bg-[#f0b84f] disabled:opacity-50 cursor-pointer"
                      : "sett-btn inline-flex items-center gap-1.5 rounded-lg border border-[#e5a93c]/40 bg-[#e5a93c]/16 px-3 py-2 text-xs font-semibold text-[#f7d288] hover:bg-[#e5a93c]/28 disabled:opacity-50 cursor-pointer"
                  }
                >
                  <Sparkles className="h-3.5 w-3.5" />
                  <span>
                    {busyAction === "add_engine"
                      ? "Baixando e ativando..."
                      : selectedItem.media_kind === "video"
                        ? "Baixar & Ativar no Motor Animado"
                        : "Usar no Motor Animado"}
                  </span>
                </button>

                {selectedItem.media_kind !== "video" && (
                  <button
                    type="button"
                    disabled={Boolean(busyAction)}
                    onClick={() => void handleModalAction("apply_windows")}
                    className="sett-btn inline-flex items-center gap-1.5 rounded-lg bg-[#e5a93c] px-4 py-2 text-xs font-semibold text-[#12100b] hover:bg-[#f0b84f] disabled:opacity-50 cursor-pointer"
                  >
                    <CheckCircle2 className="h-3.5 w-3.5" />
                    <span>
                      {busyAction === "apply_windows"
                        ? "Aplicando..."
                        : "Aplicar no Windows (0 MB)"}
                    </span>
                  </button>
                )}
              </div>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
