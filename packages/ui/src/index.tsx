import React, { useEffect, useRef, useState } from "react";

export interface CardProps {
  title: string;
  subtitle?: string;
  children: React.ReactNode;
  className?: string;
}

export function Card({ title, subtitle, children, className = "" }: CardProps) {
  return (
    <section className={`panel ${className}`}>
      <div className="panel-heading">
        <div>
          <h2>{title}</h2>
          {subtitle ? <p>{subtitle}</p> : null}
        </div>
      </div>
      <div>{children}</div>
    </section>
  );
}

export type StatusTone = "healthy" | "warning" | "error" | "neutral";

const TONE_CLASSES: Record<StatusTone, string> = {
  healthy: "badge green",
  warning: "badge amber",
  error: "badge rose",
  neutral: "badge",
};

export function StatusPill({
  label,
  tone = "neutral",
}: {
  label: string;
  tone?: StatusTone;
}) {
  return <span className={TONE_CLASSES[tone]}>{label}</span>;
}

/**
 * Delays showing a skeleton by 180ms (prevents flash on fast loads)
 * and holds it for at least 300ms once visible (prevents strobing).
 */
export function useDelayedSkeleton(
  loading: boolean,
  delayMs = 180,
  minHoldMs = 300
): boolean {
  const [visible, setVisible] = useState(false);
  const shownAtRef = useRef<number | null>(null);

  useEffect(() => {
    if (loading) {
      const timer = setTimeout(() => {
        shownAtRef.current = Date.now();
        setVisible(true);
      }, delayMs);
      return () => clearTimeout(timer);
    }

    if (!visible) return;
    const elapsed = shownAtRef.current ? Date.now() - shownAtRef.current : minHoldMs;
    const remaining = Math.max(0, minHoldMs - elapsed);
    const timer = setTimeout(() => {
      shownAtRef.current = null;
      setVisible(false);
    }, remaining);
    return () => clearTimeout(timer);
  }, [loading, delayMs, minHoldMs, visible]);

  return visible;
}

const NAME_WIDTHS = ["45%", "68%", "54%", "61%", "50%"];

export function TableSkeleton({
  rows = 5,
  withAvatar = true,
}: {
  rows?: number;
  withAvatar?: boolean;
}) {
  return (
    <div className="space-y-3 py-2" aria-busy="true" aria-label="Loading rows">
      {Array.from({ length: rows }).map((_, i) => (
        <div
          key={i}
          className="flex items-center justify-between gap-4 py-2"
          style={{ minHeight: "44px" }}
        >
          <div className="flex flex-1 items-center gap-3">
            {withAvatar ? (
              <div
                className="hr-skeleton shrink-0"
                style={{ width: 32, height: 32, borderRadius: "9999px" }}
              />
            ) : null}
            <div
              className="hr-skeleton"
              style={{
                height: 14,
                width: NAME_WIDTHS[i % NAME_WIDTHS.length],
              }}
            />
          </div>
          <div className="hr-skeleton" style={{ height: 14, width: "16%" }} />
          <div className="hr-skeleton" style={{ height: 22, width: "12%" }} />
        </div>
      ))}
    </div>
  );
}

export function HairlineProgressBar({ active }: { active: boolean }) {
  if (!active) return null;
  return <div className="hr-progress-bar" role="progressbar" aria-label="Syncing" />;
}

export interface ActionButtonProps
  extends React.ButtonHTMLAttributes<HTMLButtonElement> {
  variant?: "primary" | "ghost" | "danger";
  loading?: boolean;
  loadingText?: string;
  disabledReason?: string;
}

export function ActionButton({
  variant = "primary",
  loading = false,
  loadingText = "Saving...",
  disabled,
  disabledReason,
  children,
  className = "",
  style,
  type = "button",
  ...rest
}: ActionButtonProps) {
  const isDisabled = Boolean(disabled || loading);
  const variantClass =
    variant === "danger"
      ? "btn-danger"
      : variant === "ghost"
        ? "btn-ghost"
        : "btn-primary";

  return (
    <button
      type={type}
      disabled={isDisabled}
      aria-busy={loading}
      title={isDisabled && disabledReason ? disabledReason : rest.title}
      className={`${variantClass} hr-action-btn ${className}`.trim()}
      style={{ minWidth: "120px", justifyContent: "center", ...style }}
      {...rest}
    >
      {loading ? (
        <span className="inline-flex items-center gap-2">
          <span className="hr-spinner" aria-hidden="true" />
          <span>{loadingText}</span>
        </span>
      ) : (
        children
      )}
    </button>
  );
}

