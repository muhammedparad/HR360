import React, { useEffect, useMemo, useState } from "react";
import { ActionButton, Avatar, StatusPill } from "@hr360/ui";
import { Mail, Send, X } from "lucide-react";
import { Select } from "./Select";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import type { Locale } from "../i18n/translations";

interface InviteItem {
  id: string;
  employee_code: string;
  full_name: string;
  targetEmail: string | null;
  invitationStatus: string;
  lastError: string | null;
}

export function InvitationCentreModal({
  open,
  locale,
  onClose,
}: {
  open: boolean;
  locale: Locale;
  onClose: () => void;
}) {
  const isAr = locale === "ar";
  const { apiFetch } = useAuth();
  const { showToast } = useToast();
  const [items, setItems] = useState<InviteItem[]>([]);
  const [filter, setFilter] = useState("eligible");
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [sending, setSending] = useState(false);

  async function loadInvitations() {
    const res = await apiFetch("/api/employees/invitations");
    if (res.ok) {
      const json = (await res.json()) as { employees: InviteItem[] };
      setItems(json.employees ?? []);
    }
  }

  useEffect(() => {
    if (open) void loadInvitations();
  }, [open]);

  const filtered = useMemo(() => {
    return items.filter((i) => {
      if (filter === "eligible") {
        return i.invitationStatus !== "activated" && Boolean(i.targetEmail);
      }
      if (filter === "all") return true;
      return i.invitationStatus === filter;
    });
  }, [items, filter]);

  if (!open) return null;

  function toggleAll() {
    if (selected.size === filtered.length) {
      setSelected(new Set());
    } else {
      setSelected(new Set(filtered.filter((f) => Boolean(f.targetEmail)).map((f) => f.id)));
    }
  }

  async function sendBulk(resend = false) {
    if (selected.size === 0) return;
    setSending(true);
    try {
      const res = await apiFetch("/api/employees/invitations", {
        method: "POST",
        body: JSON.stringify({ employeeIds: Array.from(selected), resend }),
      });
      if (!res.ok) {
        showToast({ message: "Failed to queue invitations", tone: "error" });
        return;
      }
      showToast({
        message: `Queued ${selected.size} individual invitation(s).`,
        tone: "success",
      });
      setSelected(new Set());
      await loadInvitations();
    } finally {
      setSending(false);
    }
  }

  return (
    <div
      className="hr-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
    >
      <div className="hr-modal-panel flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        <div className="flex items-start justify-between border-b border-slate-100 p-5">
          <div className="flex items-center gap-3">
            <div className="flex h-10 w-10 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
              <Mail className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-lg font-bold text-slate-900">
                {isAr ? "مركز دعوات الموظفين" : "Bulk Invitation Centre"}
              </h2>
              <p className="text-xs text-slate-500">
                {isAr
                  ? "يتم إرسال كل دعوة بشكل فردي وخاص لكل موظف."
                  : "Every employee receives an individual, single-use activation email."}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
          >
            <X className="h-5 w-5" />
          </button>
        </div>

        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-slate-100 px-5 py-3">
          <div className="min-w-[200px]">
            <Select value={filter} onChange={(e) => setFilter(e.target.value)} className="w-full">
              <option value="eligible">Eligible (Not Activated)</option>
              <option value="not_invited">Not Invited</option>
              <option value="pending">Pending / Queued</option>
              <option value="failed">Failed / Bounced</option>
              <option value="expired">Expired</option>
              <option value="all">All Employees</option>
            </Select>
          </div>
          <button type="button" onClick={toggleAll} className="btn-ghost">
            {selected.size === filtered.length && filtered.length > 0
              ? "Deselect All"
              : "Select All Eligible"}
          </button>
        </div>

        <div className="flex-1 divide-y divide-slate-100 overflow-y-auto px-5 py-2">
          {filtered.map((emp) => (
            <label
              key={emp.id}
              className="flex cursor-pointer items-center justify-between gap-3 py-3"
            >
              <div className="flex min-w-0 items-center gap-3">
                <input
                  type="checkbox"
                  disabled={!emp.targetEmail || emp.invitationStatus === "activated"}
                  checked={selected.has(emp.id)}
                  onChange={(e) => {
                    const next = new Set(selected);
                    if (e.target.checked) next.add(emp.id);
                    else next.delete(emp.id);
                    setSelected(next);
                  }}
                />
                <Avatar name={emp.full_name} />
                <div className="min-w-0">
                  <p className="truncate text-sm font-semibold text-slate-900">
                    {emp.full_name}
                  </p>
                  <p className="truncate text-xs text-slate-500">
                    {emp.employee_code} · {emp.targetEmail ?? "No email"}
                  </p>
                </div>
              </div>
              <StatusPill
                label={emp.invitationStatus}
                tone={
                  emp.invitationStatus === "activated" ||
                  emp.invitationStatus === "delivered"
                    ? "healthy"
                    : emp.invitationStatus === "failed" ||
                        emp.invitationStatus === "bounced"
                      ? "error"
                      : "warning"
                }
              />
            </label>
          ))}
        </div>

        <div className="flex flex-wrap items-center justify-between gap-2 border-t border-slate-100 p-4">
          <span className="text-xs text-slate-500">{selected.size} selected</span>
          <div className="flex gap-2">
            <button type="button" onClick={onClose} className="btn-ghost">
              {isAr ? "إغلاق" : "Close"}
            </button>
            <ActionButton
              type="button"
              variant="primary"
              loading={sending}
              loadingText="Sending..."
              disabled={selected.size === 0}
              onClick={() => void sendBulk(false)}
            >
              <Send size={15} />
              Send Invitations
            </ActionButton>
          </div>
        </div>
      </div>
    </div>
  );
}
