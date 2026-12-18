import React, { useEffect, useMemo, useState } from "react";
import { Select } from "../components/Select";
import {
  ActionButton,
  Avatar,
  Card,
  EmptyState,
  ErrorState,
  HairlineProgressBar,
  StatusPill,
  TableSkeleton,
  useDelayedSkeleton,
} from "@hr360/ui";
import {
  AlertCircle,
  CalendarCheck2,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  Clock,
  Clock3,
  Download,
  Filter,
  LogIn,
  LogOut,
  MoreHorizontal,
  RefreshCw,
  ShieldCheck,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { TRANSLATIONS, type Locale } from "../i18n/translations";

type VerificationStatus =
  | "pending_verification"
  | "verified"
  | "correction_required"
  | "rejected";

type AttendanceTab = "my" | "verification";

interface AttendanceRecord {
  id: string;
  employee_id: string;
  attendance_date: string;
  check_in_at: string | null;
  check_out_at: string | null;
  status: string;
  verification_status?: VerificationStatus;
  verification_notes?: string | null;
  correction_reason?: string | null;
  worked_minutes: number;
  source?: string;
  employees?: {
    id: string;
    full_name: string;
    full_name_ar?: string | null;
    employee_code: string;
  } | null;
}

interface EmployeeOption {
  id: string;
  full_name: string;
  employee_code: string;
}

function formatDuration(minutes: number): string {
  const m = Math.max(0, Math.round(minutes));
  const h = Math.floor(m / 60);
  const rem = m % 60;
  return `${h}h ${rem}m`;
}

function formatShortDate(isoDate: string, locale: Locale): string {
  const d = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(d.getTime())) return isoDate;
  return d.toLocaleDateString(locale === "ar" ? "ar-OM" : "en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  });
}

function formatShortTime(iso: string | null, locale: Locale): string {
  if (!iso) return "—";
  const d = new Date(iso);
  if (Number.isNaN(d.getTime())) return "—";
  return d.toLocaleTimeString(locale === "ar" ? "ar-OM" : "en-US", {
    hour: "2-digit",
    minute: "2-digit",
  });
}

function verificationLabel(status?: VerificationStatus, isAr = false): string {
  if (status === "verified") return isAr ? "مؤكد" : "Verified";
  if (status === "correction_required") return isAr ? "ملاحظة" : "Anomaly";
  if (status === "rejected") return isAr ? "مرفوض" : "Rejected";
  return isAr ? "قيد المراجعة" : "Pending";
}

function verificationTone(
  status?: VerificationStatus
): "healthy" | "warning" | "error" | "neutral" {
  if (status === "verified") return "healthy";
  if (status === "rejected" || status === "correction_required") return "error";
  return "warning";
}

export function AttendancePage({ locale }: { locale: Locale }) {
  const t = TRANSLATIONS[locale];
  const isAr = locale === "ar";
  const { apiFetch, hasAnyRole, session } = useAuth();
  const { showToast } = useToast();
  const [myEmployeeId, setMyEmployeeId] = useState<string | null>(null);
  const isHr = hasAnyRole(["hr_manager"]);

  const [activeTab, setActiveTab] = useState<AttendanceTab>("my");
  const [records, setRecords] = useState<AttendanceRecord[]>([]);
  const [employees, setEmployees] = useState<EmployeeOption[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [acting, setActing] = useState(false);
  const showSkeleton = useDelayedSkeleton(loading && records.length === 0);

  // Quick filter toggle on Attendance Records card
  const [quickFilterOpen, setQuickFilterOpen] = useState(false);
  const [quickStatusFilter, setQuickStatusFilter] = useState<string>("all");

  // HR filters
  const [hrFiltersOpen, setHrFiltersOpen] = useState(false);
  const [filterEmployeeId, setFilterEmployeeId] = useState("");
  const [filterFrom, setFilterFrom] = useState("");
  const [filterTo, setFilterTo] = useState("");
  const [filterVerification, setFilterVerification] = useState("all");
  const activeHrFilterCount = [
    filterEmployeeId !== "",
    filterFrom !== "",
    filterTo !== "",
    filterVerification !== "all",
  ].filter(Boolean).length;

  // Modals: Detail, HR Flag/Reject, & Correct
  const [detailTarget, setDetailTarget] = useState<AttendanceRecord | null>(null);
  const [flagTarget, setFlagTarget] = useState<{
    record: AttendanceRecord;
    mode: "correction_required" | "rejected";
  } | null>(null);
  const [flagNotes, setFlagNotes] = useState("");
  const [correctTarget, setCorrectTarget] = useState<AttendanceRecord | null>(null);
  const [correctCheckIn, setCorrectCheckIn] = useState("");
  const [correctCheckOut, setCorrectCheckOut] = useState("");
  const [correctStatus, setCorrectStatus] = useState("present");
  const [correctReason, setCorrectReason] = useState("");

  async function load(isInitial = false) {
    setLoadError(null);
    if (isInitial) setLoading(true);
    else setSyncing(true);
    try {
      const params = new URLSearchParams();
      if (filterEmployeeId) params.set("employeeId", filterEmployeeId);
      if (filterFrom) params.set("from", filterFrom);
      if (filterTo) params.set("to", filterTo);
      if (filterVerification !== "all") {
        params.set("verificationStatus", filterVerification);
      }
      const qs = params.toString();
      const res = await apiFetch(`/api/attendance${qs ? `?${qs}` : ""}`);
      if (!res.ok) {
        setLoadError(
          isAr
            ? "تعذر تحميل سجلات الحضور. يرجى المحاولة مرة أخرى."
            : "Could not load attendance records. Please try again."
        );
        return;
      }
      const json = (await res.json()) as {
        myEmployeeId?: string | null;
        records: AttendanceRecord[];
        employees: EmployeeOption[];
      };
      setMyEmployeeId(json.myEmployeeId ?? null);
      setRecords(json.records ?? []);
      setEmployees(json.employees ?? []);
    } catch {
      setLoadError(
        isAr
          ? "خطأ في الشبكة أثناء تحميل سجلات الحضور."
          : "Network error while loading attendance records."
      );
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }

  useEffect(() => {
    if (session?.access_token) void load(true);
  }, [session?.access_token]);

  const todayIso = new Date().toISOString().slice(0, 10);
  const myTodayRecord = useMemo(
    () =>
      records.find(
        (r) =>
          r.attendance_date === todayIso &&
          (!myEmployeeId || r.employee_id === myEmployeeId)
      ) ?? null,
    [records, todayIso, myEmployeeId]
  );

  const visibleAttendanceRecords = useMemo(() => {
    const base = isHr
      ? records
      : myEmployeeId
        ? records.filter((r) => r.employee_id === myEmployeeId)
        : records;

    if (quickStatusFilter === "all") return base;
    return base.filter(
      (r) => (r.verification_status ?? "pending_verification") === quickStatusFilter
    );
  }, [records, isHr, myEmployeeId, quickStatusFilter]);

  const hasCheckedIn = Boolean(myTodayRecord?.check_in_at);
  const hasCheckedOut = Boolean(myTodayRecord?.check_out_at);

  async function handleClockAction(action: "check_in" | "check_out") {
    setActing(true);
    try {
      const res = await apiFetch("/api/attendance", {
        method: "POST",
        body: JSON.stringify({ action }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        showToast({ message: err.error ?? "Attendance action failed", tone: "error" });
        return;
      }
      showToast({
        message:
          action === "check_in"
            ? isAr
              ? "تم تسجيل الحضور بنجاح"
              : "Checked in using server timestamp"
            : isAr
              ? "تم تسجيل الانصراف وإرساله للمراجعة"
              : "Checked out — submitted for HR verification",
        tone: "success",
      });
      await load();
    } finally {
      setActing(false);
    }
  }

  async function handleVerify(
    recordId: string,
    verificationStatus: VerificationStatus,
    notes?: string
  ) {
    setActing(true);
    try {
      const res = await apiFetch("/api/attendance", {
        method: "PATCH",
        body: JSON.stringify({
          action: "verify",
          recordId,
          verificationStatus,
          notes,
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        showToast({ message: err.error ?? "Verification failed", tone: "error" });
        return false;
      }
      showToast({
        message: isAr
          ? `تم تحديث الحالة إلى ${verificationLabel(verificationStatus, true)}`
          : `Attendance marked as ${verificationLabel(verificationStatus)}`,
        tone: "success",
      });
      await load();
      return true;
    } finally {
      setActing(false);
    }
  }

  async function handleCorrect(e: React.FormEvent) {
    e.preventDefault();
    if (!correctTarget) return;
    setActing(true);
    try {
      const res = await apiFetch("/api/attendance", {
        method: "PATCH",
        body: JSON.stringify({
          action: "correct",
          recordId: correctTarget.id,
          checkInAt: correctCheckIn ? new Date(correctCheckIn).toISOString() : undefined,
          checkOutAt: correctCheckOut ? new Date(correctCheckOut).toISOString() : undefined,
          status: correctStatus,
          correctionReason: correctReason,
        }),
      });
      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        showToast({ message: err.error ?? "Correction failed", tone: "error" });
        return;
      }
      setCorrectTarget(null);
      setCorrectReason("");
      showToast({
        message: isAr
          ? "تم تصحيح السجل وتأكيده وتسجيله في سجل التدقيق"
          : "Attendance corrected, verified, and audit logged",
        tone: "success",
      });
      await load();
    } finally {
      setActing(false);
    }
  }

  function openCorrectModal(r: AttendanceRecord) {
    setCorrectTarget(r);
    setCorrectCheckIn(
      r.check_in_at
        ? new Date(r.check_in_at).toISOString().slice(0, 16)
        : `${r.attendance_date}T09:00`
    );
    setCorrectCheckOut(
      r.check_out_at
        ? new Date(r.check_out_at).toISOString().slice(0, 16)
        : `${r.attendance_date}T17:00`
    );
    setCorrectStatus(r.status);
    setCorrectReason("");
  }

  function exportCsv() {
    const header = [
      "Employee Code",
      "Employee Name",
      "Date",
      "Check In",
      "Check Out",
      "Worked Minutes",
      "Attendance Status",
      "Verification Status",
    ];
    const rows = records.map((r) => [
      r.employees?.employee_code ?? "",
      r.employees?.full_name ?? "Self",
      r.attendance_date,
      r.check_in_at ?? "",
      r.check_out_at ?? "",
      String(r.worked_minutes ?? 0),
      r.status,
      verificationLabel(r.verification_status),
    ]);
    const csv = [header, ...rows]
      .map((row) => row.map((v) => `"${String(v).replace(/"/g, '""')}"`).join(","))
      .join("\n");
    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `attendance-report-${todayIso}.csv`;
    a.click();
    URL.revokeObjectURL(url);
  }

  function renderStatusBadge(status?: VerificationStatus) {
    if (status === "verified") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
          <CheckCircle2 className="h-3.5 w-3.5" />
          {verificationLabel(status, isAr)}
        </span>
      );
    }
    if (status === "correction_required" || status === "rejected") {
      return (
        <span className="inline-flex items-center gap-1.5 rounded-full bg-rose-50 px-3 py-1 text-xs font-semibold text-rose-700">
          <AlertCircle className="h-3.5 w-3.5" />
          {verificationLabel(status, isAr)}
        </span>
      );
    }
    return (
      <span className="inline-flex items-center gap-1.5 rounded-full bg-amber-50 px-3 py-1 text-xs font-semibold text-amber-700">
        <Clock className="h-3.5 w-3.5" />
        {verificationLabel(status, isAr)}
      </span>
    );
  }

  const todayFormatted = new Date().toLocaleDateString(isAr ? "ar-OM" : "en-GB", {
    weekday: "short",
    day: "2-digit",
    month: "short",
    year: "numeric",
  });

  const todayPillLabel = hasCheckedOut
    ? verificationLabel(myTodayRecord?.verification_status, isAr)
    : hasCheckedIn
      ? isAr
        ? "تم تسجيل الحضور"
        : "Checked In"
      : isAr
        ? "لم يتم تسجيل الحضور"
        : "Not Checked In";

  const todayPillClasses = hasCheckedOut
    ? myTodayRecord?.verification_status === "verified"
      ? "bg-emerald-50 text-emerald-700"
      : "bg-amber-50 text-amber-700"
    : hasCheckedIn
      ? "bg-emerald-50 text-emerald-700"
      : "bg-orange-50 text-orange-700";

  const todayDotClasses = hasCheckedOut
    ? myTodayRecord?.verification_status === "verified"
      ? "bg-emerald-500"
      : "bg-amber-500"
    : hasCheckedIn
      ? "bg-emerald-500"
      : "bg-orange-500";

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
          {t.navAttendance}
        </h1>
        <p className="mt-1 text-sm text-slate-500">
          {isAr
            ? "تسجيل ومراجعة وإدارة الحضور."
            : "Record, verify, and manage attendance."}
        </p>
      </div>

      {/* Underline Tabs */}
      {isHr ? (
        <div className="border-b border-slate-200">
          <nav className="-mb-px flex gap-6 overflow-x-auto" aria-label="Attendance tabs">
            <button
              type="button"
              onClick={() => setActiveTab("my")}
              className={`whitespace-nowrap border-b-2 px-1 pb-3 text-sm font-semibold transition-colors ${
                activeTab === "my"
                  ? "border-orange-500 text-orange-600"
                  : "border-transparent text-slate-600 hover:text-slate-900"
              }`}
            >
              {isAr ? "حضوري" : "My Attendance"}
            </button>
            <button
              type="button"
              onClick={() => setActiveTab("verification")}
              className={`whitespace-nowrap border-b-2 px-1 pb-3 text-sm font-semibold transition-colors ${
                activeTab === "verification"
                  ? "border-orange-500 text-orange-600"
                  : "border-transparent text-slate-600 hover:text-slate-900"
              }`}
            >
              {isAr ? "المراجعة والسجل" : "Verification & History"}
            </button>
          </nav>
        </div>
      ) : null}

      <HairlineProgressBar active={syncing} />

      {loadError ? (
        <ErrorState message={loadError} onRetry={() => void load(records.length === 0)} />
      ) : null}

      {activeTab === "my" || !isHr ? (
        <div className="space-y-6">
          {/* Today Card */}
          <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-xs sm:p-6">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-bold text-slate-900">
                  {isAr ? "اليوم" : "Today"}
                </h2>
                <p className="mt-0.5 text-sm text-slate-500">{todayFormatted}</p>
              </div>
              <span
                className={`inline-flex items-center gap-2 rounded-full px-3.5 py-1.5 text-xs font-semibold ${todayPillClasses}`}
              >
                <span className={`h-2 w-2 rounded-full ${todayDotClasses}`} />
                {todayPillLabel}
              </span>
            </div>

            {/* 3-Column Check-In / Check-Out / Working Hours Strip */}
            <div className="mt-4 grid grid-cols-1 divide-y divide-slate-200/70 rounded-2xl border border-slate-100 bg-slate-50/80 sm:grid-cols-3 sm:divide-x sm:divide-y-0 rtl:sm:divide-x-reverse">
              <div className="flex items-center gap-3 p-4">
                <LogIn className="h-4 w-4 shrink-0 text-slate-500" />
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    {isAr ? "وقت الدخول" : "Check-In"}
                  </p>
                  <p className="hr-num mt-0.5 text-base font-bold text-slate-900">
                    {formatShortTime(myTodayRecord?.check_in_at ?? null, locale)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 p-4">
                <LogOut className="h-4 w-4 shrink-0 text-slate-500" />
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    {isAr ? "وقت الخروج" : "Check-Out"}
                  </p>
                  <p className="hr-num mt-0.5 text-base font-bold text-slate-900">
                    {formatShortTime(myTodayRecord?.check_out_at ?? null, locale)}
                  </p>
                </div>
              </div>

              <div className="flex items-center gap-3 p-4">
                <Clock className="h-4 w-4 shrink-0 text-slate-500" />
                <div>
                  <p className="text-xs font-medium text-slate-500">
                    {isAr ? "ساعات العمل" : "Working Hours"}
                  </p>
                  <p className="hr-num mt-0.5 text-base font-bold text-slate-900">
                    {myTodayRecord ? formatDuration(myTodayRecord.worked_minutes) : "0h 0m"}
                  </p>
                </div>
              </div>
            </div>

            {/* Dual Action Buttons */}
            <div className="mt-4 grid grid-cols-1 gap-3 sm:grid-cols-2">
              <ActionButton
                type="button"
                variant="primary"
                loading={acting}
                loadingText={isAr ? "جارٍ التسجيل..." : "Recording..."}
                disabled={hasCheckedIn}
                disabledReason={
                  isAr ? "تم تسجيل دخولك اليوم بالفعل" : "You have already checked in today"
                }
                onClick={() => void handleClockAction("check_in")}
                className="w-full justify-center rounded-xl py-3"
              >
                <LogIn size={16} />
                {t.checkIn}
              </ActionButton>

              <ActionButton
                type="button"
                variant="ghost"
                loading={acting}
                loadingText={isAr ? "جارٍ التسجيل..." : "Recording..."}
                disabled={!hasCheckedIn || hasCheckedOut}
                disabledReason={
                  !hasCheckedIn
                    ? isAr
                      ? "سجّل الدخول أولاً قبل تسجيل الخروج"
                      : "Check in first before checking out"
                    : isAr
                      ? "تم تسجيل خروجك اليوم بالفعل"
                      : "You have already checked out today"
                }
                onClick={() => void handleClockAction("check_out")}
                className="w-full justify-center rounded-xl border border-slate-200 bg-white py-3 text-slate-800 hover:bg-slate-50"
              >
                <LogOut size={16} />
                {t.checkOut}
              </ActionButton>
            </div>
          </div>

          {/* Attendance Records Card */}
          <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-xs sm:p-6">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-lg font-bold text-slate-900">
                {isAr ? "سجلات الحضور" : "Attendance Records"}
              </h2>
              <button
                type="button"
                onClick={() => setQuickFilterOpen((prev) => !prev)}
                aria-label={isAr ? "تصفية السجلات" : "Filter records"}
                className={`inline-flex h-10 w-10 items-center justify-center rounded-xl border transition-colors ${
                  quickFilterOpen || quickStatusFilter !== "all"
                    ? "border-orange-300 bg-orange-50 text-orange-600"
                    : "border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                }`}
              >
                <Filter className="h-4 w-4" />
              </button>
            </div>

            {quickFilterOpen ? (
              <div className="mt-4 flex flex-wrap items-center gap-3 rounded-xl bg-slate-50 p-3">
                <div className="min-w-[200px] flex-1 sm:max-w-xs">
                  <Select
                    value={quickStatusFilter}
                    onChange={(e) => setQuickStatusFilter(e.target.value)}
                    className="w-full rounded-full"
                    aria-label={isAr ? "حالة التحقق" : "Verification status"}
                  >
                    <option value="all">{isAr ? "جميع الحالات" : "All Statuses"}</option>
                    <option value="verified">{isAr ? "مؤكد" : "Verified"}</option>
                    <option value="pending_verification">
                      {isAr ? "قيد المراجعة" : "Pending"}
                    </option>
                    <option value="correction_required">
                      {isAr ? "ملاحظة" : "Anomaly"}
                    </option>
                    <option value="rejected">{isAr ? "مرفوض" : "Rejected"}</option>
                  </Select>
                </div>
                {quickStatusFilter !== "all" ? (
                  <button
                    type="button"
                    onClick={() => setQuickStatusFilter("all")}
                    className="btn-ghost"
                  >
                    {isAr ? "إعادة ضبط" : "Reset"}
                  </button>
                ) : null}
              </div>
            ) : null}

            <div className="mt-4">
              {showSkeleton ? (
                <TableSkeleton rows={5} withAvatar />
              ) : visibleAttendanceRecords.length === 0 ? (
                <EmptyState
                  icon={<Clock3 size={20} />}
                  title={isAr ? "لا توجد سجلات حضور" : "No attendance records"}
                  description={
                    isAr
                      ? "ستظهر سجلات الحضور والانصراف هنا بمجرد تسجيل الدخول."
                      : "Your check-in and check-out records will appear here."
                  }
                />
              ) : (
                <div className="divide-y divide-slate-100">
                  {visibleAttendanceRecords.slice(0, 12).map((r) => {
                    const empName =
                      (isAr ? r.employees?.full_name_ar : null) ??
                      r.employees?.full_name ??
                      (isAr ? "أنا" : "Self");
                    return (
                      <button
                        key={r.id}
                        type="button"
                        onClick={() => setDetailTarget(r)}
                        className="flex w-full items-center justify-between gap-3 py-3.5 text-start transition-colors hover:bg-slate-50/70"
                      >
                        <div className="flex min-w-0 flex-1 items-center gap-3">
                          <Avatar name={empName} />
                          <div className="min-w-0">
                            <p className="truncate text-sm font-semibold text-slate-900">
                              {empName}
                            </p>
                            <p className="text-xs text-slate-500">
                              {r.employees?.employee_code ?? "—"}
                            </p>
                          </div>
                        </div>

                        <div className="hidden text-sm text-slate-600 sm:block">
                          {formatShortDate(r.attendance_date, locale)}
                        </div>

                        <div className="flex items-center gap-2.5">
                          <div className="flex flex-col items-end gap-1 sm:flex-row sm:items-center">
                            <span className="text-xs text-slate-500 sm:hidden">
                              {formatShortDate(r.attendance_date, locale)}
                            </span>
                            {renderStatusBadge(r.verification_status)}
                          </div>
                          <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 rtl:rotate-180" />
                        </div>
                      </button>
                    );
                  })}
                </div>
              )}
            </div>
          </div>
        </div>
      ) : null}

      {/* HR Manager Verification & Company History Tab */}
      {isHr && activeTab === "verification" ? (
        <div className="space-y-4">
          {/* Header with soft orange calendar-check tile */}
          <div className="flex items-start gap-3.5">
            <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
              <CalendarCheck2 className="h-5 w-5" />
            </div>
            <div>
              <h2 className="text-xl font-bold text-slate-900">
                {isAr ? "مراجعة الحضور" : "Attendance Verification"}
              </h2>
              <p className="mt-0.5 text-sm text-slate-500">
                {isAr
                  ? "تحقق من تسجيلات الدخول وأدر التصحيحات."
                  : "Verify check-ins and manage corrections."}
              </p>
            </div>
          </div>

          {/* Collapsible Filters Accordion Card */}
          <div className="rounded-2xl border border-slate-200/80 bg-white shadow-xs">
            <button
              type="button"
              onClick={() => setHrFiltersOpen((prev) => !prev)}
              aria-expanded={hrFiltersOpen}
              className="flex w-full items-center justify-between gap-3 px-4 py-3.5 text-start"
            >
              <div className="flex items-center gap-2.5">
                <Filter className="h-4 w-4 text-slate-500" />
                <span className="text-sm font-semibold text-slate-800">
                  {isAr ? "الفلاتر" : "Filters"}
                </span>
              </div>
              <div className="flex items-center gap-2.5">
                {activeHrFilterCount > 0 ? (
                  <span className="rounded-full bg-orange-50 px-2.5 py-0.5 text-xs font-semibold text-orange-600">
                    {activeHrFilterCount} {isAr ? "نشط" : "active"}
                  </span>
                ) : null}
                <ChevronDown
                  className={`h-4 w-4 text-slate-400 transition-transform duration-200 ${
                    hrFiltersOpen ? "rotate-180" : ""
                  }`}
                />
              </div>
            </button>

            <div className="hr-accordion" data-open={hrFiltersOpen ? "true" : "false"}>
              <div>
                <div className="grid grid-cols-1 gap-3 border-t border-slate-100 p-4 sm:grid-cols-2 lg:grid-cols-4">
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      {isAr ? "الموظف" : "Employee"}
                    </label>
                    <Select
                      value={filterEmployeeId}
                      onChange={(e) => setFilterEmployeeId(e.target.value)}
                      className="w-full"
                    >
                      <option value="">{isAr ? "جميع الموظفين" : "All Employees"}</option>
                      {employees.map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.employee_code} — {emp.full_name}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      {isAr ? "من" : "From"}
                    </label>
                    <input
                      type="date"
                      value={filterFrom}
                      onChange={(e) => setFilterFrom(e.target.value)}
                      className="w-full"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      {isAr ? "إلى" : "To"}
                    </label>
                    <input
                      type="date"
                      value={filterTo}
                      onChange={(e) => setFilterTo(e.target.value)}
                      className="w-full"
                    />
                  </div>
                  <div>
                    <label className="mb-1 block text-xs font-medium text-slate-600">
                      {isAr ? "التحقق" : "Verification"}
                    </label>
                    <Select
                      value={filterVerification}
                      onChange={(e) => setFilterVerification(e.target.value)}
                      className="w-full"
                    >
                      <option value="all">{isAr ? "جميع الحالات" : "All Statuses"}</option>
                      <option value="pending_verification">
                        {isAr ? "قيد المراجعة" : "Pending Verification"}
                      </option>
                      <option value="verified">{isAr ? "مؤكد" : "Verified"}</option>
                      <option value="correction_required">
                        {isAr ? "يتطلب تصحيح" : "Correction Required"}
                      </option>
                      <option value="rejected">{isAr ? "مرفوض" : "Rejected"}</option>
                    </Select>
                  </div>
                </div>
              </div>
            </div>
          </div>

          {/* Primary Apply Filters + Refresh Bar */}
          <div className="flex items-center gap-2.5">
            <ActionButton
              type="button"
              variant="primary"
              loading={syncing}
              onClick={() => void load()}
              className="flex-1 justify-center rounded-xl py-3"
            >
              <Filter size={16} />
              {isAr ? "تطبيق الفلاتر" : "Apply Filters"}
            </ActionButton>
            <button
              type="button"
              onClick={() => {
                setFilterEmployeeId("");
                setFilterFrom("");
                setFilterTo("");
                setFilterVerification("all");
                void load();
              }}
              aria-label={isAr ? "تحديث وإعادة ضبط" : "Refresh and reset filters"}
              className="inline-flex h-11 w-12 shrink-0 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50"
            >
              <RefreshCw className={`h-4 w-4 ${syncing ? "animate-spin" : ""}`} />
            </button>
          </div>

          {/* Results Header + Export CSV */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <h3 className="text-base font-bold text-slate-900">
              {isAr ? "النتائج" : "Results"}{" "}
              <span className="hr-num font-medium text-slate-500">({records.length})</span>
            </h3>
            <div className="flex items-center gap-2">
              <button
                type="button"
                onClick={exportCsv}
                className="inline-flex items-center gap-2 rounded-xl border border-slate-200 bg-white px-3.5 py-2 text-sm font-semibold text-slate-700 transition-colors hover:bg-slate-50"
              >
                <Download size={15} />
                {isAr ? "تصدير CSV" : "Export CSV"}
              </button>
              <button
                type="button"
                onClick={() => setHrFiltersOpen((prev) => !prev)}
                aria-label={isAr ? "خيارات" : "More options"}
                className="inline-flex h-10 w-10 items-center justify-center rounded-xl border border-slate-200 bg-white text-slate-600 transition-colors hover:bg-slate-50"
              >
                <MoreHorizontal className="h-4 w-4" />
              </button>
            </div>
          </div>

          {/* Results Card List */}
          <div className="rounded-2xl border border-slate-100 bg-white px-4 py-1 shadow-xs sm:px-5">
            {showSkeleton ? (
              <div className="py-4">
                <TableSkeleton rows={5} withAvatar />
              </div>
            ) : records.length === 0 ? (
              <div className="py-6">
                <EmptyState
                  icon={<Clock3 size={20} />}
                  title={isAr ? "لا توجد سجلات مطابقة" : "No attendance records match"}
                  description={
                    isAr
                      ? "جرّب تعديل النطاق الزمني أو فلتر الموظف."
                      : "Try adjusting your date range or employee filter."
                  }
                  actionLabel={isAr ? "إعادة ضبط الفلاتر" : "Reset filters"}
                  onAction={() => {
                    setFilterEmployeeId("");
                    setFilterFrom("");
                    setFilterTo("");
                    setFilterVerification("all");
                    void load();
                  }}
                />
              </div>
            ) : (
              <div className="divide-y divide-slate-100">
                {records.map((r) => {
                  const empName =
                    (isAr ? r.employees?.full_name_ar : null) ??
                    r.employees?.full_name ??
                    "Self";
                  return (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => setDetailTarget(r)}
                      className="flex w-full items-center justify-between gap-3 py-3.5 text-start transition-colors hover:bg-slate-50/70"
                    >
                      <div className="flex min-w-0 flex-1 items-center gap-3">
                        <Avatar name={empName} />
                        <div className="min-w-0">
                          <p className="truncate text-sm font-semibold text-slate-900">
                            {empName}
                          </p>
                          <p className="text-xs text-slate-500">
                            {r.employees?.employee_code
                              ? `${r.employees.employee_code} · `
                              : ""}
                            {formatShortDate(r.attendance_date, locale)}
                          </p>
                        </div>
                      </div>

                      <div className="flex items-center gap-2.5">
                        {renderStatusBadge(r.verification_status)}
                        <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 rtl:rotate-180" />
                      </div>
                    </button>
                  );
                })}
              </div>
            )}
          </div>
        </div>
      ) : null}

      {/* Attendance Record Details Modal */}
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
              <div className="flex items-center gap-3">
                <Avatar
                  name={
                    (isAr ? detailTarget.employees?.full_name_ar : null) ??
                    detailTarget.employees?.full_name ??
                    "Self"
                  }
                />
                <div>
                  <h3 className="text-lg font-semibold text-slate-900">
                    {(isAr ? detailTarget.employees?.full_name_ar : null) ??
                      detailTarget.employees?.full_name ??
                      (isAr ? "حضوري" : "My Attendance")}
                  </h3>
                  <p className="text-xs text-slate-500">
                    {detailTarget.employees?.employee_code
                      ? `${detailTarget.employees.employee_code} · `
                      : ""}
                    {formatShortDate(detailTarget.attendance_date, locale)}
                  </p>
                </div>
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
                <span className="text-slate-500">{isAr ? "التحقق" : "Verification"}</span>
                {renderStatusBadge(detailTarget.verification_status)}
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">{isAr ? "وقت الدخول" : "Check-In"}</span>
                <span className="hr-num font-semibold text-slate-900">
                  {formatShortTime(detailTarget.check_in_at, locale)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">{isAr ? "وقت الخروج" : "Check-Out"}</span>
                <span className="hr-num font-semibold text-slate-900">
                  {formatShortTime(detailTarget.check_out_at, locale)}
                </span>
              </div>
              <div className="flex items-center justify-between">
                <span className="text-slate-500">{isAr ? "ساعات العمل" : "Working Hours"}</span>
                <span className="hr-num font-semibold text-slate-900">
                  {formatDuration(detailTarget.worked_minutes)}
                </span>
              </div>
              {detailTarget.verification_notes ? (
                <div className="pt-1">
                  <div className="text-xs font-medium uppercase tracking-wide text-slate-400">
                    {isAr ? "ملاحظات التحقق" : "Verification Notes"}
                  </div>
                  <p className="mt-1 text-slate-700">{detailTarget.verification_notes}</p>
                </div>
              ) : null}
              {detailTarget.correction_reason ? (
                <div className="pt-1">
                  <div className="text-xs font-medium uppercase tracking-wide text-slate-400">
                    {isAr ? "سبب التصحيح" : "Correction Reason"}
                  </div>
                  <p className="mt-1 text-slate-700">{detailTarget.correction_reason}</p>
                </div>
              ) : null}
            </div>

            <div className="mt-5 flex flex-wrap items-center justify-end gap-2">
              {isHr ? (
                <>
                  {detailTarget.verification_status !== "verified" ? (
                    <ActionButton
                      type="button"
                      variant="primary"
                      loading={acting}
                      onClick={async () => {
                        const ok = await handleVerify(detailTarget.id, "verified");
                        if (ok) setDetailTarget(null);
                      }}
                    >
                      <ShieldCheck size={14} />
                      {isAr ? "تأكيد" : "Verify"}
                    </ActionButton>
                  ) : null}
                  <button
                    type="button"
                    onClick={() => {
                      const rec = detailTarget;
                      setDetailTarget(null);
                      setFlagTarget({ record: rec, mode: "correction_required" });
                      setFlagNotes("");
                    }}
                    className="btn-ghost"
                  >
                    {isAr ? "تنبيه / رفض" : "Flag / Reject"}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      const rec = detailTarget;
                      setDetailTarget(null);
                      openCorrectModal(rec);
                    }}
                    className="btn-ghost"
                  >
                    {isAr ? "تصحيح" : "Correct"}
                  </button>
                </>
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

      {/* Flag / Reject Modal */}
      {flagTarget ? (
        <div
          className="hr-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="hr-modal-panel w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-semibold text-slate-900">
              Flag or Reject Attendance
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Record for{" "}
              <strong>{flagTarget.record.employees?.full_name ?? "Employee"}</strong>{" "}
              on {flagTarget.record.attendance_date}.
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block">Decision</label>
                <Select
                  value={flagTarget.mode}
                  onChange={(e) =>
                    setFlagTarget({
                      ...flagTarget,
                      mode: e.target.value as "correction_required" | "rejected",
                    })
                  }
                  className="w-full"
                >
                  <option value="correction_required">Correction Required</option>
                  <option value="rejected">Rejected</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block">Reason / Notes (required)</label>
                <textarea
                  rows={3}
                  required
                  placeholder="Explain what needs correction or why it was rejected..."
                  value={flagNotes}
                  onChange={(e) => setFlagNotes(e.target.value)}
                  className="w-full"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setFlagTarget(null)}
                className="btn-ghost"
              >
                Cancel
              </button>
              <ActionButton
                type="button"
                variant="danger"
                loading={acting}
                disabled={flagNotes.trim().length < 2}
                onClick={async () => {
                  const ok = await handleVerify(
                    flagTarget.record.id,
                    flagTarget.mode,
                    flagNotes.trim()
                  );
                  if (ok) setFlagTarget(null);
                }}
              >
                Save Decision
              </ActionButton>
            </div>
          </div>
        </div>
      ) : null}

      {/* Manual Correction Modal (mandatory reason) */}
      {correctTarget ? (
        <div
          className="hr-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <form
            onSubmit={handleCorrect}
            className="hr-modal-panel w-full max-w-md rounded-2xl bg-white p-6 shadow-xl"
          >
            <h3 className="text-lg font-semibold text-slate-900">
              Correct Attendance Record
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              {correctTarget.employees?.full_name ?? "Employee"} ·{" "}
              {correctTarget.attendance_date}. All corrections are audit logged.
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block">Check-In Time</label>
                <input
                  type="datetime-local"
                  value={correctCheckIn}
                  onChange={(e) => setCorrectCheckIn(e.target.value)}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block">Check-Out Time</label>
                <input
                  type="datetime-local"
                  value={correctCheckOut}
                  onChange={(e) => setCorrectCheckOut(e.target.value)}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block">Attendance Status</label>
                <Select
                  value={correctStatus}
                  onChange={(e) => setCorrectStatus(e.target.value)}
                  className="w-full"
                >
                  <option value="present">Present</option>
                  <option value="late">Late</option>
                  <option value="half_day">Half Day</option>
                  <option value="absent">Absent</option>
                  <option value="on_leave">On Leave</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block">Mandatory Correction Reason</label>
                <textarea
                  rows={3}
                  required
                  placeholder="Why is this attendance record being corrected?"
                  value={correctReason}
                  onChange={(e) => setCorrectReason(e.target.value)}
                  className="w-full"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2.5">
              <button
                type="button"
                onClick={() => setCorrectTarget(null)}
                className="btn-ghost"
              >
                Cancel
              </button>
              <ActionButton
                type="submit"
                variant="primary"
                loading={acting}
                disabled={correctReason.trim().length < 3}
              >
                Save Correction
              </ActionButton>
            </div>
          </form>
        </div>
      ) : null}
    </div>
  );
}