export function CardGridSkeleton({ cards = 3 }: { cards?: number }) {
  return (
    <div className="grid gap-4 md:grid-cols-3" aria-busy="true" aria-label="Loading cards">
      {Array.from({ length: cards }).map((_, i) => (
        <div
          key={i}
          className="rounded-2xl bg-white p-5"
          style={{ border: "1px solid rgba(15,23,42,0.06)" }}
        >
          <div className="hr-skeleton mb-3" style={{ height: 12, width: "42%" }} />
          <div className="hr-skeleton mb-2" style={{ height: 26, width: "58%" }} />
          <div className="hr-skeleton" style={{ height: 12, width: "74%" }} />
        </div>
      ))}
    </div>
  );
}

export function ProgressBar({
  value,
  label,
}: {
  value?: number | null;
  label?: string;
}) {
  const determinate = typeof value === "number" && Number.isFinite(value);
  const pct = determinate ? Math.max(0, Math.min(100, Math.round(value))) : 0;

  return (
    <div className="space-y-1.5">
      {label || determinate ? (
        <div className="flex items-center justify-between text-xs text-slate-600">
          <span>{label ?? "Working..."}</span>
          {determinate ? <span className="hr-num font-medium">{pct}%</span> : null}
        </div>
      ) : null}
      <div
        className="h-2 w-full overflow-hidden rounded-full bg-slate-200/80"
        role="progressbar"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={determinate ? pct : undefined}
      >
        {determinate ? (
          <div
            className="h-full rounded-full bg-orange-500 transition-[width] duration-200"
            style={{ width: `${pct}%` }}
          />
        ) : (
          <div className="hr-progress-indeterminate h-full w-2/5 rounded-full bg-orange-500" />
        )}
      </div>
    </div>
  );
}

export function EmptyState({
  title,
  description,
  actionLabel,
  onAction,
  icon,
}: {
  title: string;
  description: string;
  actionLabel?: string;
  onAction?: () => void;
  icon?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center rounded-2xl border border-dashed border-slate-200 bg-slate-50/70 px-6 py-10 text-center">
      {icon ? (
        <div className="mb-3 flex h-11 w-11 items-center justify-center rounded-full bg-orange-50 text-orange-600">
          {icon}
        </div>
      ) : null}
      <h3 className="text-sm font-semibold text-slate-900">{title}</h3>
      <p className="mt-1 max-w-md text-xs leading-relaxed text-slate-500">
        {description}
      </p>
      {actionLabel && onAction ? (
        <button
          type="button"
          onClick={onAction}
          className="btn-ghost mt-4"
        >
          {actionLabel}
        </button>
      ) : null}
    </div>
  );
}

export function ErrorState({
  title = "Unable to load data",
  message,
  onRetry,
}: {
  title?: string;
  message: string;
  onRetry?: () => void;
}) {
  return (
    <div
      role="alert"
      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl border border-rose-200 bg-rose-50/80 px-4 py-3.5 text-sm text-rose-900"
    >
      <div>
        <p className="font-semibold">{title}</p>
        <p className="mt-0.5 text-xs text-rose-700">{message}</p>
      </div>
      {onRetry ? (
        <button type="button" onClick={onRetry} className="btn-ghost">
          Retry
        </button>
      ) : null}
    </div>
  );
}

export function Banner({
  tone = "warning",
  title,
  message,
  action,
}: {
  tone?: "warning" | "error" | "info";
  title?: string;
  message: string;
  action?: React.ReactNode;
}) {
  const styles =
    tone === "error"
      ? "border-rose-200 bg-rose-50 text-rose-900"
      : tone === "info"
        ? "border-sky-200 bg-sky-50 text-sky-900"
        : "border-amber-200 bg-amber-50 text-amber-900";

  return (
    <div
      role={tone === "error" ? "alert" : "status"}
      className={`flex flex-wrap items-center justify-between gap-3 rounded-2xl border px-4 py-2.5 text-xs ${styles}`}
    >
      <div className="flex flex-wrap items-center gap-2">
        {title ? <span className="font-semibold">{title}</span> : null}
        <span>{message}</span>
      </div>
      {action ? <div>{action}</div> : null}
    </div>
  );
}

export function ConfirmDialog({
  open,
  title,
  description,
  confirmLabel,
  cancelLabel = "Cancel",
  tone = "danger",
  loading = false,
  onConfirm,
  onCancel,
}: {
  open: boolean;
  title: string;
  description: string;
  confirmLabel: string;
  cancelLabel?: string;
  tone?: "danger" | "primary";
  loading?: boolean;
  onConfirm: () => void;
  onCancel: () => void;
}) {
  useEffect(() => {
    if (!open) return;
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape" && !loading) onCancel();
    }
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [open, loading, onCancel]);

  if (!open) return null;

  return (
    <div
      className="hr-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/40 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="hr-confirm-title"
      onClick={() => {
        if (!loading) onCancel();
      }}
    >
      <div
        className="hr-modal-panel w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
        onClick={(e) => e.stopPropagation()}
      >
        <h3 id="hr-confirm-title" className="text-base font-semibold text-slate-900">
          {title}
        </h3>
        <p className="mt-2 text-sm leading-relaxed text-slate-600">
          {description}
        </p>
        <div className="mt-6 flex items-center justify-end gap-2.5">
          <button
            type="button"
            disabled={loading}
            onClick={onCancel}
            className="btn-ghost"
          >
            {cancelLabel}
          </button>
          <ActionButton
            type="button"
            variant={tone === "danger" ? "danger" : "primary"}
            loading={loading}
            loadingText="Processing..."
            onClick={onConfirm}
          >
            {confirmLabel}
          </ActionButton>
        </div>
      </div>
    </div>
  );
}

