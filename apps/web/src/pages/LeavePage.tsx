import React, { useEffect, useMemo, useState } from "react";
import { Select } from "../components/Select";
import {
  ActionButton,
  Avatar,
  Card,
  CardGridSkeleton,
  ConfirmDialog,
  EmptyState,
  ErrorState,
  HairlineProgressBar,
  StatusPill,
  TableSkeleton,
  useDelayedSkeleton,
} from "@hr360/ui";
import {
  ArrowRight,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Clock,
  Plus,
  Settings2,
  X,
  XCircle,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { TRANSLATIONS, type Locale } from "../i18n/translations";

type LeaveTab = "overview" | "approvals" | "records" | "balances" | "settings";

interface LeaveType {
  id: string;
  code: string;
  name: string;
  name_ar: string | null;
  is_paid: boolean;
  annual_allowance_days: number;
  is_active: boolean;
}

interface LeaveRequestRow {
  id: string;
  employee_id: string;
  start_date: string;
  end_date: string;
  total_days: number;
  status: "pending" | "approved" | "rejected" | "cancelled";
  reason: string | null;
  review_notes: string | null;
  reviewed_at: string | null;
  entry_type?: "request" | "direct_record" | "hr_entry";
  created_at: string;
  employees?: { id: string; full_name: string; full_name_ar?: string | null; employee_code: string } | null;
  leave_types?: { name: string; name_ar?: string | null } | null;
}

interface LeaveBalanceRow {
  id: string;
  employee_id: string;
  year: number;
  entitled_days: number;
  used_days: number;
  pending_days: number;
  leave_types?: { name: string; name_ar: string | null } | null;
  employees?: { id: string; full_name: string; employee_code: string } | null;
}

interface HolidayRow {
  id: string;
  name: string;
  name_ar: string | null;
  holiday_date: string;
  calendar_system: "gregorian" | "hijri";
  hijri_date_label: string | null;
}

interface EmployeeOption {
  id: string;
  full_name: string;
  employee_code: string;
}

function statusTone(status: string): "healthy" | "warning" | "error" | "neutral" {
  if (status === "approved") return "healthy";
  if (status === "rejected") return "error";
  if (status === "cancelled") return "neutral";
  return "warning";
}

function statusLabel(status: string): string {
  if (status === "approved") return "Approved";
  if (status === "rejected") return "Rejected";
  if (status === "cancelled") return "Cancelled";
  return "Pending";
}

export function LeavePage({ locale }: { locale: Locale }) {
  const t = TRANSLATIONS[locale];
  const { apiFetch, hasAnyRole, session } = useAuth();
  const { showToast } = useToast();
  const [myEmployeeId, setMyEmployeeId] = useState<string | null>(null);

  const isHrAdmin = hasAnyRole(["hr_manager"]);
  const isHrManager = hasAnyRole(["hr_manager"]);
  const isHr = isHrAdmin || isHrManager;
  const canApprove = hasAnyRole(["hr_manager", "line_manager"]);

  const [tab, setTab] = useState<LeaveTab>("overview");
  const [requests, setRequests] = useState<LeaveRequestRow[]>([]);
  const [balances, setBalances] = useState<LeaveBalanceRow[]>([]);
  const [leaveTypes, setLeaveTypes] = useState<LeaveType[]>([]);
  const [holidays, setHolidays] = useState<HolidayRow[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const showSkeleton = useDelayedSkeleton(loading && requests.length === 0);

  // Filters & Employee UI state
  const [recordSearch, setRecordSearch] = useState("");
  const [recordStatusFilter, setRecordStatusFilter] = useState("all");
  const [empStatusFilter, setEmpStatusFilter] = useState("all");
  const [empSort, setEmpSort] = useState<"newest" | "oldest">("newest");
  const [requestModalOpen, setRequestModalOpen] = useState(false);
  const [recordMyLeaveModalOpen, setRecordMyLeaveModalOpen] = useState(false);
  const [behalfModalOpen, setBehalfModalOpen] = useState(false);
  const [detailTarget, setDetailTarget] = useState<LeaveRequestRow | null>(null);

  // Forms
  const [submitting, setSubmitting] = useState(false);
  const [form, setForm] = useState({
    leaveTypeId: "",
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    reason: "",
  });
  const [behalfForm, setBehalfForm] = useState({
    employeeId: "",
    leaveTypeId: "",
    startDate: new Date().toISOString().slice(0, 10),
    endDate: new Date().toISOString().slice(0, 10),
    reason: "",
  });

  // Modals
  const [rejectTarget, setRejectTarget] = useState<LeaveRequestRow | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [cancelTarget, setCancelTarget] = useState<LeaveRequestRow | null>(null);
  const [deciding, setDeciding] = useState(false);

  // Settings forms (HR Admin)
  const [typeForm, setTypeForm] = useState({
    code: "",
    name: "",
    nameAr: "",
    isPaid: true,
    annualAllowanceDays: 30,
  });
  const [holidayForm, setHolidayForm] = useState({
    name: "",
    nameAr: "",
    holidayDate: new Date().toISOString().slice(0, 10),
    calendarSystem: "gregorian" as "gregorian" | "hijri",
    hijriDateLabel: "",
  });
  const [balanceForm, setBalanceForm] = useState({
    employeeId: "",
    leaveTypeId: "",
    year: new Date().getFullYear(),
    entitledDays: 30,
  });

  async function load(isInitial = false) {
    setLoadError(null);
    if (isInitial) setLoading(true);
    else setSyncing(true);
    try {
      const res = await apiFetch("/api/leave");
      if (!res.ok) {
        setLoadError("Could not load leave data. Please try again.");
        return;
      }
      const json = (await res.json()) as {
        myEmployeeId?: string | null;
        requests: LeaveRequestRow[];
        balances: LeaveBalanceRow[];
        leaveTypes: LeaveType[];
        holidays: HolidayRow[];
        employees: EmployeeOption[];
      };
      setMyEmployeeId(json.myEmployeeId ?? null);
      setRequests(json.requests ?? []);
      setBalances(json.balances ?? []);
      setLeaveTypes(json.leaveTypes ?? []);
      setHolidays(json.holidays ?? []);
      setEmployees(json.employees ?? []);

      const firstTypeId = json.leaveTypes?.[0]?.id ?? "";
      const firstEmpId = json.employees?.[0]?.id ?? "";
      setForm((f) => ({ ...f, leaveTypeId: f.leaveTypeId || firstTypeId }));
      setBehalfForm((f) => ({
        ...f,
        leaveTypeId: f.leaveTypeId || firstTypeId,
        employeeId: f.employeeId || firstEmpId,
      }));
      setBalanceForm((f) => ({
        ...f,
        leaveTypeId: f.leaveTypeId || firstTypeId,
        employeeId: f.employeeId || firstEmpId,
      }));
    } catch {
      setLoadError("Network error while loading leave records.");
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }

  useEffect(() => {
    if (session?.access_token) void load(true);
  }, [session?.access_token]);

  const pendingApprovals = useMemo(
    () =>
      requests.filter(
        (r) => r.status === "pending" && r.employee_id !== myEmployeeId
      ),
    [requests, myEmployeeId]
  );

  const myRequests = useMemo(
    () => requests.filter((r) => r.employee_id === myEmployeeId),
    [requests, myEmployeeId]
  );

  const filteredRecords = useMemo(() => {
    const q = recordSearch.trim().toLowerCase();
    return requests.filter((r) => {
      if (recordStatusFilter !== "all" && r.status !== recordStatusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        (r.employees?.full_name ?? "").toLowerCase().includes(q) ||
        (r.employees?.employee_code ?? "").toLowerCase().includes(q) ||
        (r.leave_types?.name ?? "").toLowerCase().includes(q)
      );
    });
  }, [requests, recordSearch, recordStatusFilter]);

  async function submitLeaveAction(
    action: "request" | "record_my_leave" | "record_for_employee",
    payload: {
      employeeId?: string;
      leaveTypeId: string;
      startDate: string;
      endDate: string;
      reason?: string;
    }
  ) {
    setSubmitting(true);
    try {
      const res = await apiFetch("/api/leave", {
        method: "POST",
        body: JSON.stringify({ action, ...payload }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        showToast({ message: err.error ?? "Unable to save leave", tone: "error" });
        return false;
      }
      showToast({
        message:
          action === "request"
            ? "Leave request submitted"
            : action === "record_my_leave"
              ? "Your leave was recorded and audit logged"
              : "Employee leave recorded",
        tone: "success",
      });
      await load();
      return true;
    } finally {
      setSubmitting(false);
    }
  }

  async function handleDecision(
    requestId: string,
    decision: "approved" | "rejected" | "cancelled",
    reviewNotes?: string
  ) {
    setDeciding(true);
    try {
      const res = await apiFetch("/api/leave", {
        method: "PATCH",
        body: JSON.stringify({ requestId, decision, reviewNotes }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        showToast({ message: err.error ?? "Action failed", tone: "error" });
        return false;
      }
      showToast({
        message: `Leave request ${statusLabel(decision).toLowerCase()}`,
        tone: "success",
      });
      await load();
      return true;
    } finally {
      setDeciding(false);
    }
  }

  const isAr = locale === "ar";
  const tabs: Array<{ key: LeaveTab; label: string; visible: boolean }> = !isHr
    ? [
        { key: "overview", label: isAr ? "نظرة عامة" : "Overview", visible: true },
        { key: "records", label: isAr ? "طلباتي" : "My Requests", visible: true },
        { key: "balances", label: isAr ? "أرصدة الإجازات" : "Leave Balances", visible: true },
      ]
    : [
        { key: "overview", label: isAr ? "نظرة عامة" : "Overview", visible: true },
        { key: "records", label: isAr ? "الطلبات" : "Requests", visible: true },
        { key: "balances", label: isAr ? "الأرصدة" : "Balances", visible: true },
        { key: "settings", label: isAr ? "الإعدادات" : "Settings", visible: isHrAdmin },
      ];

  const empFilteredRequests = useMemo(() => {
    const base = myRequests.filter(
      (r) => empStatusFilter === "all" || r.status === empStatusFilter
    );
    return [...base].sort((a, b) =>
      empSort === "newest"
        ? b.created_at.localeCompare(a.created_at)
        : a.created_at.localeCompare(b.created_at)
    );
  }, [myRequests, empStatusFilter, empSort]);

  function formatRange(startIso: string, endIso: string): string {
    const fmt = (iso: string) =>
      new Date(`${iso}T00:00:00`).toLocaleDateString(
        isAr ? "ar-OM" : "en-GB",
        { day: "2-digit", month: "short", year: "numeric" }
      );
    return startIso === endIso ? fmt(startIso) : `${fmt(startIso)} – ${fmt(endIso)}`;
  }

  return (
    <div className="space-y-6">
      <div className="space-y-3">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">{t.navLeave}</h1>
          <p className="mt-1 text-sm text-slate-600">
            {isHr
              ? isAr
                ? "إدارة طلبات الإجازات والموافقات والأرصدة والسياسات."
                : "Manage leave requests, approvals, balances and policies."
              : isAr
                ? "إدارة طلبات الإجازات والأرصدة المتاحة."
                : "Manage your leave requests and balances."}
          </p>
        </div>

        <div
          className="flex gap-6 overflow-x-auto border-b border-slate-200"
          role="tablist"
        >
          {tabs
            .filter((item) => item.visible)
            .map((item) => {
              const active = tab === item.key;
              return (
                <button
                  key={item.key}
                  type="button"
                  role="tab"
                  aria-selected={active}
                  onClick={() => setTab(item.key)}
                  className={`relative whitespace-nowrap pb-3 text-sm font-semibold transition-colors ${
                    active
                      ? "text-orange-600"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  {item.label}
                  {active ? (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-orange-500" />
                  ) : null}
                </button>
              );
            })}
        </div>
      </div>

      <HairlineProgressBar active={syncing} />

      {loadError ? (
        <ErrorState message={loadError} onRetry={() => void load(requests.length === 0)} />
      ) : null}

      {tab === "overview" ? (
        <div className="space-y-6">
          {showSkeleton ? (
            <CardGridSkeleton cards={3} />
          ) : isHr ? (
            <div className="space-y-5">
              {/* 3-Column Summary Strip */}
              <div className="grid grid-cols-3 divide-x divide-slate-200/70 rounded-2xl border border-slate-100 bg-white p-5 shadow-xs rtl:divide-x-reverse">
                <div className="px-2 sm:px-4">
                  <p className="hr-num text-2xl font-bold text-slate-900 sm:text-3xl">
                    {pendingApprovals.length}
                  </p>
                  <p className="mt-1 text-xs font-medium text-slate-500 sm:text-sm">
                    {isAr ? "قيد الانتظار" : "Pending"}
                  </p>
                </div>
                <div className="px-3 sm:px-5">
                  <p className="hr-num text-2xl font-bold text-slate-900 sm:text-3xl">
                    {requests.filter((r) => r.status === "approved").length}
                  </p>
                  <p className="mt-1 text-xs font-medium text-slate-500 sm:text-sm">
                    {isAr ? "معتمدة" : "Approved"}
                  </p>
                </div>
                <div className="px-3 sm:px-5">
                  <p className="hr-num text-2xl font-bold text-slate-900 sm:text-3xl">
                    {leaveTypes.filter((lt) => lt.is_active).length}
                  </p>
                  <p className="mt-1 text-xs font-medium text-slate-500 sm:text-sm">
                    {isAr ? "أنواع الإجازات" : "Leave Types"}
                  </p>
                </div>
              </div>

              {/* Soft Peach Action Banner: Record My Leave */}
              <button
                type="button"
                onClick={() => setRecordMyLeaveModalOpen(true)}
                className="flex w-full items-center justify-between gap-3 rounded-2xl border border-orange-200/70 bg-orange-50/90 px-5 py-3.5 text-sm font-semibold text-orange-700 transition-colors hover:bg-orange-100/70"
              >
                <span className="flex items-center gap-2.5">
                  <Plus className="h-4 w-4" />
                  {isAr ? "تسجيل إجازتي" : "Record My Leave"}
                </span>
                <ArrowRight className="h-4 w-4 rtl:rotate-180" />
              </button>

              {/* Recent Leave Requests Card */}
              <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-xs">
                <div className="flex items-center justify-between gap-3">
                  <h2 className="text-base font-bold text-slate-900">
                    {isAr ? "أحدث طلبات الإجازة" : "Recent Leave Requests"}
                  </h2>
                  <button
                    type="button"
                    onClick={() => setTab("records")}
                    className="text-sm font-semibold text-orange-600 hover:text-orange-700"
                  >
                    {isAr ? "عرض الكل" : "View All"}
                  </button>
                </div>

                {requests.length === 0 ? (
                  <div className="py-6">
                    <EmptyState
                      icon={<CalendarDays size={20} />}
                      title={isAr ? "لا توجد طلبات إجازة" : "No leave requests yet"}
                      description={
                        isAr
                          ? "ستظهر طلبات الإجازات وسجلاتها هنا."
                          : "Employee leave requests and direct records will appear here."
                      }
                    />
                  </div>
                ) : (
                  <div className="mt-3 divide-y divide-slate-100">
                    {requests.slice(0, 6).map((r) => {
                      const typeLabel =
                        isAr && r.leave_types?.name_ar
                          ? r.leave_types.name_ar
                          : (r.leave_types?.name ?? "Leave");
                      const empLabel =
                        isAr && r.employees?.full_name_ar
                          ? r.employees.full_name_ar
                          : r.employees?.full_name;
                      const pillBg =
                        r.status === "approved"
                          ? "bg-emerald-50 text-emerald-700"
                          : r.status === "rejected"
                            ? "bg-rose-50 text-rose-700"
                            : r.status === "pending"
                              ? "bg-orange-50 text-orange-700"
                              : "bg-slate-100 text-slate-600";
                      return (
                        <button
                          key={r.id}
                          type="button"
                          onClick={() => setDetailTarget(r)}
                          className="flex w-full items-center justify-between gap-3 py-3.5 text-start transition-colors hover:bg-slate-50/70"
                        >
                          <div className="flex min-w-0 flex-1 items-center gap-3.5">
                            <Calendar className="h-5 w-5 shrink-0 text-slate-400" />
                            <div className="min-w-0">
                              <p className="truncate text-sm font-semibold text-slate-900">
                                {typeLabel}
                              </p>
                              <p className="mt-0.5 text-xs text-slate-500">
                                {formatRange(r.start_date, r.end_date)}
                              </p>
                            </div>
                          </div>

                          <div className="flex items-center gap-2.5">
                            <span
                              className={`rounded-full px-3 py-1 text-xs font-semibold ${pillBg}`}
                            >
                              {statusLabel(r.status)}
                            </span>
                            <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 rtl:rotate-180" />
                          </div>
                        </button>
                      );
                    })}
                  </div>
                )}
              </div>
            </div>
          ) : (
            <div className="grid gap-4 md:grid-cols-3">
              {balances.map((b) => (
                <div
                  key={b.id}
                  className="flex items-center justify-between gap-4 rounded-2xl border border-slate-200/80 bg-white p-5 shadow-xs md:col-span-3"
                >
                  <div className="flex items-center gap-4">
                    <div className="flex h-12 w-12 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-500">
                      <CalendarDays size={22} />
                    </div>
                    <div>
                      <p className="text-base font-bold text-slate-900">
                        {isAr && b.leave_types?.name_ar
                          ? b.leave_types.name_ar
                          : (b.leave_types?.name ?? "Annual Leave")}
                      </p>
                      <p className="mt-0.5 text-sm text-slate-500">
                        {isAr
                          ? `المستحق: ${b.entitled_days} · المستخدم: ${b.used_days} · المعلق: ${b.pending_days}`
                          : `Entitled: ${b.entitled_days}   Used: ${b.used_days}   Pending: ${b.pending_days}`}
                      </p>
                    </div>
                  </div>
                  <div className="border-s border-slate-200 ps-5 text-end">
                    <p className="hr-num text-3xl font-bold leading-none text-slate-900">
                      {Number(b.entitled_days) - Number(b.used_days)}
                    </p>
                    <p className="mt-1 text-xs font-medium text-slate-500">
                      {isAr ? "أيام متبقية" : "days remaining"}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          )}

          {/* Employee Primary Action & Requests */}
          {!isHr ? (
            <div className="space-y-5">
              {/* Full-width primary Request Leave CTA */}
              <button
                type="button"
                onClick={() => setRequestModalOpen(true)}
                className="btn-primary w-full rounded-2xl py-3.5 text-base font-semibold shadow-sm"
                style={{ minHeight: 50 }}
              >
                <Plus size={18} />
                {t.requestLeave}
              </button>

              {/* Recent Requests Header + View All */}
              <div className="flex items-center justify-between pt-1">
                <h2 className="text-lg font-bold text-slate-900">
                  {isAr ? "الطلبات الأخيرة" : "Recent Requests"}
                </h2>
                <button
                  type="button"
                  onClick={() => setTab("records")}
                  className="text-sm font-semibold text-orange-600 hover:text-orange-700"
                >
                  {isAr ? "عرض الكل" : "View All"}
                </button>
              </div>

              {/* Filter & Sort Controls */}
              <div className="flex flex-wrap items-center justify-between gap-3">
                <Select
                  value={empStatusFilter}
                  onChange={(e) => setEmpStatusFilter(e.target.value)}
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm"
                >
                  <option value="all">{isAr ? "جميع الحالات" : "All Statuses"}</option>
                  <option value="pending">{isAr ? "قيد الانتظار" : "Pending"}</option>
                  <option value="approved">{isAr ? "موافق عليه" : "Approved"}</option>
                  <option value="rejected">{isAr ? "مرفوض" : "Rejected"}</option>
                  <option value="cancelled">{isAr ? "ملغي" : "Cancelled"}</option>
                </Select>
                <Select
                  value={empSort}
                  onChange={(e) => setEmpSort(e.target.value as "newest" | "oldest")}
                  className="rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm"
                >
                  <option value="newest">{isAr ? "الأحدث أولاً" : "Newest First"}</option>
                  <option value="oldest">{isAr ? "الأقدم أولاً" : "Oldest First"}</option>
                </Select>
              </div>

              {/* Clean Stacked Request Cards */}
              {empFilteredRequests.length === 0 ? (
                <EmptyState
                  icon={<CalendarDays size={20} />}
                  title={isAr ? "لا توجد طلبات إجازة" : "No leave requests yet"}
                  description={
                    isAr
                      ? "ستظهر طلبات الإجازة المقدمة وحالتها هنا."
                      : "Your submitted leave requests and their approval status will appear here."
                  }
                />
              ) : (
                <div className="divide-y divide-slate-100 overflow-hidden rounded-2xl border border-slate-200/80 bg-white shadow-xs">
                  {empFilteredRequests.slice(0, 5).map((r) => {
                    const typeName =
                      isAr && r.leave_types?.name_ar
                        ? r.leave_types.name_ar
                        : (r.leave_types?.name ?? "Leave");
                    const pillCls =
                      r.status === "approved"
                        ? "bg-emerald-50 text-emerald-700"
                        : r.status === "rejected"
                          ? "bg-rose-50 text-rose-700"
                          : r.status === "cancelled"
                            ? "bg-slate-100 text-slate-600"
                            : "bg-amber-50 text-amber-700";
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setDetailTarget(r)}
                        className="hr-row flex w-full items-center justify-between gap-3 px-5 py-4 text-start"
                      >
                        <div className="min-w-0">
                          <p className="text-base font-bold text-slate-900">
                            {typeName}
                          </p>
                          <p className="mt-0.5 text-sm text-slate-500">
                            {formatRange(r.start_date, r.end_date)} · {r.total_days}{" "}
                            {Number(r.total_days) === 1
                              ? isAr
                                ? "يوم"
                                : "day"
                              : isAr
                                ? "أيام"
                                : "days"}
                          </p>
                        </div>
                        <div className="flex shrink-0 items-center gap-2.5">
                          <span
                            className={`inline-flex items-center gap-1.5 rounded-full px-3 py-1 text-xs font-semibold ${pillCls}`}
                          >
                            {r.status === "approved" ? (
                              <CheckCircle2 size={14} />
                            ) : r.status === "rejected" ? (
                              <XCircle size={14} />
                            ) : (
                              <Clock size={14} />
                            )}
                            {statusLabel(r.status)}
                          </span>
                          <ChevronRight size={16} className="text-slate-400" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          ) : null}
        </div>
      ) : null}

      {tab === "approvals" && canApprove ? (
        <Card
          title="Pending Leave Approvals"
          subtitle="Review employee leave requests. Self-approval is disabled."
        >
          {showSkeleton ? (
            <TableSkeleton rows={4} withAvatar />
          ) : pendingApprovals.length === 0 ? (
            <EmptyState
              icon={<CheckCircle2 size={20} />}
              title="No pending leave requests"
              description="All submitted leave requests have been reviewed."
            />
          ) : (
            <div className="table-scroll">
              <table className="w-full text-start">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Type</th>
                    <th>Dates</th>
                    <th>Days</th>
                    <th>Reason</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {pendingApprovals.map((r) => {
                    const empName = r.employees?.full_name ?? "Employee";
                    return (
                      <tr key={r.id} className="hr-row">
                        <td>
                          <div className="flex items-center gap-2.5">
                            <Avatar name={empName} />
                            <div>
                              <p className="font-medium text-slate-900">{empName}</p>
                              <p className="text-xs text-slate-500">
                                {r.employees?.employee_code}
                              </p>
                            </div>
                          </div>
                        </td>
                        <td>{r.leave_types?.name ?? "Leave"}</td>
                        <td className="hr-num font-mono">
                          {r.start_date} → {r.end_date}
                        </td>
                        <td className="hr-num">{r.total_days}</td>
                        <td className="max-w-[200px] truncate" title={r.reason ?? ""}>
                          {r.reason ?? "—"}
                        </td>
                        <td>
                          <div className="flex flex-wrap gap-2">
                            <ActionButton
                              type="button"
                              variant="primary"
                              loading={deciding}
                              onClick={() => void handleDecision(r.id, "approved")}
                              style={{ minWidth: 96 }}
                            >
                              Approve
                            </ActionButton>
                            <button
                              type="button"
                              onClick={() => {
                                setRejectTarget(r);
                                setRejectReason("");
                              }}
                              className="btn-danger"
                            >
                              Reject
                            </button>
                          </div>
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      {tab === "records" ? (
        <div className="space-y-5">
          {isHr ? (
            <div className="flex flex-wrap items-center justify-between gap-3">
              {canApprove && pendingApprovals.length > 0 ? (
                <button
                  type="button"
                  onClick={() => setTab("approvals")}
                  className="btn-ghost"
                >
                  {isAr
                    ? `عرض الموافقات المعلقة (${pendingApprovals.length})`
                    : `Review Pending Approvals (${pendingApprovals.length})`}
                </button>
              ) : (
                <div />
              )}
              <button
                type="button"
                onClick={() => setBehalfModalOpen(true)}
                className="btn-primary"
              >
                <Plus size={16} />
                {isAr ? "إضافة إجازة لموظف" : "Add Leave for Employee"}
              </button>
            </div>
          ) : null}
        <Card
          title="All Leave Records"
          subtitle="Complete history of leave requests, HR Manager direct records, and HR entries."
        >
          <div className="mb-4 flex flex-wrap gap-3">
            <input
              type="search"
              placeholder="Search employee or leave type..."
              value={recordSearch}
              onChange={(e) => setRecordSearch(e.target.value)}
              className="w-full max-w-xs"
            />
            <Select
              value={recordStatusFilter}
              onChange={(e) => setRecordStatusFilter(e.target.value)}
            >
              <option value="all">All Statuses</option>
              <option value="pending">Pending</option>
              <option value="approved">Approved</option>
              <option value="rejected">Rejected</option>
              <option value="cancelled">Cancelled</option>
            </Select>
          </div>

          {showSkeleton ? (
            <TableSkeleton rows={5} withAvatar />
          ) : filteredRecords.length === 0 ? (
            <EmptyState
              icon={<CalendarDays size={20} />}
              title="No matching leave records"
              description="Try clearing your search or status filter."
              actionLabel={recordSearch || recordStatusFilter !== "all" ? "Clear filters" : undefined}
              onAction={() => {
                setRecordSearch("");
                setRecordStatusFilter("all");
              }}
            />
          ) : (
            <div className="table-scroll">
              <table className="w-full text-start">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Leave Type</th>
                    <th>Dates</th>
                    <th>Days</th>
                    <th>Entry Type</th>
                    <th>Status</th>
                    <th>Notes</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {filteredRecords.map((r) => {
                    const empName = r.employees?.full_name ?? "Self";
                    const entryLabel =
                      r.entry_type === "direct_record"
                        ? "Direct Record"
                        : r.entry_type === "hr_entry"
                          ? "HR Entry"
                          : "Request";
                    return (
                      <tr key={r.id} className="hr-row">
                        <td>
                          <div className="flex items-center gap-2.5">
                            <Avatar name={empName} />
                            <span className="font-medium">{empName}</span>
                          </div>
                        </td>
                        <td>{r.leave_types?.name ?? "Leave"}</td>
                        <td className="hr-num font-mono">
                          {r.start_date} → {r.end_date}
                        </td>
                        <td className="hr-num">{r.total_days}</td>
                        <td>
                          <StatusPill label={entryLabel} tone="neutral" />
                        </td>
                        <td>
                          <StatusPill
                            label={statusLabel(r.status)}
                            tone={statusTone(r.status)}
                          />
                        </td>
                        <td className="max-w-[220px] truncate" title={r.review_notes ?? r.reason ?? ""}>
                          {r.review_notes ?? r.reason ?? "—"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          )}
        </Card>
        </div>
      ) : null}

      {tab === "balances" ? (
        <Card
          title="Leave Balances"
          subtitle="Entitled, used, and remaining leave days per employee and leave type."
        >
          {showSkeleton ? (
            <TableSkeleton rows={5} withAvatar />
          ) : balances.length === 0 ? (
            <EmptyState
              icon={<CalendarDays size={20} />}
              title="No leave balances configured"
              description="HR Admins can configure annual leave balances in Leave Settings."
            />
          ) : (
            <div className="table-scroll">
              <table className="w-full text-start">
                <thead>
                  <tr>
                    <th>Employee</th>
                    <th>Leave Type</th>
                    <th>Year</th>
                    <th>Entitled</th>
                    <th>Used</th>
                    <th>Pending</th>
                    <th>Remaining</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {balances.map((b) => (
                    <tr key={b.id} className="hr-row">
                      <td className="font-medium">
                        {b.employees?.full_name ?? "Self"}
                      </td>
                      <td>{b.leave_types?.name ?? "Leave"}</td>
                      <td className="hr-num">{b.year}</td>
                      <td className="hr-num">{b.entitled_days}</td>
                      <td className="hr-num">{b.used_days}</td>
                      <td className="hr-num">{b.pending_days}</td>
                      <td className="hr-num font-semibold text-slate-900">
                        {Number(b.entitled_days) - Number(b.used_days)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      {tab === "settings" && isHrAdmin ? (
        <div className="space-y-6">
          <Card
            title="Leave Types & Policies"
            subtitle="Configure leave categories and annual allowances."
          >
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const res = await apiFetch("/api/leave", {
                  method: "POST",
                  body: JSON.stringify({
                    action: "upsert_leave_type",
                    ...typeForm,
                    annualAllowanceDays: Number(typeForm.annualAllowanceDays),
                  }),
                });
                if (res.ok) {
                  setTypeForm({
                    code: "",
                    name: "",
                    nameAr: "",
                    isPaid: true,
                    annualAllowanceDays: 30,
                  });
                  showToast({ message: "Leave type saved", tone: "success" });
                  await load();
                } else {
                  const err = (await res.json()) as { error?: string };
                  showToast({ message: err.error ?? "Failed to save leave type", tone: "error" });
                }
              }}
              className="mb-6 grid gap-4 md:grid-cols-5"
            >
              <div>
                <label className="mb-1.5 block">Code</label>
                <input
                  required
                  placeholder="ANNUAL"
                  value={typeForm.code}
                  onChange={(e) => setTypeForm({ ...typeForm, code: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1.5 block">Name (EN)</label>
                <input
                  required
                  placeholder="Annual Leave"
                  value={typeForm.name}
                  onChange={(e) => setTypeForm({ ...typeForm, name: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1.5 block">Name (AR)</label>
                <input
                  dir="rtl"
                  placeholder="إجازة سنوية"
                  value={typeForm.nameAr}
                  onChange={(e) => setTypeForm({ ...typeForm, nameAr: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1.5 block">Annual Days</label>
                <input
                  type="number"
                  min={0}
                  max={365}
                  value={typeForm.annualAllowanceDays}
                  onChange={(e) =>
                    setTypeForm({
                      ...typeForm,
                      annualAllowanceDays: Number(e.target.value),
                    })
                  }
                  className="w-full"
                />
              </div>
              <div className="flex items-end">
                <ActionButton type="submit" variant="primary">
                  <Settings2 size={16} />
                  Add Leave Type
                </ActionButton>
              </div>
            </form>

            <div className="table-scroll">
              <table className="w-full text-start">
                <thead>
                  <tr>
                    <th>Code</th>
                    <th>Name</th>
                    <th>Paid</th>
                    <th>Annual Days</th>
                    <th>Status</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {leaveTypes.map((lt) => (
                    <tr key={lt.id} className="hr-row">
                      <td className="font-mono">{lt.code}</td>
                      <td className="font-medium">{lt.name}</td>
                      <td>{lt.is_paid ? "Paid" : "Unpaid"}</td>
                      <td className="hr-num">{lt.annual_allowance_days}</td>
                      <td>
                        <StatusPill
                          label={lt.is_active ? "Active" : "Inactive"}
                          tone={lt.is_active ? "healthy" : "neutral"}
                        />
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </Card>

          <div className="grid gap-6 lg:grid-cols-2">
            <Card title="Company Holidays" subtitle="Excluded from leave day counts.">
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await apiFetch("/api/leave", {
                    method: "POST",
                    body: JSON.stringify({
                      action: "upsert_holiday",
                      ...holidayForm,
                    }),
                  });
                  if (res.ok) {
                    setHolidayForm({
                      name: "",
                      nameAr: "",
                      holidayDate: new Date().toISOString().slice(0, 10),
                      calendarSystem: "gregorian",
                      hijriDateLabel: "",
                    });
                    showToast({ message: "Holiday added", tone: "success" });
                    await load();
                  }
                }}
                className="mb-4 grid gap-3 md:grid-cols-2"
              >
                <input
                  required
                  placeholder="Holiday name"
                  value={holidayForm.name}
                  onChange={(e) =>
                    setHolidayForm({ ...holidayForm, name: e.target.value })
                  }
                />
                <input
                  type="date"
                  required
                  value={holidayForm.holidayDate}
                  onChange={(e) =>
                    setHolidayForm({ ...holidayForm, holidayDate: e.target.value })
                  }
                />
                <div className="md:col-span-2">
                  <ActionButton type="submit" variant="ghost">
                    Add Holiday
                  </ActionButton>
                </div>
              </form>
              <ul className="divide-y divide-slate-100 text-sm">
                {holidays.map((h) => (
                  <li key={h.id} className="flex justify-between py-2.5">
                    <span className="font-medium">{h.name}</span>
                    <span className="hr-num font-mono text-slate-600">
                      {h.holiday_date}
                    </span>
                  </li>
                ))}
              </ul>
            </Card>

            <Card
              title="Set Employee Leave Balance"
              subtitle="Assign or update annual entitled days."
            >
              <form
                onSubmit={async (e) => {
                  e.preventDefault();
                  const res = await apiFetch("/api/leave", {
                    method: "POST",
                    body: JSON.stringify({
                      action: "upsert_balance",
                      employeeId: balanceForm.employeeId,
                      leaveTypeId: balanceForm.leaveTypeId,
                      year: Number(balanceForm.year),
                      entitledDays: Number(balanceForm.entitledDays),
                    }),
                  });
                  if (res.ok) {
                    showToast({ message: "Leave balance updated", tone: "success" });
                    await load();
                  }
                }}
                className="grid gap-3 md:grid-cols-2"
              >
                <Select
                  required
                  value={balanceForm.employeeId}
                  onChange={(e) =>
                    setBalanceForm({ ...balanceForm, employeeId: e.target.value })
                  }
                >
                  <option value="">Select employee</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.employee_code} — {emp.full_name}
                    </option>
                  ))}
                </Select>
                <Select
                  required
                  value={balanceForm.leaveTypeId}
                  onChange={(e) =>
                    setBalanceForm({ ...balanceForm, leaveTypeId: e.target.value })
                  }
                >
                  {leaveTypes.map((lt) => (
                    <option key={lt.id} value={lt.id}>
                      {lt.name}
                    </option>
                  ))}
                </Select>
                <input
                  type="number"
                  value={balanceForm.year}
                  onChange={(e) =>
                    setBalanceForm({ ...balanceForm, year: Number(e.target.value) })
                  }
                />
                <input
                  type="number"
                  min={0}
                  max={365}
                  value={balanceForm.entitledDays}
                  onChange={(e) =>
                    setBalanceForm({
                      ...balanceForm,
                      entitledDays: Number(e.target.value),
                    })
                  }
                />
                <div className="md:col-span-2">
                  <ActionButton type="submit" variant="primary">
                    Save Balance
                  </ActionButton>
                </div>
              </form>
            </Card>
          </div>
        </div>
      ) : null}

      {/* Reject Reason Modal */}
      {rejectTarget ? (
        <div
          className="hr-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="hr-modal-panel w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-base font-semibold text-slate-900">
              Reject Leave Request
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Provide a reason for rejecting{" "}
              <strong>{rejectTarget.employees?.full_name ?? "this employee"}</strong>
              ’s leave request ({rejectTarget.start_date} → {rejectTarget.end_date}).
            </p>
            <textarea
              rows={3}
              required
              placeholder="Reason for rejection..."
              value={rejectReason}
              onChange={(e) => setRejectReason(e.target.value)}
              className="mt-4 w-full"
            />
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setRejectTarget(null)}
                className="btn-ghost"
              >
                Cancel
              </button>
              <ActionButton
                type="button"
                variant="danger"
                loading={deciding}
                disabled={rejectReason.trim().length < 2}
                onClick={async () => {
                  const ok = await handleDecision(
                    rejectTarget.id,
                    "rejected",
                    rejectReason.trim()
                  );
                  if (ok) setRejectTarget(null);
                }}
              >
                Reject Request
              </ActionButton>
            </div>
          </div>
        </div>
      ) : null}

      {/* Record My Leave Modal (HR Manager) */}
      {recordMyLeaveModalOpen ? (
        <div
          className="hr-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submitting) {
              setRecordMyLeaveModalOpen(false);
            }
          }}
        >
          <div className="hr-modal-panel w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  {isAr ? "تسجيل إجازتي" : "Record My Leave"}
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  {isAr
                    ? "تسجيل مباشر لإجازة مدير الموارد البشرية مع سجل تدقيق."
                    : "Direct leave recording for HR Managers (audit logged)."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRecordMyLeaveModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form
              className="mt-5 grid gap-4 sm:grid-cols-2"
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await submitLeaveAction("record_my_leave", {
                  leaveTypeId: form.leaveTypeId,
                  startDate: form.startDate,
                  endDate: form.endDate,
                  reason: form.reason || undefined,
                });
                if (ok) {
                  setForm((f) => ({ ...f, reason: "" }));
                  setRecordMyLeaveModalOpen(false);
                }
              }}
            >
              <div>
                <label className="mb-1.5 block">{isAr ? "نوع الإجازة" : "Leave Type"}</label>
                <Select
                  required
                  value={form.leaveTypeId}
                  onChange={(e) => setForm({ ...form, leaveTypeId: e.target.value })}
                  className="w-full"
                >
                  {leaveTypes.map((lt) => (
                    <option key={lt.id} value={lt.id}>
                      {isAr && lt.name_ar ? lt.name_ar : lt.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1.5 block">{isAr ? "ملاحظة (اختياري)" : "Note (optional)"}</label>
                <input
                  type="text"
                  placeholder="e.g. Annual family leave"
                  value={form.reason}
                  onChange={(e) => setForm({ ...form, reason: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1.5 block">{isAr ? "تاريخ البداية" : "Start Date"}</label>
                <input
                  type="date"
                  required
                  value={form.startDate}
                  onChange={(e) => setForm({ ...form, startDate: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1.5 block">{isAr ? "تاريخ النهاية" : "End Date"}</label>
                <input
                  type="date"
                  required
                  value={form.endDate}
                  onChange={(e) => setForm({ ...form, endDate: e.target.value })}
                  className="w-full"
                />
              </div>
              <div className="flex justify-end gap-2.5 sm:col-span-2">
                <button
                  type="button"
                  onClick={() => setRecordMyLeaveModalOpen(false)}
                  className="btn-ghost"
                >
                  {t.cancel}
                </button>
                <ActionButton
                  type="submit"
                  variant="primary"
                  loading={submitting}
                  loadingText={isAr ? "جارٍ التسجيل..." : "Recording..."}
                  disabled={!form.leaveTypeId}
                >
                  <ClipboardCheck size={16} />
                  {isAr ? "تسجيل إجازتي" : "Record My Leave"}
                </ActionButton>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Add Leave on Behalf of Employee Modal */}
      {behalfModalOpen ? (
        <div
          className="hr-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submitting) {
              setBehalfModalOpen(false);
            }
          }}
        >
          <div className="hr-modal-panel w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  {isAr ? "إضافة إجازة نيابة عن موظف" : "Add Leave on Behalf of Employee"}
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  {isAr
                    ? "تسجيل إجازة معتمدة مباشرة لموظف مع سجل تدقيق كامل."
                    : "Record approved leave directly for an employee with full audit history."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setBehalfModalOpen(false)}
                className="rounded-lg p-1.5 text-slate-400 hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            <form
              className="mt-5 grid gap-4 sm:grid-cols-2"
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await submitLeaveAction("record_for_employee", {
                  employeeId: behalfForm.employeeId,
                  leaveTypeId: behalfForm.leaveTypeId,
                  startDate: behalfForm.startDate,
                  endDate: behalfForm.endDate,
                  reason: behalfForm.reason || undefined,
                });
                if (ok) {
                  setBehalfForm((f) => ({ ...f, reason: "" }));
                  setBehalfModalOpen(false);
                }
              }}
            >
              <div>
                <label className="mb-1.5 block">{isAr ? "الموظف" : "Employee"}</label>
                <Select
                  required
                  value={behalfForm.employeeId}
                  onChange={(e) => setBehalfForm({ ...behalfForm, employeeId: e.target.value })}
                  className="w-full"
                >
                  <option value="">{isAr ? "اختر الموظف" : "Select employee"}</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.employee_code} — {emp.full_name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1.5 block">{isAr ? "نوع الإجازة" : "Leave Type"}</label>
                <Select
                  required
                  value={behalfForm.leaveTypeId}
                  onChange={(e) => setBehalfForm({ ...behalfForm, leaveTypeId: e.target.value })}
                  className="w-full"
                >
                  {leaveTypes.map((lt) => (
                    <option key={lt.id} value={lt.id}>
                      {isAr && lt.name_ar ? lt.name_ar : lt.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1.5 block">{isAr ? "تاريخ البداية" : "Start Date"}</label>
                <input
                  type="date"
                  required
                  value={behalfForm.startDate}
                  onChange={(e) => setBehalfForm({ ...behalfForm, startDate: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1.5 block">{isAr ? "تاريخ النهاية" : "End Date"}</label>
                <input
                  type="date"
                  required
                  value={behalfForm.endDate}
                  onChange={(e) => setBehalfForm({ ...behalfForm, endDate: e.target.value })}
                  className="w-full"
                />
              </div>
              <div className="sm:col-span-2">
                <label className="mb-1.5 block">{isAr ? "السبب / المرجع" : "Reason / Reference"}</label>
                <input
                  type="text"
                  placeholder="e.g. Medical certificate provided"
                  value={behalfForm.reason}
                  onChange={(e) => setBehalfForm({ ...behalfForm, reason: e.target.value })}
                  className="w-full"
                />
              </div>
              <div className="flex justify-end gap-2.5 sm:col-span-2">
                <button
                  type="button"
                  onClick={() => setBehalfModalOpen(false)}
                  className="btn-ghost"
                >
                  {t.cancel}
                </button>
                <ActionButton
                  type="submit"
                  variant="primary"
                  loading={submitting}
                  loadingText={isAr ? "جارٍ الحفظ..." : "Saving..."}
                  disabled={!behalfForm.employeeId || !behalfForm.leaveTypeId}
                >
                  {isAr ? "تسجيل الإجازة" : "Record Employee Leave"}
                </ActionButton>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Request Leave Modal (Employee) */}
      {requestModalOpen ? (
        <div
          className="hr-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget && !submitting) {
              setRequestModalOpen(false);
            }
          }}
        >
          <div className="hr-modal-panel w-full max-w-lg rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  {isAr ? "طلب إجازة" : "Request Leave"}
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  {isAr
                    ? "اختر نوع الإجازة والتواريخ لإرسال الطلب للمراجعة."
                    : "Select your leave type and dates to submit for approval."}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setRequestModalOpen(false)}
                disabled={submitting}
                aria-label={isAr ? "إغلاق" : "Close"}
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <form
              className="mt-5 space-y-4"
              onSubmit={async (e) => {
                e.preventDefault();
                const ok = await submitLeaveAction("request", {
                  leaveTypeId: form.leaveTypeId,
                  startDate: form.startDate,
                  endDate: form.endDate,
                  reason: form.reason.trim() || undefined,
                });
                if (ok) {
                  setForm((prev) => ({ ...prev, reason: "" }));
                  setRequestModalOpen(false);
                }
              }}
            >
              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  {isAr ? "نوع الإجازة" : "Leave Type"}
                </label>
                <Select
                  required
                  value={form.leaveTypeId}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, leaveTypeId: e.target.value }))
                  }
                  className="w-full"
                >
                  {leaveTypes
                    .filter((lt) => lt.is_active)
                    .map((lt) => (
                      <option key={lt.id} value={lt.id}>
                        {isAr ? lt.name_ar ?? lt.name : lt.name}
                      </option>
                    ))}
                </Select>
              </div>

              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    {isAr ? "تاريخ البداية" : "Start Date"}
                  </label>
                  <input
                    type="date"
                    required
                    value={form.startDate}
                    onChange={(e) =>
                      setForm((prev) => ({
                        ...prev,
                        startDate: e.target.value,
                        endDate:
                          prev.endDate < e.target.value
                            ? e.target.value
                            : prev.endDate,
                      }))
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="mb-1.5 block text-sm font-medium text-slate-700">
                    {isAr ? "تاريخ النهاية" : "End Date"}
                  </label>
                  <input
                    type="date"
                    required
                    min={form.startDate}
                    value={form.endDate}
                    onChange={(e) =>
                      setForm((prev) => ({ ...prev, endDate: e.target.value }))
                    }
                    className="w-full"
                  />
                </div>
              </div>

              <div>
                <label className="mb-1.5 block text-sm font-medium text-slate-700">
                  {isAr ? "السبب (اختياري)" : "Reason (optional)"}
                </label>
                <textarea
                  rows={3}
                  value={form.reason}
                  onChange={(e) =>
                    setForm((prev) => ({ ...prev, reason: e.target.value }))
                  }
                  placeholder={
                    isAr
                      ? "أضف ملاحظة أو سبباً لطلب الإجازة..."
                      : "Add a note or reason for your leave request..."
                  }
                  className="w-full"
                />
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2.5 pt-2">
                <button
                  type="button"
                  onClick={() => setRequestModalOpen(false)}
                  disabled={submitting}
                  className="btn-ghost"
                >
                  {t.cancel}
                </button>
                <ActionButton
                  type="submit"
                  variant="primary"
                  loading={submitting}
                  loadingText={isAr ? "جارٍ الإرسال..." : "Submitting..."}
                  disabled={!form.leaveTypeId || !form.startDate || !form.endDate}
                >
                  {isAr ? "إرسال الطلب" : "Submit Request"}
                </ActionButton>
              </div>
            </form>
          </div>
        </div>
      ) : null}

      {/* Leave Request Details Modal */}
      {detailTarget ? (
        <div
          className="hr-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
          onClick={(e) => {
            if (e.target === e.currentTarget) setDetailTarget(null);
          }}
        >
          <div className="hr-modal-panel w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <div className="flex items-start justify-between gap-3">
              <div>
                <h3 className="text-lg font-semibold text-slate-900">
                  {isAr
                    ? detailTarget.leave_types?.name_ar ??
                      detailTarget.leave_types?.name ??
                      "تفاصيل الإجازة"
                    : detailTarget.leave_types?.name ?? "Leave Request Details"}
                </h3>
                <p className="mt-1 text-sm text-slate-500">
                  {formatRange(detailTarget.start_date, detailTarget.end_date)} ·{" "}
                  <span className="hr-num font-medium text-slate-700">
                    {detailTarget.total_days}{" "}
                    {isAr
                      ? detailTarget.total_days === 1
                        ? "يوم"
                        : "أيام"
                      : detailTarget.total_days === 1
                        ? "day"
                        : "days"}
                  </span>
                </p>
              </div>
              <button
                type="button"
                onClick={() => setDetailTarget(null)}
                aria-label={isAr ? "إغلاق" : "Close"}
                className="rounded-lg p-1.5 text-slate-400 transition-colors hover:bg-slate-100 hover:text-slate-600"
              >
                <X className="h-5 w-5" />
              </button>
            </div>

            <div className="mt-4 space-y-3 rounded-xl bg-slate-50 p-4 text-sm">
              <div className="flex items-center justify-between">
                <span className="text-slate-500">
                  {isAr ? "الحالة" : "Status"}
                </span>
                <StatusPill
                  label={statusLabel(detailTarget.status)}
                  tone={statusTone(detailTarget.status)}
                />
              </div>
              {detailTarget.reason ? (
                <div>
                  <div className="text-xs font-medium uppercase tracking-wide text-slate-400">
                    {isAr ? "السبب" : "Reason"}
                  </div>
                  <p className="mt-1 text-slate-700">{detailTarget.reason}</p>
                </div>
              ) : null}
              {detailTarget.review_notes ? (
                <div>
                  <div className="text-xs font-medium uppercase tracking-wide text-slate-400">
                    {isAr ? "ملاحظات المراجعة" : "Review Notes"}
                  </div>
                  <p className="mt-1 text-slate-700">{detailTarget.review_notes}</p>
                </div>
              ) : null}
            </div>

            <div className="mt-5 flex items-center justify-end gap-2.5">
              {detailTarget.status === "pending" ? (
                <button
                  type="button"
                  onClick={() => {
                    const target = detailTarget;
                    setDetailTarget(null);
                    setCancelTarget(target);
                  }}
                  className="btn-danger"
                >
                  {isAr ? "إلغاء الطلب" : "Cancel Request"}
                </button>
              ) : null}
              <button
                type="button"
                onClick={() => setDetailTarget(null)}
                className="btn-ghost"
              >
                {isAr ? "إغلاق" : "Close"}
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Cancel Pending Request Confirmation */}
      <ConfirmDialog
        open={cancelTarget !== null}
        title="Cancel leave request?"
        description="This will withdraw your pending leave request. You can submit a new request later if needed."
        confirmLabel="Cancel request"
        cancelLabel="Keep request"
        tone="danger"
        loading={deciding}
        onCancel={() => setCancelTarget(null)}
        onConfirm={async () => {
          if (!cancelTarget) return;
          const ok = await handleDecision(cancelTarget.id, "cancelled");
          if (ok) setCancelTarget(null);
        }}
      />
    </div>
  );
}
