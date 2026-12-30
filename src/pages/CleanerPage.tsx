import { useMemo, useState } from "react";
import {
  Sparkles,
  Trash2,
  ShieldAlert,
  CheckCircle2,
  FolderSearch,
  AlertTriangle,
  Clock,
  FolderOpen,
  Package,
  HardDrive,
  ArrowUp,
  Folder,
  File,
} from "lucide-react";
import type {
  CleanupCategory,
  CleanupReport,
  DiskInfo,
  DiskXrayResult,
  OldFileScanRequest,
  OldFileScanResult,
  TrashFilesReport,
} from "../lib/tauri";
import { formatBytes } from "../lib/tauri";

interface CleanerPageProps {
  categories: CleanupCategory[] | null;
  scanning: boolean;
  cleaning: boolean;
  isAdmin: boolean;
  disks: DiskInfo[];
  lastReport: CleanupReport | null;
  oldFilesResult: OldFileScanResult | null;
  scanningOldFiles: boolean;
  trashingOldFiles: boolean;
  lastTrashReport: TrashFilesReport | null;
  xrayResult: DiskXrayResult | null;
  scanningXray: boolean;
  onScan: () => void;
  onClean: (categoryIds: string[]) => void;
  onScanOldFiles: (request: OldFileScanRequest) => void;
  onMoveOldFilesToTrash: (paths: string[]) => Promise<void>;
  onRevealInExplorer: (path: string) => void;
  onScanXray: (targetPath?: string | null) => void;
  onOpenPathInExplorer: (path: string) => void;
  onRelaunchAdmin: () => void;
}

type CleanerSubTab = "temp" | "old" | "xray";

const USER_FOLDERS = [
  { id: "downloads", label: "Downloads" },
  { id: "desktop", label: "Área de Trabalho" },
  { id: "documents", label: "Documentos" },
];

const AGE_OPTIONS = [
  { days: 30, label: "30 dias" },
  { days: 90, label: "90 dias" },
  { days: 180, label: "180 dias" },
  { days: 365, label: "1 ano" },
];

const SIZE_OPTIONS = [
  { mb: 0, label: "Todos" },
  { mb: 10, label: "> 10 MB" },
  { mb: 50, label: "> 50 MB" },
  { mb: 100, label: "> 100 MB" },
];

