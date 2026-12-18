import React, { createContext, useCallback, useContext, useRef, useState } from "react";
import { CheckmarkDraw } from "@hr360/ui";
import { AlertCircle, AlertTriangle, Info, X } from "lucide-react";

export interface ToastItem {
  id: string;
  message: string;
  tone?: "success" | "error" | "warning" | "info";
  undoLabel?: string;
  onUndo?: () => void | Promise<void>;
}

interface ToastContextValue {
  showToast: (toast: Omit<ToastItem, "id">) => void;
  dismissToast: (id: string) => void;
  isDirty: boolean;
  setDirty: (dirty: boolean) => void;
}

const ToastContext = createContext<ToastContextValue | null>(null);

export function ToastProvider({ children }: { children: React.ReactNode }) {
  const [toasts, setToasts] = useState<ToastItem[]>([]);
  const [isDirty, setDirty] = useState(false);
  const recentRef = useRef<{ message: string; at: number } | null>(null);

  const dismissToast = useCallback((id: string) => {
    setToasts((prev) => prev.filter((t) => t.id !== id));
  }, []);

  const showToast = useCallback(
    (toast: Omit<ToastItem, "id">) => {
      const now = Date.now();
      if (
        recentRef.current &&
        recentRef.current.message === toast.message &&
        now - recentRef.current.at < 1500
      ) {
        return;
      }
      recentRef.current = { message: toast.message, at: now };

      const id = `${now}-${Math.random().toString(36).slice(2, 7)}`;
      setToasts((prev) => [...prev.slice(-3), { ...toast, id }]);
      const durationMs =
        toast.tone === "error" || toast.tone === "warning" ? 7000 : 4500;
      window.setTimeout(() => {
        dismissToast(id);
      }, durationMs);
    },
    [dismissToast]
  );

  return (
    <ToastContext.Provider value={{ showToast, dismissToast, isDirty, setDirty }}>
      {children}
      <div
        aria-live="polite"
        className="pointer-events-none fixed bottom-5 left-5 z-50 flex max-w-sm flex-col gap-2"
      >
        {toasts.map((toast) => {
          const toneStyle =
            toast.tone === "error"
              ? "border-rose-300 bg-rose-950 text-white"
              : toast.tone === "warning"
                ? "border-amber-300 bg-amber-950 text-amber-50"
                : toast.tone === "info"
                  ? "border-slate-700 bg-slate-900 text-white"
                  : "border-emerald-700/40 bg-slate-900 text-white";
          return (
            <div
              key={toast.id}
              className={`hr-toast-enter pointer-events-auto flex items-center justify-between gap-3 rounded-2xl border px-4 py-3 text-sm font-medium shadow-lg ${toneStyle}`}
            >
              <span className="inline-flex items-center gap-2.5">
                {toast.tone === "error" ? (
                  <AlertCircle size={16} className="shrink-0 text-rose-300" />
                ) : toast.tone === "warning" ? (
                  <AlertTriangle size={16} className="shrink-0 text-amber-300" />
                ) : toast.tone === "info" ? (
                  <Info size={16} className="shrink-0 text-sky-300" />
                ) : (
                  <span className="shrink-0 text-emerald-400">
                    <CheckmarkDraw size={16} />
                  </span>
                )}
                <span>{toast.message}</span>
              </span>
              <div className="flex items-center gap-2">
                {toast.onUndo ? (
                  <button
                    type="button"
                    onClick={() => {
                      void toast.onUndo?.();
                      dismissToast(toast.id);
                    }}
                    className="rounded-lg bg-white/15 px-2.5 py-1 text-xs font-semibold text-orange-300 hover:bg-white/25"
                  >
                    {toast.undoLabel ?? "Undo"}
                  </button>
                ) : null}
                <button
                  type="button"
                  aria-label="Dismiss notification"
                  onClick={() => dismissToast(toast.id)}
                  className="rounded-md p-0.5 text-white/70 hover:text-white"
                >
                  <X size={14} />
                </button>
              </div>
            </div>
          );
        })}
      </div>
    </ToastContext.Provider>
  );
}

export function useToast() {
  const ctx = useContext(ToastContext);
  if (!ctx) {
    throw new Error("useToast must be used inside ToastProvider");
  }
  return ctx;
}