export function Avatar({
  name,
  src,
}: {
  name: string;
  src?: string | null;
}) {
  const [loaded, setLoaded] = useState(false);
  const initials = name
    .trim()
    .split(/\s+/)
    .slice(0, 2)
    .map((p) => p[0]?.toUpperCase() ?? "")
    .join("") || "HR";

  return (
    <span className="relative inline-flex h-8 w-8 shrink-0 items-center justify-center overflow-hidden rounded-full bg-orange-100 text-xs font-semibold text-orange-700">
      <span>{initials}</span>
      {src ? (
        <img
          src={src}
          alt={name}
          onLoad={() => setLoaded(true)}
          className={`absolute inset-0 h-full w-full object-cover transition-opacity duration-150 ${
            loaded ? "opacity-100" : "opacity-0"
          }`}
        />
      ) : null}
    </span>
  );
}

export function AnimatedNumber({
  value,
  durationMs = 450,
}: {
  value: number;
  durationMs?: number;
}) {
  const [display, setDisplay] = useState(value);
  const prevRef = useRef(value);

  useEffect(() => {
    const prefersReduced =
      typeof window !== "undefined" &&
      window.matchMedia?.("(prefers-reduced-motion: reduce)").matches;
    if (prefersReduced) {
      prevRef.current = value;
      setDisplay(value);
      return;
    }

    const from = prevRef.current;
    const to = value;
    prevRef.current = value;
    if (from === to) return;

    let rafId = 0;
    const start = performance.now();
    const tick = (now: number) => {
      const progress = Math.min(1, (now - start) / durationMs);
      const eased = 1 - Math.pow(1 - progress, 3);
      setDisplay(Math.round(from + (to - from) * eased));
      if (progress < 1) {
        rafId = requestAnimationFrame(tick);
      }
    };
    rafId = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(rafId);
  }, [value, durationMs]);

  return <span className="hr-num">{display}</span>;
}

export function ScrollProgressBar() {
  const [ratio, setRatio] = useState(0);

  useEffect(() => {
    const update = () => {
      const doc = document.documentElement;
      const maxScroll = doc.scrollHeight - window.innerHeight;
      setRatio(maxScroll > 0 ? Math.min(1, Math.max(0, window.scrollY / maxScroll)) : 0);
    };
    update();
    window.addEventListener("scroll", update, { passive: true });
    return () => window.removeEventListener("scroll", update);
  }, []);

  if (ratio <= 0) return null;

  return (
    <div
      className="hr-scroll-progress"
      style={{ transform: `scaleX(${ratio})` }}
      aria-hidden="true"
    />
  );
}

export function CheckmarkDraw({ size = 16 }: { size?: number }) {
  return (
    <svg
      width={size}
      height={size}
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={2.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="hr-check-draw"
      aria-hidden="true"
    >
      <path d="M5 13l4 4L19 7" />
    </svg>
  );
}

export function InlineSpinner({
  size = 14,
  label,
}: {
  size?: number;
  label?: string;
}) {
  return (
    <span className="inline-flex items-center gap-2">
      <span
        className="hr-spinner"
        style={{ width: size, height: size }}
        aria-hidden="true"
      />
      {label ? <span>{label}</span> : null}
    </span>
  );
}

export const LoadingButton = ActionButton;

export function LoadingOverlay({
  visible,
  label = "Processing...",
}: {
  visible: boolean;
  label?: string;
}) {
  if (!visible) return null;
  return (
    <div
      className="hr-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/25 backdrop-blur-xs"
      role="status"
      aria-live="polite"
    >
      <div className="hr-modal-panel flex items-center gap-3 rounded-2xl bg-white px-5 py-3.5 text-sm font-semibold text-slate-800 shadow-lg">
        <InlineSpinner size={16} label={label} />
      </div>
    </div>
  );
}

export function useAsyncAction<T extends unknown[], R>(
  fn: (...args: T) => Promise<R>
): [(...args: T) => Promise<R>, boolean] {
  const [pending, setPending] = useState(false);
  const run = async (...args: T): Promise<R> => {
    setPending(true);
    try {
      return await fn(...args);
    } finally {
      setPending(false);
    }
  };
  return [run, pending];
}
