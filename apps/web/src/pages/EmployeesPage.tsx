import { useEffect, useMemo, useState } from "react";
import { Select } from "../components/Select";
import {
  Avatar,
  EmptyState,
  ErrorState,
  HairlineProgressBar,
  StatusPill,
  TableSkeleton,
  useDelayedSkeleton,
} from "@hr360/ui";
import { ChevronRight, Layers, Mail, Plus, Search, Upload, Users } from "lucide-react";
import {
  EmployeeOnboardingModal,
  type ExistingEmployee,
} from "../components/EmployeeOnboardingModal";
import { EmployeeImportModal } from "../components/EmployeeImportModal";
import { InvitationCentreModal } from "../components/InvitationCentreModal";
import { useAuth } from "../context/AuthContext";
import { TRANSLATIONS, type Locale } from "../i18n/translations";

export function EmployeesPage({ locale }: { locale: Locale }) {
  const t = TRANSLATIONS[locale];
  const isAr = locale === "ar";
  const { apiFetch, hasAnyRole, session } = useAuth();
  const isHr = hasAnyRole(["hr_manager"]);

  const [employees, setEmployees] = useState<ExistingEmployee[]>([]);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const showSkeleton = useDelayedSkeleton(loading && employees.length === 0);
  const [search, setSearch] = useState("");
  const [statusFilter, setStatusFilter] = useState<string>("all");
  const [modalOpen, setModalOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);
  const [invitesOpen, setInvitesOpen] = useState(false);
  const [editingEmployee, setEditingEmployee] =
    useState<ExistingEmployee | null>(null);

  async function loadEmployees() {
    setLoadError(null);
    if (employees.length > 0) setSyncing(true);
    try {
      const res = await apiFetch("/api/employees");
      if (!res.ok) {
        setLoadError(
          isAr
            ? "تعذر تحميل دليل الموظفين. يرجى المحاولة مرة أخرى."
            : "Could not load employee directory. Please try again."
        );
        return;
      }
      const json = (await res.json()) as { employees: ExistingEmployee[] };
      setEmployees(json.employees ?? []);
    } catch {
      setLoadError(
        isAr
          ? "خطأ في الشبكة أثناء تحميل الموظفين."
          : "Network error while loading employees."
      );
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }

  useEffect(() => {
    if (session?.access_token) void loadEmployees();
  }, [session?.access_token]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return employees.filter((e) => {
      if (statusFilter !== "all" && e.employment_status !== statusFilter) {
        return false;
      }
      if (!q) return true;
      return (
        e.full_name.toLowerCase().includes(q) ||
        (e.full_name_ar ?? "").toLowerCase().includes(q) ||
        e.employee_code.toLowerCase().includes(q) ||
        (e.work_email ?? "").toLowerCase().includes(q)
      );
    });
  }, [employees, search, statusFilter]);

  function openCreateModal() {
    setEditingEmployee(null);
    setModalOpen(true);
  }

  function openEditModal(emp: ExistingEmployee) {
    setEditingEmployee(emp);
    setModalOpen(true);
  }

  return (
    <div className="space-y-5">
      <HairlineProgressBar active={syncing} />

      {/* Header with soft orange icon tile */}
      <div className="flex items-start gap-3.5">
        <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
          <Users className="h-5 w-5" />
        </div>
        <div>
          <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
            {t.employeesTitle}
          </h1>
          <p className="mt-0.5 text-sm text-slate-500">
            {isAr
              ? "إدارة وعرض جميع الموظفين."
              : "Manage and view all employees."}
          </p>
        </div>
      </div>

      {/* Full-width Search Bar */}
      <div className="relative">
        <Search className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
        <input
          type="search"
          value={search}
          onChange={(e) => setSearch(e.target.value)}
          placeholder={
            isAr
              ? "ابحث بالاسم أو الرمز أو البريد الإلكتروني..."
              : "Search by name, code or email..."
          }
          className="hr-input-icon w-full rounded-2xl border border-slate-200 bg-white py-3 pe-4 text-sm shadow-xs"
        />
      </div>

      {/* Filter & Add Employee Row */}
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-[190px]">
          <Select
            value={statusFilter}
            onChange={(e) => setStatusFilter(e.target.value)}
            icon={<Layers className="h-4 w-4" />}
            className="w-full"
            aria-label={isAr ? "تصفية حسب الحالة" : "Filter by status"}
          >
            <option value="all">{isAr ? "جميع الحالات" : "All Statuses"}</option>
            <option value="active">{isAr ? "نشط" : "Active"}</option>
            <option value="probation">{isAr ? "فترة تجربة" : "Probation"}</option>
            <option value="on_leave">{isAr ? "في إجازة" : "On Leave"}</option>
            <option value="suspended">{isAr ? "موقوف" : "Suspended"}</option>
            <option value="terminated">{isAr ? "منتهي الخدمة" : "Terminated"}</option>
          </Select>
        </div>

        {isHr ? (
          <div className="flex flex-wrap items-center gap-2">
            <button
              type="button"
              onClick={() => setImportOpen(true)}
              className="btn-ghost"
            >
              <Upload size={16} />
              {isAr ? "استيراد" : "Import"}
            </button>
            <button
              type="button"
              onClick={() => setInvitesOpen(true)}
              className="btn-ghost"
            >
              <Mail size={16} />
              {isAr ? "الدعوات" : "Invitations"}
            </button>
            <button
              type="button"
              onClick={openCreateModal}
              className="btn-primary"
            >
              <Plus size={16} />
              {t.addEmployee}
            </button>
          </div>
        ) : null}
      </div>

      {loadError ? (
        <ErrorState message={loadError} onRetry={() => void loadEmployees()} />
      ) : null}

      {/* Directory Card List */}
      <div className="overflow-hidden rounded-2xl border border-slate-100 bg-white shadow-xs">
        {showSkeleton ? (
          <div className="p-5">
            <TableSkeleton rows={5} withAvatar />
          </div>
        ) : !loading && filtered.length === 0 && !loadError ? (
          <div className="p-6">
            {employees.length === 0 ? (
              <EmptyState
                icon={<Users size={20} />}
                title={isAr ? "لا يوجد موظفون بعد" : "No employees added yet"}
                description={
                  isAr
                    ? "أضف أول موظف لبدء تتبع الحضور والإجازات والرواتب."
                    : "Add your first employee to start tracking attendance, leave, and payroll."
                }
                actionLabel={isHr ? t.addEmployee : undefined}
                onAction={isHr ? openCreateModal : undefined}
              />
            ) : (
              <EmptyState
                icon={<Users size={20} />}
                title={isAr ? "لا توجد نتائج مطابقة" : "No matching employees"}
                description={
                  isAr
                    ? "لا يوجد موظفون يطابقون البحث أو الفلتر الحالي."
                    : "No employees match your current search or status filter."
                }
                actionLabel={isAr ? "مسح الفلاتر" : "Clear filters"}
                onAction={() => {
                  setSearch("");
                  setStatusFilter("all");
                }}
              />
            )}
          </div>
        ) : (
          <div className="hr-fade-in">
            {/* Table Column Strip */}
            <div className="flex items-center gap-4 border-b border-slate-100 bg-slate-50/70 px-5 py-3 text-xs font-semibold uppercase tracking-wider text-slate-400">
              <span className="w-20 shrink-0">{isAr ? "الرمز" : "CODE"}</span>
              <span className="flex-1">{isAr ? "الموظف" : "EMPLOYEE"}</span>
              <span className="hidden sm:inline-block">{isAr ? "الحالة" : "STATUS"}</span>
              {isHr ? <span className="w-5 shrink-0" /> : null}
            </div>

            <div className="divide-y divide-slate-100">
              {filtered.map((emp) => {
                const displayName =
                  isAr && emp.full_name_ar ? emp.full_name_ar : emp.full_name;
                const rowTone =
                  emp.employment_status === "active"
                    ? "healthy"
                    : emp.employment_status === "probation"
                      ? "warning"
                      : "neutral";

                const content = (
                  <>
                    <span className="hr-num w-20 shrink-0 font-mono text-sm font-medium text-slate-600">
                      {emp.employee_code}
                    </span>

                    <div className="flex min-w-0 flex-1 items-center gap-3">
                      <Avatar name={displayName} />
                      <div className="min-w-0">
                        <p className="truncate text-sm font-semibold text-slate-900">
                          {displayName}
                        </p>
                        {emp.work_email ? (
                          <p className="hidden truncate text-xs text-slate-400 sm:block">
                            {emp.work_email}
                          </p>
                        ) : null}
                      </div>
                    </div>

                    <div className="hidden sm:block">
                      <StatusPill label={emp.employment_status} tone={rowTone} />
                    </div>

                    {isHr ? (
                      <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 rtl:rotate-180" />
                    ) : null}
                  </>
                );

                return isHr ? (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => openEditModal(emp)}
                    className="flex w-full items-center gap-4 px-5 py-3.5 text-start transition-colors hover:bg-slate-50/80"
                  >
                    {content}
                  </button>
                ) : (
                  <div
                    key={emp.id}
                    className="flex items-center gap-4 px-5 py-3.5 text-start"
                  >
                    {content}
                  </div>
                );
              })}
            </div>
          </div>
        )}
      </div>

      <EmployeeOnboardingModal
        open={modalOpen}
        editingEmployee={editingEmployee}
        existingEmployees={employees}
        onClose={() => setModalOpen(false)}
        onSaved={loadEmployees}
      />

      <EmployeeImportModal
        open={importOpen}
        locale={locale}
        onClose={() => setImportOpen(false)}
        onImported={loadEmployees}
      />

      <InvitationCentreModal
        open={invitesOpen}
        locale={locale}
        onClose={() => setInvitesOpen(false)}
      />
    </div>
  );
}