export function CleanerPage({
  categories,
  scanning,
  cleaning,
  isAdmin,
  disks,
  lastReport,
  oldFilesResult,
  scanningOldFiles,
  trashingOldFiles,
  lastTrashReport,
  xrayResult,
  scanningXray,
  onScan,
  onClean,
  onScanOldFiles,
  onMoveOldFilesToTrash,
  onRevealInExplorer,
  onScanXray,
  onOpenPathInExplorer,
  onRelaunchAdmin,
}: CleanerPageProps) {
  const [subTab, setSubTab] = useState<CleanerSubTab>("temp");

  // Estado: Temporários & Caches
  const [selectedIds, setSelectedIds] = useState<string[]>([
    "user_temp",
    "directx_shader_cache",
    "thumbnail_cache",
  ]);
  const [confirmOpen, setConfirmOpen] = useState(false);

  // Estado: Arquivos Antigos
  const [folders, setFolders] = useState<string[]>(["downloads"]);
  const [minAgeDays, setMinAgeDays] = useState<number>(90);
  const [minSizeMb, setMinSizeMb] = useState<number>(0);
  const [installersOnly, setInstallersOnly] = useState<boolean>(false);
  const [selectedOldPaths, setSelectedOldPaths] = useState<string[]>([]);
  const [confirmTrashOpen, setConfirmTrashOpen] = useState(false);

  const toggleId = (id: string, blocked: boolean) => {
    if (blocked) return;
    setSelectedIds((prev) =>
      prev.includes(id) ? prev.filter((item) => item !== id) : [...prev, id],
    );
  };

  const effectiveSelected = useMemo(() => {
    if (!categories) return [];
    return categories.filter(
      (c) => selectedIds.includes(c.id) && !(c.requires_admin && !isAdmin),
    );
  }, [categories, selectedIds, isAdmin]);

  const selectedBytes = effectiveSelected.reduce((acc, c) => acc + c.size_bytes, 0);
  const selectedFiles = effectiveSelected.reduce((acc, c) => acc + c.file_count, 0);

  const handleConfirmClean = () => {
    setConfirmOpen(false);
    onClean(effectiveSelected.map((c) => c.id));
  };

  const toggleFolder = (id: string) => {
    setFolders((prev) => {
      if (prev.includes(id)) {
        return prev.length > 1 ? prev.filter((item) => item !== id) : prev;
      }
      return [...prev, id];
    });
  };

  const handleSearchOldFiles = () => {
    setSelectedOldPaths([]);
    onScanOldFiles({
      folders,
      min_age_days: minAgeDays,
      min_size_mb: minSizeMb,
      installers_only: installersOnly,
    });
  };

  const availableOldFiles = oldFilesResult?.files ?? [];

  const effectiveOldSelected = useMemo(
    () => availableOldFiles.filter((f) => selectedOldPaths.includes(f.path)),
    [availableOldFiles, selectedOldPaths],
  );

  const selectedOldBytes = effectiveOldSelected.reduce(
    (acc, f) => acc + f.size_bytes,
    0,
  );

  const toggleOldPath = (path: string) => {
    setSelectedOldPaths((prev) =>
      prev.includes(path) ? prev.filter((p) => p !== path) : [...prev, path],
    );
  };

  const allOldSelected =
    availableOldFiles.length > 0 &&
    effectiveOldSelected.length === availableOldFiles.length;

  const toggleSelectAllOld = () => {
    if (allOldSelected) {
      setSelectedOldPaths([]);
    } else {
      setSelectedOldPaths(availableOldFiles.map((f) => f.path));
    }
  };

  const handleConfirmTrashOld = async () => {
    setConfirmTrashOpen(false);
    const paths = effectiveOldSelected.map((f) => f.path);
    await onMoveOldFilesToTrash(paths);
    setSelectedOldPaths([]);
  };

  return (
    <div className="space-y-5">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h1 className="text-xl font-semibold tracking-tight text-zinc-50">
            Limpeza Segura
          </h1>
          <p className="mt-0.5 text-xs text-zinc-400">
            Temporários, arquivos antigos ou análise visual de espaço em disco.
          </p>
        </div>

        {/* Sub-abas */}
        <div className="flex flex-wrap items-center rounded-xl border border-white/10 bg-black/30 p-1 text-xs">
          <button
            onClick={() => setSubTab("temp")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              subTab === "temp"
                ? "bg-[#e5a93c]/20 text-[#f7d288] border border-[#e5a93c]/30"
                : "text-zinc-400 border border-transparent hover:text-zinc-200"
            }`}
          >
            <Sparkles className="h-3.5 w-3.5" />
            <span>Temporários &amp; Caches</span>
          </button>
          <button
            onClick={() => setSubTab("old")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              subTab === "old"
                ? "bg-[#e5a93c]/20 text-[#f7d288] border border-[#e5a93c]/30"
                : "text-zinc-400 border border-transparent hover:text-zinc-200"
            }`}
          >
            <Clock className="h-3.5 w-3.5" />
            <span>Arquivos Antigos</span>
          </button>
          <button
            onClick={() => setSubTab("xray")}
            className={`inline-flex items-center gap-1.5 rounded-lg px-3 py-1.5 text-xs font-medium transition-colors cursor-pointer ${
              subTab === "xray"
                ? "bg-[#e5a93c]/20 text-[#f7d288] border border-[#e5a93c]/30"
                : "text-zinc-400 border border-transparent hover:text-zinc-200"
            }`}
          >
            <HardDrive className="h-3.5 w-3.5" />
            <span>Raio-X de Disco</span>
          </button>
        </div>
      </div>

      {subTab === "temp" ? (
        <div key="temp" className="animate-page-enter space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <p className="text-xs text-zinc-400">
              Primeiro analisa, depois você confirma. Arquivos em uso são pulados sem travar o Windows.
            </p>
            <div className="flex items-center gap-2">
              <button
                onClick={onScan}
                disabled={scanning || cleaning}
                className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-zinc-100 transition-colors hover:border-[#e5a93c]/40 hover:bg-white/[0.08] disabled:opacity-50 cursor-pointer"
              >
                <FolderSearch className="h-3.5 w-3.5 text-[#e5a93c]" />
                <span>{scanning ? "Analisando..." : "Analisar Sistema"}</span>
              </button>
              <button
                onClick={() => setConfirmOpen(true)}
                disabled={
                  !categories || effectiveSelected.length === 0 || cleaning || scanning
                }
                className="inline-flex items-center gap-1.5 rounded-lg bg-[#e5a93c] px-3.5 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-[#f2bd57] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
              >
                <Trash2 className="h-3.5 w-3.5" />
                <span>
                  {cleaning ? "Limpando..." : `Limpar (${formatBytes(selectedBytes)})`}
                </span>
              </button>
            </div>
          </div>

          {!isAdmin && (
            <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-[#c9384a]/35 bg-[#c9384a]/10 px-4 py-3 text-xs text-rose-100">
              <div className="flex items-center gap-2.5">
                <ShieldAlert className="h-4 w-4 shrink-0 text-[#f06e7e]" />
                <span>
                  Sem Administrador, apenas pastas do usuário e Lixeira serão limpas. Itens de sistema ficam bloqueados até elevar privilégios.
                </span>
              </div>
              <button
                onClick={onRelaunchAdmin}
                className="rounded-lg border border-[#c9384a]/45 bg-[#c9384a]/25 px-3 py-1.5 text-[11px] font-semibold text-white transition-colors hover:bg-[#c9384a]/40 cursor-pointer"
              >
                Reiniciar como Admin
              </button>
            </div>
          )}

          {lastReport && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-200">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                <span>
                  Limpeza concluída: {formatBytes(lastReport.total_freed_bytes)} liberados
                </span>
              </div>
              <p className="mt-1 text-xs text-emerald-100/80">
                {lastReport.total_deleted_files.toLocaleString("pt-BR")} arquivos removidos •{" "}
                {lastReport.total_skipped_files.toLocaleString("pt-BR")} em uso ignorados com segurança.
              </p>
            </div>
          )}

          {!categories ? (
            <div className="sett-panel flex flex-col items-center justify-center rounded-xl py-16 text-center px-6">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#e5a93c]/30 bg-[#e5a93c]/12 text-[#e5a93c]">
                <Sparkles className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-base font-semibold text-zinc-100">
                Nenhuma análise feita ainda
              </h2>
              <p className="mt-1 max-w-md text-xs text-zinc-400">
                Clique em <strong>Analisar Sistema</strong> para calcular exatamente quanto espaço cada pasta temporária e cache está ocupando no seu computador.
              </p>
              <button
                onClick={onScan}
                disabled={scanning}
                className="mt-5 inline-flex items-center gap-1.5 rounded-lg bg-[#e5a93c] px-4 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-[#f2bd57] disabled:opacity-50 cursor-pointer"
              >
                <FolderSearch className="h-4 w-4" />
                <span>{scanning ? "Analisando..." : "Analisar Sistema"}</span>
              </button>
            </div>
          ) : (
            <div className="space-y-2.5">
              {categories.map((cat) => {
                const blocked = cat.requires_admin && !isAdmin;
                const checked = !blocked && selectedIds.includes(cat.id);
                return (
                  <label
                    key={cat.id}
                    className={`sett-panel flex items-center justify-between gap-4 rounded-xl p-4 transition-colors ${
                      blocked
                        ? "opacity-65 cursor-not-allowed"
                        : "cursor-pointer hover:border-[#e5a93c]/30"
                    }`}
                  >
                    <div className="flex items-start gap-3 min-w-0">
                      <input
                        type="checkbox"
                        checked={checked}
                        disabled={blocked}
                        onChange={() => toggleId(cat.id, blocked)}
                        className="mt-0.5 h-4 w-4 rounded accent-[#e5a93c]"
                      />
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="text-sm font-semibold text-zinc-100">
                            {cat.name}
                          </span>
                          {cat.requires_admin && (
                            <span
                              className={`rounded-full px-2 py-0.5 text-[10px] font-medium border ${
                                isAdmin
                                  ? "border-[#e5a93c]/30 bg-[#e5a93c]/10 text-[#f2c66d]"
                                  : "border-[#c9384a]/40 bg-[#c9384a]/15 text-rose-200"
                              }`}
                            >
                              Requer Admin
                            </span>
                          )}
                          {cat.id === "recycle_bin" && (
                            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                              Irreversível
                            </span>
                          )}
                        </div>
                        <p className="mt-0.5 text-xs text-zinc-400">{cat.description}</p>
                        <p className="mt-1 font-mono text-[10px] text-zinc-500">
                          {cat.path_label}
                        </p>
                      </div>
                    </div>

                    <div className="shrink-0 text-right">
                      <div className="text-sm font-semibold text-zinc-100">
                        {blocked && cat.size_bytes === 0
                          ? "—"
                          : formatBytes(cat.size_bytes)}
                      </div>
                      <div className="text-[11px] text-zinc-400">
                        {blocked && cat.file_count === 0
                          ? "Sem permissão"
                          : `${cat.file_count.toLocaleString("pt-BR")} arquivos`}
                      </div>
                    </div>
                  </label>
                );
              })}
            </div>
          )}
        </div>
      ) : subTab === "old" ? (
        /* Sub-aba: Arquivos Antigos */
        <div key="old" className="animate-page-enter space-y-4">
          <div className="sett-panel rounded-xl p-4 space-y-4">
            <div className="grid gap-4 md:grid-cols-3">
              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Pastas seguras
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {USER_FOLDERS.map((f) => {
                    const active = folders.includes(f.id);
                    return (
                      <button
                        key={f.id}
                        type="button"
                        onClick={() => toggleFolder(f.id)}
                        className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                          active
                            ? "border-[#e5a93c]/45 bg-[#e5a93c]/16 text-[#f7d288]"
                            : "border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200"
                        }`}
                      >
                        {f.label}
                      </button>
                    );
                  })}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Sem modificação há mais de
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {AGE_OPTIONS.map((opt) => (
                    <button
                      key={opt.days}
                      type="button"
                      onClick={() => setMinAgeDays(opt.days)}
                      className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                        minAgeDays === opt.days
                          ? "border-[#e5a93c]/45 bg-[#e5a93c]/16 text-[#f7d288]"
                          : "border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>

              <div className="space-y-2">
                <div className="text-[11px] font-semibold uppercase tracking-wider text-zinc-400">
                  Tamanho mínimo
                </div>
                <div className="flex flex-wrap gap-1.5">
                  {SIZE_OPTIONS.map((opt) => (
                    <button
                      key={opt.mb}
                      type="button"
                      onClick={() => setMinSizeMb(opt.mb)}
                      className={`rounded-lg border px-2.5 py-1.5 text-[11px] font-medium transition-colors cursor-pointer ${
                        minSizeMb === opt.mb
                          ? "border-[#e5a93c]/45 bg-[#e5a93c]/16 text-[#f7d288]"
                          : "border-white/10 bg-white/[0.03] text-zinc-400 hover:text-zinc-200"
                      }`}
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 border-t border-white/[0.07] pt-3">
              <label className="inline-flex items-center gap-2 text-xs text-zinc-300 cursor-pointer">
                <input
                  type="checkbox"
                  checked={installersOnly}
                  onChange={(e) => setInstallersOnly(e.target.checked)}
                  className="h-4 w-4 rounded accent-[#e5a93c]"
                />
                <Package className="h-3.5 w-3.5 text-[#e5a93c]" />
                <span>Só instaladores e compactados (.exe, .msi, .zip, .rar, .7z, .iso)</span>
              </label>

              <div className="flex items-center gap-2">
                <button
                  onClick={handleSearchOldFiles}
                  disabled={scanningOldFiles || trashingOldFiles}
                  className="inline-flex items-center gap-1.5 rounded-lg border border-white/12 bg-white/[0.05] px-3.5 py-2 text-xs font-medium text-zinc-100 transition-colors hover:border-[#e5a93c]/40 hover:bg-white/[0.08] disabled:opacity-50 cursor-pointer"
                >
                  <FolderSearch className="h-3.5 w-3.5 text-[#e5a93c]" />
                  <span>
                    {scanningOldFiles ? "Buscando..." : "Buscar Arquivos Antigos"}
                  </span>
                </button>
                <button
                  onClick={() => setConfirmTrashOpen(true)}
                  disabled={
                    effectiveOldSelected.length === 0 ||
                    trashingOldFiles ||
                    scanningOldFiles
                  }
                  className="inline-flex items-center gap-1.5 rounded-lg bg-[#e5a93c] px-3.5 py-2 text-xs font-semibold text-zinc-950 transition-colors hover:bg-[#f2bd57] disabled:opacity-45 disabled:cursor-not-allowed cursor-pointer"
                >
                  <Trash2 className="h-3.5 w-3.5" />
                  <span>
                    {trashingOldFiles
                      ? "Movendo..."
                      : `Mover para a Lixeira (${effectiveOldSelected.length} • ${formatBytes(selectedOldBytes)})`}
                  </span>
                </button>
              </div>
            </div>
          </div>

          <div className="rounded-xl border border-emerald-500/25 bg-emerald-500/8 px-4 py-2.5 text-[11px] text-emerald-100/90">
            <strong>Modo Seguro:</strong> a análise usa a data de última modificação (mais confiável que último acesso no Windows) e os itens selecionados são enviados para a <strong>Lixeira do Windows</strong> — você pode restaurar qualquer arquivo se precisar.
          </div>

          {lastTrashReport && (
            <div className="rounded-xl border border-emerald-500/30 bg-emerald-500/10 p-4">
              <div className="flex items-center gap-2 text-sm font-semibold text-emerald-200">
                <CheckCircle2 className="h-4 w-4 text-emerald-400" />
                <span>
                  {lastTrashReport.moved_count} arquivo(s) enviado(s) para a Lixeira ({formatBytes(lastTrashReport.freed_bytes)})
                </span>
              </div>
              {lastTrashReport.failed.length > 0 && (
                <p className="mt-1 text-xs text-rose-200">
                  {lastTrashReport.failed.length} item(ns) não puderam ser movidos: {lastTrashReport.failed[0]}
                </p>
              )}
            </div>
          )}

          {!oldFilesResult ? (
            <div className="sett-panel flex flex-col items-center justify-center rounded-xl py-16 text-center px-6">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#e5a93c]/30 bg-[#e5a93c]/12 text-[#e5a93c]">
                <Clock className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-base font-semibold text-zinc-100">
                Encontre arquivos esquecidos
              </h2>
              <p className="mt-1 max-w-md text-xs text-zinc-400">
                Escolha as pastas e filtros acima e clique em <strong>Buscar Arquivos Antigos</strong> para listar instaladores, ZIPs e arquivos parados há bastante tempo.
              </p>
            </div>
          ) : oldFilesResult.files.length === 0 ? (
            <div className="sett-panel flex flex-col items-center justify-center rounded-xl py-14 text-center px-6">
              <CheckCircle2 className="h-8 w-8 text-emerald-400" />
              <p className="mt-3 text-sm font-medium text-zinc-200">
                Nenhum arquivo antigo encontrado com esses filtros
              </p>
              <p className="mt-1 text-xs text-zinc-500">
                Tente diminuir o tempo mínimo, o tamanho ou marcar mais pastas acima.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2 px-1 text-xs text-zinc-400">
                <label className="inline-flex items-center gap-2 cursor-pointer text-zinc-200">
                  <input
                    type="checkbox"
                    checked={allOldSelected}
                    onChange={toggleSelectAllOld}
                    className="h-4 w-4 rounded accent-[#e5a93c]"
                  />
                  <span>
                    {allOldSelected ? "Desmarcar todos" : "Selecionar todos"} (
                    {oldFilesResult.files.length} exibidos)
                  </span>
                </label>
                <span>
                  Total encontrado:{" "}
                  <strong className="text-zinc-100">
                    {oldFilesResult.total_count.toLocaleString("pt-BR")} arquivos
                  </strong>{" "}
                  •{" "}
                  <strong className="text-[#f2c66d]">
                    {formatBytes(oldFilesResult.total_bytes)}
                  </strong>
                  {oldFilesResult.truncated ? " (exibindo os 300 maiores)" : ""}
                </span>
              </div>

              <div className="space-y-2">
                {oldFilesResult.files.map((file) => {
                  const checked = selectedOldPaths.includes(file.path);
                  return (
                    <div
                      key={file.path}
                      className={`sett-panel sett-panel-hover flex items-center justify-between gap-3 rounded-xl px-4 py-3 ${
                        checked ? "border-[#e5a93c]/40 bg-[#e5a93c]/[0.06]" : ""
                      }`}
                    >
                      <label className="flex min-w-0 flex-1 items-start gap-3 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() => toggleOldPath(file.path)}
                          className="mt-1 h-4 w-4 shrink-0 rounded accent-[#e5a93c]"
                        />
                        <div className="min-w-0 flex-1">
                          <div className="flex flex-wrap items-center gap-2">
                            <span
                              className="truncate text-sm font-semibold text-zinc-100 max-w-[360px]"
                              title={file.name}
                            >
                              {file.name}
                            </span>
                            <span className="rounded-full border border-white/10 bg-white/[0.04] px-2 py-0.5 text-[10px] font-medium text-zinc-300">
                              {file.folder_label}
                            </span>
                            <span className="rounded-full border border-amber-500/30 bg-amber-500/10 px-2 py-0.5 text-[10px] font-medium text-amber-200">
                              há {file.days_since_modified} dias
                            </span>
                            {file.is_installer && (
                              <span className="rounded-full border border-[#e5a93c]/35 bg-[#e5a93c]/12 px-2 py-0.5 text-[10px] font-medium text-[#f2c66d]">
                                Instalador/Compactado
                              </span>
                            )}
                          </div>
                          <p
                            className="mt-0.5 truncate font-mono text-[10px] text-zinc-500"
                            title={file.path}
                          >
                            {file.relative_path}
                          </p>
                        </div>
                      </label>

                      <div className="flex shrink-0 items-center gap-3">
                        <div className="text-right">
                          <div className="text-sm font-semibold text-zinc-100">
                            {formatBytes(file.size_bytes)}
                          </div>
                        </div>
                        <button
                          type="button"
                          onClick={() => onRevealInExplorer(file.path)}
                          title="Abrir pasta no Explorador de Arquivos"
                          className="flex h-8 w-8 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-zinc-300 transition-colors hover:border-[#e5a93c]/40 hover:text-[#f2c66d] cursor-pointer"
                        >
                          <FolderOpen className="h-4 w-4" />
                        </button>
                      </div>
                    </div>
                  );
                })}
              </div>
            </div>
          )}
        </div>
      ) : (
        /* Sub-aba: Raio-X de Disco (Somente Leitura) */
        <div key="xray" className="animate-page-enter space-y-4">
          <div className="sett-panel rounded-xl p-4 flex flex-wrap items-center justify-between gap-3">
            <div className="flex flex-wrap items-center gap-2">
              <button
                onClick={() => onScanXray(null)}
                disabled={scanningXray}
                className="rounded-lg border border-[#e5a93c]/35 bg-[#e5a93c]/12 px-3 py-1.5 text-xs font-medium text-[#f7d288] hover:bg-[#e5a93c]/22 disabled:opacity-50 cursor-pointer"
              >
                Pasta do Usuário
              </button>
              {disks.map((d) => (
                <button
                  key={d.mount_point}
                  onClick={() => onScanXray(d.mount_point)}
                  disabled={scanningXray}
                  className="rounded-lg border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-200 hover:border-[#e5a93c]/40 disabled:opacity-50 cursor-pointer"
                >
                  Disco {d.mount_point}
                </button>
              ))}
              {xrayResult?.parent_path && (
                <button
                  onClick={() => onScanXray(xrayResult.parent_path)}
                  disabled={scanningXray}
                  className="inline-flex items-center gap-1 rounded-lg border border-white/12 bg-white/[0.04] px-3 py-1.5 text-xs font-medium text-zinc-300 hover:text-white disabled:opacity-50 cursor-pointer"
                >
                  <ArrowUp className="h-3.5 w-3.5" />
                  <span>Voltar nível</span>
                </button>
              )}
            </div>
            <span className="rounded-full border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-0.5 text-[10px] font-medium text-emerald-300">
              Somente leitura
            </span>
          </div>

          {scanningXray && (
            <div className="sett-panel rounded-xl py-14 text-center space-y-2">
              <HardDrive className="h-8 w-8 mx-auto text-[#e5a93c] animate-pulse" />
              <p className="text-sm font-medium text-zinc-200">
                Analisando tamanhos de pastas e arquivos...
              </p>
              <p className="text-xs text-zinc-500">
                Em discos inteiros isso pode levar alguns segundos.
              </p>
            </div>
          )}

          {!scanningXray && !xrayResult && (
            <div className="sett-panel flex flex-col items-center justify-center rounded-xl py-16 text-center px-6">
              <div className="flex h-12 w-12 items-center justify-center rounded-2xl border border-[#e5a93c]/30 bg-[#e5a93c]/12 text-[#e5a93c]">
                <HardDrive className="h-6 w-6" />
              </div>
              <h2 className="mt-4 text-base font-semibold text-zinc-100">
                Raio-X de Espaço em Disco
              </h2>
              <p className="mt-1 max-w-md text-xs text-zinc-400">
                Escolha <strong>Pasta do Usuário</strong> ou um dos seus discos acima para visualizar quais pastas e arquivos estão consumindo mais espaço (nenhum arquivo é apagado automaticamente).
              </p>
            </div>
          )}

          {!scanningXray && xrayResult && (
            <div className="space-y-4">
              <div className="grid gap-3 sm:grid-cols-3">
                <div className="sett-panel rounded-xl p-3.5">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                    Caminho analisado
                  </div>
                  <div
                    className="mt-1 truncate font-mono text-xs text-zinc-100"
                    title={xrayResult.scanned_path}
                  >
                    {xrayResult.scanned_path}
                  </div>
                </div>
                <div className="sett-panel rounded-xl p-3.5">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                    Total encontrado
                  </div>
                  <div className="mt-1 text-base font-semibold text-[#f2c66d]">
                    {formatBytes(xrayResult.total_scanned_bytes)}
                  </div>
                </div>
                <div className="sett-panel rounded-xl p-3.5">
                  <div className="text-[10px] uppercase tracking-wider text-zinc-500">
                    Arquivos lidos
                  </div>
                  <div className="mt-1 text-base font-semibold text-zinc-100">
                    {xrayResult.total_files.toLocaleString("pt-BR")}
                    {xrayResult.skipped_entries > 0 ? (
                      <span className="ml-1.5 text-[10px] font-normal text-zinc-500">
                        ({xrayResult.skipped_entries} restritos)
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              {/* Maiores pastas */}
              <div className="sett-panel rounded-xl p-4 space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Maiores Pastas (clique para entrar)
                </h3>
                <div className="space-y-2">
                  {xrayResult.top_folders.map((folder) => {
                    const isVirtual = folder.name === "(Arquivos soltos na raiz)";
                    return (
                      <div
                        key={folder.path + folder.name}
                        className="rounded-lg border border-white/[0.06] bg-black/25 p-2.5 flex items-center gap-3"
                      >
                        <button
                          type="button"
                          disabled={isVirtual}
                          onClick={() => onScanXray(folder.path)}
                          className="min-w-0 flex-1 text-left cursor-pointer disabled:cursor-default"
                        >
                          <div className="flex items-center justify-between gap-2 text-xs">
                            <span className="inline-flex items-center gap-1.5 truncate font-semibold text-zinc-100">
                              <Folder className="h-3.5 w-3.5 shrink-0 text-[#e5a93c]" />
                              <span className="truncate">{folder.name}</span>
                            </span>
                            <span className="shrink-0 font-mono text-zinc-200">
                              {formatBytes(folder.size_bytes)}{" "}
                              <span className="text-zinc-500">
                                ({folder.share_percent.toFixed(1)}%)
                              </span>
                            </span>
                          </div>
                          <div className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-white/10">
                            <div
                              className="h-full rounded-full bg-gradient-to-r from-[#e5a93c] to-[#c9384a]"
                              style={{ width: `${Math.max(2, Math.min(100, folder.share_percent))}%` }}
                            />
                          </div>
                        </button>
                        <button
                          type="button"
                          onClick={() => onOpenPathInExplorer(folder.path)}
                          title="Abrir pasta no Explorador"
                          className="flex h-8 w-8 shrink-0 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-zinc-300 hover:border-[#e5a93c]/40 hover:text-[#f2c66d] cursor-pointer"
                        >
                          <FolderOpen className="h-4 w-4" />
                        </button>
                      </div>
                    );
                  })}
                </div>
              </div>

              {/* Maiores arquivos */}
              <div className="sett-panel rounded-xl p-4 space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-zinc-400">
                  Top 20 Maiores Arquivos
                </h3>
                <div className="space-y-1.5">
                  {xrayResult.top_files.map((file) => (
                    <div
                      key={file.path}
                      className="flex items-center justify-between gap-3 rounded-lg border border-white/[0.05] bg-black/20 px-3 py-2 text-xs"
                    >
                      <div className="min-w-0 flex-1">
                        <div className="flex items-center gap-1.5 font-medium text-zinc-100 truncate">
                          <File className="h-3.5 w-3.5 shrink-0 text-zinc-400" />
                          <span className="truncate">{file.name}</span>
                        </div>
                        <div
                          className="truncate font-mono text-[10px] text-zinc-500"
                          title={file.path}
                        >
                          {file.parent_dir}
                        </div>
                      </div>
                      <div className="flex shrink-0 items-center gap-2.5">
                        <span className="font-mono font-semibold text-zinc-200">
                          {formatBytes(file.size_bytes)}
                        </span>
                        <button
                          type="button"
                          onClick={() => onOpenPathInExplorer(file.path)}
                          title="Mostrar arquivo no Explorador"
                          className="flex h-7 w-7 items-center justify-center rounded-lg border border-white/10 bg-white/[0.04] text-zinc-300 hover:border-[#e5a93c]/40 hover:text-[#f2c66d] cursor-pointer"
                        >
                          <FolderOpen className="h-3.5 w-3.5" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>
              </div>
            </div>
          )}
        </div>
      )}

      {/* Modal de confirmação: Temporários & Caches */}
      {confirmOpen && (
        <div className="animate-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
          <div className="animate-modal-pop w-full max-w-md rounded-2xl border border-white/12 bg-[#14141c] p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#e5a93c]/35 bg-[#e5a93c]/15 text-[#e5a93c]">
                <AlertTriangle className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-zinc-50">
                  Confirmar limpeza segura
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                  O SettUp vai limpar{" "}
                  <strong className="text-zinc-100">
                    {effectiveSelected.length} categoria(s)
                  </strong>{" "}
                  ({selectedFiles.toLocaleString("pt-BR")} itens, até{" "}
                  <strong className="text-[#e5a93c]">
                    {formatBytes(selectedBytes)}
                  </strong>
                  ). Arquivos abertos em uso serão pulados automaticamente.
                </p>
                {effectiveSelected.some((c) => c.id === "recycle_bin") && (
                  <p className="mt-2 rounded-lg border border-[#c9384a]/35 bg-[#c9384a]/12 px-2.5 py-1.5 text-[11px] text-rose-200">
                    A Lixeira foi selecionada: os arquivos dentro dela serão removidos permanentemente.
                  </p>
                )}
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setConfirmOpen(false)}
                className="rounded-lg border border-white/12 bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={handleConfirmClean}
                className="rounded-lg bg-[#e5a93c] px-4 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-[#f2bd57] cursor-pointer"
              >
                Confirmar e Limpar
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Modal de confirmação: Mover arquivos antigos para a Lixeira */}
      {confirmTrashOpen && (
        <div className="animate-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-black/65 p-4 backdrop-blur-sm">
          <div className="animate-modal-pop w-full max-w-md rounded-2xl border border-white/12 bg-[#14141c] p-5 shadow-2xl">
            <div className="flex items-start gap-3">
              <div className="flex h-9 w-9 shrink-0 items-center justify-center rounded-xl border border-[#e5a93c]/35 bg-[#e5a93c]/15 text-[#e5a93c]">
                <Trash2 className="h-5 w-5" />
              </div>
              <div>
                <h3 className="text-base font-semibold text-zinc-50">
                  Mover para a Lixeira
                </h3>
                <p className="mt-1 text-xs leading-relaxed text-zinc-400">
                  O SettUp vai enviar{" "}
                  <strong className="text-zinc-100">
                    {effectiveOldSelected.length} arquivo(s)
                  </strong>{" "}
                  (
                  <strong className="text-[#e5a93c]">
                    {formatBytes(selectedOldBytes)}
                  </strong>
                  ) para a <strong>Lixeira do Windows</strong>.
                </p>
                <p className="mt-2 rounded-lg border border-emerald-500/30 bg-emerald-500/10 px-2.5 py-1.5 text-[11px] text-emerald-200">
                  Nada será apagado permanentemente agora. Se sentir falta de algum arquivo, basta restaurá-lo pela Lixeira.
                </p>
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                onClick={() => setConfirmTrashOpen(false)}
                className="rounded-lg border border-white/12 bg-white/[0.04] px-3.5 py-1.5 text-xs font-medium text-zinc-200 hover:bg-white/[0.08] cursor-pointer"
              >
                Cancelar
              </button>
              <button
                onClick={() => void handleConfirmTrashOld()}
                className="rounded-lg bg-[#e5a93c] px-4 py-1.5 text-xs font-semibold text-zinc-950 hover:bg-[#f2bd57] cursor-pointer"
              >
                Mover para a Lixeira
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}
