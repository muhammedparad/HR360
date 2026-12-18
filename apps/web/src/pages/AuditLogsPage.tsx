import { useEffect, useState } from "react";
import {
  Card,
  EmptyState,
  ErrorState,
  HairlineProgressBar,
  TableSkeleton,
  useDelayedSkeleton,
} from "@hr360/ui";
import { ScrollText } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { TRANSLATIONS, type Locale } from "../i18n/translations";

interface AuditLogRow {
  id: string;
  actor_user_id: string | null;
  action: string;
  resource_type: string;
  resource_id: string | null;
  metadata: Record<string, unknown>;
  created_at: string;
}

export function AuditLogsPage({ locale }: { locale: Locale }) {
  const t = TRANSLATIONS[locale];
  const { apiFetch, hasAnyRole } = useAuth();
  const [logs, setLogs] = useState<AuditLogRow[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const showSkeleton = useDelayedSkeleton(loading && logs.length === 0);

  async function load(isInitial = false) {
    setErrorMsg(null);
    if (isInitial) setLoading(true);
    else setSyncing(true);
    try {
      const res = await apiFetch("/api/audit-logs");
      if (!res.ok) {
        setErrorMsg("Could not load audit logs. Please try again.");
        return;
      }
      const json = (await res.json()) as { logs: AuditLogRow[] };
      setLogs(json.logs ?? []);
    } catch {
      setErrorMsg("Network error while loading audit logs.");
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }

  useEffect(() => {
    void load(true);
  }, []);

  if (!hasAnyRole(["hr_manager", "support_observer"])) {
    return (
      <Card title={t.navAuditLogs}>
        <p className="text-sm text-rose-600">{t.unauthorized}</p>
      </Card>
    );
  }

  return (
    <Card title={t.navAuditLogs} subtitle="Immutable trail of sensitive HR and admin actions">
      <HairlineProgressBar active={syncing} />
      {errorMsg ? (
        <div className="mb-4">
          <ErrorState message={errorMsg} onRetry={() => void load(logs.length === 0)} />
        </div>
      ) : null}

      {showSkeleton ? (
        <TableSkeleton rows={5} withAvatar={false} />
      ) : !loading && logs.length === 0 && !errorMsg ? (
        <EmptyState
          icon={<ScrollText size={20} />}
          title="No audit events recorded yet"
          description="Sensitive HR, payroll, account, and support actions will be logged here."
        />
      ) : (
        <div className="table-scroll">
          <table className="w-full text-start">
            <thead>
              <tr>
                <th>Timestamp</th>
                <th>Action</th>
                <th>Resource</th>
                <th>Metadata</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-slate-100">
              {logs.map((l) => (
                <tr key={l.id} className="hr-row">
                  <td className="hr-num font-mono">
                    {new Date(l.created_at).toLocaleString()}
                  </td>
                  <td className="font-semibold text-slate-900">{l.action}</td>
                  <td>{l.resource_type}</td>
                  <td className="max-w-[280px] truncate font-mono text-slate-600" title={JSON.stringify(l.metadata)}>
                    {JSON.stringify(l.metadata)}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}
    </Card>
  );
}
