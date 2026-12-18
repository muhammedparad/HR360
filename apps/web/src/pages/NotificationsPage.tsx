import { useEffect, useState } from "react";
import {
  EmptyState,
  ErrorState,
  HairlineProgressBar,
  StatusPill,
  TableSkeleton,
  useDelayedSkeleton,
} from "@hr360/ui";
import { Bell } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { TRANSLATIONS, type Locale } from "../i18n/translations";

interface NotificationRow {
  id: string;
  category: string;
  title: string;
  title_ar: string | null;
  body: string;
  is_read: boolean;
  created_at: string;
}

export function NotificationsPage({ locale }: { locale: Locale }) {
  const t = TRANSLATIONS[locale];
  const { apiFetch } = useAuth();
  const { showToast } = useToast();
  const [items, setItems] = useState<NotificationRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const showSkeleton = useDelayedSkeleton(loading && items.length === 0);

  async function load(isInitial = false) {
    setErrorMsg(null);
    if (isInitial) setLoading(true);
    else setSyncing(true);
    try {
      const res = await apiFetch("/api/notifications");
      if (!res.ok) {
        setErrorMsg("Could not load your notifications. Please try again.");
        return;
      }
      const json = (await res.json()) as { notifications: NotificationRow[] };
      setItems(json.notifications ?? []);
    } catch {
      setErrorMsg("Network error while loading notifications.");
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }

  useEffect(() => {
    void load(true);
  }, []);

  async function markRead(notificationId: string) {
    const previous = items;
    setItems((curr) =>
      curr.map((n) => (n.id === notificationId ? { ...n, is_read: true } : n))
    );
    try {
      const res = await apiFetch("/api/notifications", {
        method: "PATCH",
        body: JSON.stringify({ notificationId }),
      });
      if (!res.ok) {
        setItems(previous);
        showToast({
          message: "Could not mark notification as read.",
          tone: "error",
        });
        return;
      }
      showToast({ message: "Notification marked as read", tone: "success" });
    } catch {
      setItems(previous);
      showToast({
        message: "Connection lost. Notification status restored.",
        tone: "error",
      });
    }
  }

  const isAr = locale === "ar";

  return (
    <div className="space-y-5">
      <HairlineProgressBar active={syncing} />

      <div className="flex items-start gap-3.5">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
          <Bell className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
            {t.navNotifications}
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {isAr
              ? "تنبيهات طلبات الإجازة والمستندات والرواتب."
              : "Stay updated on leave approvals, document expiries, and payroll alerts."}
          </p>
        </div>
      </div>

      {errorMsg ? (
        <ErrorState message={errorMsg} onRetry={() => void load(items.length === 0)} />
      ) : null}

      <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-xs">
        {showSkeleton ? (
          <TableSkeleton rows={4} withAvatar={false} />
        ) : !loading && items.length === 0 && !errorMsg ? (
          <EmptyState
            icon={<Bell size={20} />}
            title={isAr ? "لا توجد إشعارات جديدة" : "You're all caught up"}
            description={
              isAr
                ? "ستظهر التنبيهات الجديدة هنا."
                : "New alerts for leave approvals, document expiries, and payroll updates will appear here."
            }
          />
        ) : (
          <ul className="divide-y divide-slate-100 text-sm">
            {items.map((n) => (
              <li
                key={n.id}
                className="flex flex-wrap items-center justify-between gap-3 py-3.5"
              >
                <div className="flex min-w-0 flex-1 items-start gap-3">
                  <span
                    className={`mt-1.5 h-2 w-2 shrink-0 rounded-full ${
                      n.is_read ? "bg-slate-200" : "bg-orange-500"
                    }`}
                  />
                  <div className="min-w-0 flex-1">
                    <p
                      className="truncate font-semibold text-slate-900"
                      title={isAr && n.title_ar ? n.title_ar : n.title}
                    >
                      {isAr && n.title_ar ? n.title_ar : n.title}
                    </p>
                    <p className="mt-0.5 text-xs text-slate-500">{n.body}</p>
                  </div>
                </div>
                <div className="flex items-center gap-2.5">
                  <StatusPill
                    label={n.is_read ? (isAr ? "مقروء" : "Read") : isAr ? "جديد" : "Unread"}
                    tone={n.is_read ? "neutral" : "warning"}
                  />
                  {!n.is_read ? (
                    <button
                      type="button"
                      onClick={() => void markRead(n.id)}
                      className="btn-ghost"
                      style={{ minHeight: 34, padding: "0 12px", fontSize: 12 }}
                    >
                      {isAr ? "تحديد كمقروء" : "Mark Read"}
                    </button>
                  ) : null}
                </div>
              </li>
            ))}
          </ul>
        )}
      </div>
    </div>
  );
}
