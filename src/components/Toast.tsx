import { CheckCircle2, AlertTriangle, Info, Undo2, X } from "lucide-react";

export type ToastKind = "success" | "error" | "info";

export interface ToastItem {
  id: number;
  kind: ToastKind;
  message: string;
  actionLabel?: string;
  onAction?: () => void;
}

interface ToastContainerProps {
  toasts: ToastItem[];
  onDismiss: (id: number) => void;
}

export function ToastContainer({ toasts, onDismiss }: ToastContainerProps) {
  if (toasts.length === 0) return null;

  return (
    <div className="fixed bottom-4 right-4 z-50 flex flex-col gap-2 max-w-md pointer-events-none">
      {toasts.map((toast) => {
        const isSuccess = toast.kind === "success";
        const isError = toast.kind === "error";
        return (
          <div
            key={toast.id}
            role={isError ? "alert" : "status"}
            className={`animate-toast-in pointer-events-auto flex items-start gap-2.5 rounded-xl border px-3.5 py-2.5 text-xs shadow-2xl backdrop-blur-xl ${
              isSuccess
                ? "bg-[#111d16]/92 border-emerald-500/35 text-emerald-100"
                : isError
                  ? "bg-[#231217]/94 border-[#c9384a]/45 text-rose-100"
                  : "bg-[#1b1914]/92 border-[#e5a93c]/40 text-amber-100"
            }`}
          >
            {isSuccess ? (
              <CheckCircle2 className="h-4 w-4 shrink-0 text-emerald-400 mt-0.5" />
            ) : isError ? (
              <AlertTriangle className="h-4 w-4 shrink-0 text-[#e45b6b] mt-0.5" />
            ) : (
              <Info className="h-4 w-4 shrink-0 text-[#e5a93c] mt-0.5" />
            )}
            <span className="flex-1 leading-relaxed">{toast.message}</span>
            {toast.actionLabel && toast.onAction && (
              <button
                type="button"
                onClick={() => {
                  onDismiss(toast.id);
                  toast.onAction?.();
                }}
                className="inline-flex shrink-0 items-center gap-1 rounded-md border border-white/20 bg-white/10 px-2 py-0.5 text-[11px] font-semibold text-white hover:bg-white/20 cursor-pointer"
              >
                <Undo2 className="h-3 w-3" />
                <span>{toast.actionLabel}</span>
              </button>
            )}
            <button
              type="button"
              onClick={() => onDismiss(toast.id)}
              className="opacity-60 hover:opacity-100 transition-opacity cursor-pointer"
              aria-label="Fechar notificação"
            >
              <X className="h-3.5 w-3.5" />
            </button>
          </div>
        );
      })}
    </div>
  );
}
