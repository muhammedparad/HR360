import React, { useEffect, useMemo, useState } from "react";
import { Select } from "../components/Select";
import {
  ActionButton,
  Card,
  CardGridSkeleton,
  EmptyState,
  ErrorState,
  HairlineProgressBar,
  useDelayedSkeleton,
} from "@hr360/ui";
import {
  AlertTriangle,
  ArrowLeft,
  BarChart3,
  Bell,
  Bookmark,
  BookmarkCheck,
  Briefcase,
  CalendarCheck2,
  CalendarDays,
  ChevronRight,
  ClipboardList,
  Download,
  FileText,
  FolderOpen,
  Layers,
  Printer,
  Search,
  Sparkles,
  Trash2,
  Users,
  Wallet,
} from "lucide-react";
import { formatCurrencyAmount } from "@hr360/hr-core";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { type Locale } from "../i18n/translations";
import {
  buildReportResult,
  exportReportCsv,
  printReportPdf,
  REPORT_CATALOG,
  REPORT_CATEGORIES,
  type ReportCategoryId,
  type ReportDef,
  type ReportFilters,
  type ReportPayload,
  type SavedReportConfig,
} from "./reportsCatalog";

const SAVED_REPORTS_KEY = "hr360_saved_reports_v1";

const DEFAULT_FILTERS: ReportFilters = {
  fromDate: "",
  toDate: "",
  departmentId: "",
  employeeId: "",
  status: "all",
  expiryDays: 30,
  search: "",
  comparePrevious: false,
};

const CATEGORY_ICONS: Record<ReportCategoryId, React.ReactNode> = {
  employees: <Users className="h-5 w-5 text-orange-600" />,
  attendance: <CalendarCheck2 className="h-5 w-5 text-orange-600" />,
  leave: <CalendarDays className="h-5 w-5 text-orange-600" />,
  payroll: <Wallet className="h-5 w-5 text-orange-600" />,
  documents: <FolderOpen className="h-5 w-5 text-orange-600" />,
  lifecycle: <Briefcase className="h-5 w-5 text-orange-600" />,
  workforce: <BarChart3 className="h-5 w-5 text-orange-600" />,
  audit: <ClipboardList className="h-5 w-5 text-orange-600" />,
  notifications: <Bell className="h-5 w-5 text-orange-600" />,
  custom: <Layers className="h-5 w-5 text-orange-600" />,
};

type CustomDatasetKey = "employees" | "attendance" | "leave" | "documents" | "payroll" | "audit";

const CUSTOM_DATASET_COLUMNS: Record<
  CustomDatasetKey,
  Array<{ key: string; label: string }>
> = {
  employees: [
    { key: "employee_code", label: "Code" },
    { key: "full_name", label: "Full Name" },
    { key: "department_name", label: "Department" },
    { key: "designation_title", label: "Designation" },
    { key: "employment_type", label: "Type" },
    { key: "employment_status", label: "Status" },
    { key: "hire_date", label: "Hire Date" },
    { key: "work_email", label: "Email" },
  ],
  attendance: [
    { key: "employee_code", label: "Code" },
    { key: "employee_name", label: "Employee" },
    { key: "department_name", label: "Department" },
    { key: "attendance_date", label: "Date" },
    { key: "worked_minutes", label: "Worked (min)" },
    { key: "overtime_minutes", label: "Overtime (min)" },
    { key: "status", label: "Status" },
    { key: "verification_status", label: "Verification" },
  ],
  leave: [
    { key: "employee_code", label: "Code" },
    { key: "employee_name", label: "Employee" },
    { key: "department_name", label: "Department" },
    { key: "leave_type_name", label: "Leave Type" },
    { key: "start_date", label: "Start Date" },
    { key: "end_date", label: "End Date" },
    { key: "total_days", label: "Days" },
    { key: "status", label: "Status" },
  ],
  documents: [
    { key: "employee_code", label: "Code" },
    { key: "employee_name", label: "Employee" },
    { key: "category_name", label: "Category" },
    { key: "title", label: "Title" },
    { key: "document_number", label: "Doc Number" },
    { key: "expiry_date", label: "Expiry Date" },
  ],
  payroll: [
    { key: "employee_code", label: "Code" },
    { key: "employee_name", label: "Employee" },
    { key: "department_name", label: "Department" },
    { key: "basic_salary", label: "Basic" },
    { key: "total_allowances", label: "Allowances" },
    { key: "gross_salary", label: "Gross" },
    { key: "total_deductions", label: "Deductions" },
    { key: "net_salary", label: "Net Salary" },
    { key: "currency", label: "Currency" },
  ],
  audit: [
    { key: "created_at", label: "Timestamp" },
    { key: "action", label: "Action" },
    { key: "resource_type", label: "Resource" },
    { key: "resource_id", label: "Target ID" },
  ],
};

export function ReportsPage({
  locale,
  onNavigate,
}: {
  locale: Locale;
  onNavigate?: (page: string) => void;
}) {
  const isAr = locale === "ar";
  const { apiFetch, hasAnyRole, session } = useAuth();
  const { showToast } = useToast();
  const isHrManager = hasAnyRole(["hr_manager"]);

  const [report, setReport] = useState<ReportPayload | null>(null);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const showSkeleton = useDelayedSkeleton(loading && !report);

  const [viewMode, setViewMode] = useState<"overview" | "categories" | "custom">("overview");
  const [searchQuery, setSearchQuery] = useState("");
  const [selectedCategory, setSelectedCategory] = useState<ReportCategoryId | null>(null);
  const [selectedReport, setSelectedReport] = useState<ReportDef | null>(null);
  const [filters, setFilters] = useState<ReportFilters>(DEFAULT_FILTERS);

  const [savedReports, setSavedReports] = useState<SavedReportConfig[]>(() => {
    try {
      const raw = localStorage.getItem(SAVED_REPORTS_KEY);
      return raw ? (JSON.parse(raw) as SavedReportConfig[]) : [];
    } catch {
      return [];
    }
  });

  // Custom Report Builder state
  const [customName, setCustomName] = useState("");
  const [customDataset, setCustomDataset] = useState<CustomDatasetKey>("employees");
  const [customCols, setCustomCols] = useState<string[]>([
    "employee_code",
    "full_name",
    "department_name",
    "employment_status",
    "hire_date",
  ]);
  const [customGroupBy, setCustomGroupBy] = useState<"none" | "department" | "status">("none");

  async function load(isInitial = false) {
    setErrorMsg(null);
    if (isInitial) setLoading(true);
    else setSyncing(true);
    try {
      const res = await apiFetch("/api/reports");
      if (!res.ok) {
        setErrorMsg(
          isAr ? "تعذر تحميل بيانات التقارير." : "Could not load HR reports. Please try again."
        );
        return;
      }
      setReport((await res.json()) as ReportPayload);
    } catch {
      setErrorMsg(
        isAr ? "خطأ في الشبكة أثناء تحميل التقارير." : "Network error while loading reports."
      );
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }

  useEffect(() => {
    if (session?.access_token) void load(true);
  }, [session?.access_token]);

  useEffect(() => {
    try {
      localStorage.setItem(SAVED_REPORTS_KEY, JSON.stringify(savedReports));
    } catch {
      // ignore storage quota
    }
  }, [savedReports]);

  if (!hasAnyRole(["hr_manager", "line_manager"])) {
    return (
      <Card title={isAr ? "التقارير والتحليلات" : "Reports & Analytics"}>
        <p className="text-sm text-rose-600">
          {isAr
            ? "ليس لديك صلاحية لعرض مركز التقارير."
            : "You do not have permission to view this section."}
        </p>
      </Card>
    );
  }

  const visibleCategories = useMemo(
    () => REPORT_CATEGORIES.filter((c) => isHrManager || !c.hrOnly),
    [isHrManager]
  );

  const visibleCatalog = useMemo(
    () => REPORT_CATALOG.filter((r) => isHrManager || !r.hrOnly),
    [isHrManager]
  );

  const searchMatches = useMemo(() => {
    const q = searchQuery.trim().toLowerCase();
    if (!q) return [];
    return visibleCatalog.filter(
      (r) =>
        r.title.toLowerCase().includes(q) ||
        r.titleAr.includes(q) ||
        r.description.toLowerCase().includes(q) ||
        r.categoryId.toLowerCase().includes(q)
    );
  }, [searchQuery, visibleCatalog]);

  const frequentReports = useMemo(
    () => visibleCatalog.filter((r) => r.frequent),
    [visibleCatalog]
  );

  const activeReportResult = useMemo(() => {
    if (!report || !selectedReport) return null;
    return buildReportResult(selectedReport.id, report, filters);
  }, [report, selectedReport, filters]);

  const customBuilt = useMemo(() => {
    if (!report) return { columns: [] as string[], rows: [] as Array<Array<string | number>> };
    const sourceMap: Record<CustomDatasetKey, Array<Record<string, unknown>>> = {
      employees: report.datasets.employees,
      attendance: report.datasets.attendance,
      leave: report.datasets.leaveRequests,
      documents: report.datasets.documents,
      payroll: report.datasets.payrollRecords,
      audit: report.datasets.auditLogs,
    };
    const rawRows = (sourceMap[customDataset] ?? []).filter((r) => {
      if (
        filters.departmentId &&
        String(r.department_id ?? "") !== filters.departmentId &&
        String(r.department_name ?? "") !== filters.departmentId
      ) {
        return false;
      }
      if (filters.status && filters.status !== "all") {
        const st = String(r.employment_status ?? r.verification_status ?? r.status ?? "");
        if (st !== filters.status) return false;
      }
      return true;
    });

    const colsMeta = CUSTOM_DATASET_COLUMNS[customDataset].filter((c) =>
      customCols.includes(c.key)
    );

    if (customGroupBy !== "none") {
      const groupField =
        customGroupBy === "department"
          ? "department_name"
          : customDataset === "employees"
            ? "employment_status"
            : customDataset === "attendance"
              ? "verification_status"
              : "status";
      const counts = new Map<string, number>();
      for (const r of rawRows) {
        const k = String(r[groupField] ?? "Unspecified");
        counts.set(k, (counts.get(k) ?? 0) + 1);
      }
      return {
        columns: [customGroupBy === "department" ? "Department" : "Status", "Record Count"],
        rows: Array.from(counts.entries()).map(([k, v]) => [k, v]),
      };
    }

    return {
      columns: colsMeta.map((c) => c.label),
      rows: rawRows.map((r) =>
        colsMeta.map((c) => {
          const val = r[c.key];
          return val === null || val === undefined ? "—" : String(val);
        })
      ),
    };
  }, [report, customDataset, customCols, customGroupBy, filters]);

  function openReport(def: ReportDef, customFilters?: ReportFilters) {
    setSelectedReport(def);
    setSelectedCategory(def.categoryId);
    if (customFilters) setFilters(customFilters);
  }

  function saveCurrentReport() {
    if (!selectedReport) return;
    const entry: SavedReportConfig = {
      id: `${selectedReport.id}-${Date.now()}`,
      name: isAr ? selectedReport.titleAr : selectedReport.title,
      reportId: selectedReport.id,
      filters: { ...filters },
      createdAt: new Date().toISOString(),
    };
    setSavedReports((prev) => [entry, ...prev.slice(0, 14)]);
    showToast({
      message: isAr ? "تم حفظ التقرير بنجاح" : "Report configuration saved",
      tone: "success",
    });
  }

  function saveCustomReport() {
    const title = customName.trim() || `Custom ${customDataset} report`;
    const entry: SavedReportConfig = {
      id: `custom-${Date.now()}`,
      name: title,
      reportId: "custom",
      filters: { ...filters },
      createdAt: new Date().toISOString(),
      customConfig: {
        dataset: customDataset,
        columns: customCols,
        groupBy: customGroupBy,
      },
    };
    setSavedReports((prev) => [entry, ...prev.slice(0, 14)]);
    showToast({
      message: isAr ? "تم حفظ التقرير المخصص" : "Custom report saved",
      tone: "success",
    });
  }

  const maxDeptCount = Math.max(
    1,
    ...(report?.trends.departmentDistribution.map((d) => d.count) ?? [1])
  );

  return (
    <div className="space-y-6">
      <HairlineProgressBar active={syncing} />

      {/* Top Header */}
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div>
          <div className="flex flex-wrap items-center gap-2.5">
            <h1 className="text-2xl font-bold text-slate-900 sm:text-3xl">
              {isAr ? "التقارير والتحليلات" : "Reports & Analytics"}
            </h1>
            <span className="rounded-full bg-emerald-50 px-3 py-1 text-xs font-semibold text-emerald-700">
              {isHrManager
                ? isAr
                  ? "مدير الموارد البشرية"
                  : "HR Manager"
                : isAr
                  ? "مدير مباشر"
                  : "Line Manager"}
            </span>
          </div>
          <p className="mt-1 text-sm text-slate-500">
            {isAr
              ? "مركز القرار والتحليلات الشاملة للقوى العاملة وعمليات الموارد البشرية."
              : "Get insights into your workforce and HR operations from one central workspace."}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          <button
            type="button"
            onClick={() => {
              setSelectedReport(null);
              setSelectedCategory(null);
              setViewMode("overview");
            }}
            className={viewMode === "overview" && !selectedReport ? "btn-primary" : "btn-ghost"}
          >
            {isAr ? "نظرة عامة" : "Overview"}
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedReport(null);
              setViewMode("categories");
            }}
            className={viewMode === "categories" && !selectedReport ? "btn-primary" : "btn-ghost"}
          >
            {isAr ? "جميع الفئات (10)" : "All Categories"}
          </button>
          <button
            type="button"
            onClick={() => {
              setSelectedReport(null);
              setSelectedCategory(null);
              setViewMode("custom");
            }}
            className={viewMode === "custom" && !selectedReport ? "btn-primary" : "btn-ghost"}
          >
            <Sparkles size={15} />
            {isAr ? "منشئ التقارير" : "Custom Builder"}
          </button>
        </div>
      </div>

      {errorMsg ? (
        <ErrorState message={errorMsg} onRetry={() => void load(!report)} />
      ) : null}

      {/* Search Bar */}
      {!selectedReport && viewMode !== "custom" ? (
        <div className="relative">
          <Search className="pointer-events-none absolute start-4 top-1/2 h-4 w-4 -translate-y-1/2 text-slate-400" />
          <input
            type="search"
            value={searchQuery}
            onChange={(e) => setSearchQuery(e.target.value)}
            placeholder={
              isAr
                ? "ابحث في التقارير، الفئات، التحليلات..."
                : "Search reports, categories, compliance..."
            }
            className="hr-input-icon w-full rounded-2xl border border-slate-200 bg-white py-3 pe-4 text-sm shadow-xs"
          />
          {searchQuery.trim() ? (
            <div className="mt-2 rounded-2xl border border-slate-200 bg-white p-2 shadow-lg">
              {searchMatches.length === 0 ? (
                <p className="px-3 py-2 text-sm text-slate-500">
                  {isAr ? "لا توجد تقارير مطابقة." : "No matching reports found."}
                </p>
              ) : (
                <div className="divide-y divide-slate-100">
                  {searchMatches.slice(0, 8).map((r) => (
                    <button
                      key={r.id}
                      type="button"
                      onClick={() => {
                        setSearchQuery("");
                        openReport(r);
                      }}
                      className="flex w-full items-center justify-between gap-3 rounded-xl px-3 py-2.5 text-start hover:bg-orange-50/70"
                    >
                      <div>
                        <p className="text-sm font-semibold text-slate-900">
                          {isAr ? r.titleAr : r.title}
                        </p>
                        <p className="text-xs text-slate-500">
                          {isAr ? r.descriptionAr : r.description}
                        </p>
                      </div>
                      <ChevronRight className="h-4 w-4 text-slate-400 rtl:rotate-180" />
                    </button>
                  ))}
                </div>
              )}
            </div>
          ) : null}
        </div>
      ) : null}

      {showSkeleton ? (
        <CardGridSkeleton cards={4} />
      ) : selectedReport && activeReportResult ? (
        /* ================= ACTIVE REPORT VIEWER ================= */
        <div className="space-y-5">
          <div className="flex flex-wrap items-center justify-between gap-3">
            <button
              type="button"
              onClick={() => setSelectedReport(null)}
              className="btn-ghost"
            >
              <ArrowLeft size={16} className="rtl:rotate-180" />
              {isAr ? "العودة للتقارير" : "Back to Reports"}
            </button>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={saveCurrentReport} className="btn-ghost">
                <Bookmark size={16} />
                {isAr ? "حفظ التقرير" : "Save Report"}
              </button>
              <button
                type="button"
                onClick={() => {
                  exportReportCsv(
                    selectedReport.title,
                    activeReportResult.columns,
                    activeReportResult.rows,
                    activeReportResult.totalsRow
                  );
                  showToast({ message: "CSV / Excel export downloaded.", tone: "success" });
                }}
                className="btn-ghost"
              >
                <Download size={16} />
                {isAr ? "تصدير CSV / Excel" : "Export CSV / Excel"}
              </button>
              <ActionButton
                type="button"
                variant="primary"
                onClick={() =>
                  printReportPdf(
                    report?.company.name ?? "HR360",
                    isAr ? selectedReport.titleAr : selectedReport.title,
                    `Period: ${filters.fromDate || "All"} → ${filters.toDate || "All"}`,
                    activeReportResult.columns,
                    activeReportResult.rows,
                    activeReportResult.totalsRow,
                    activeReportResult.summaryCards
                  )
                }
              >
                <Printer size={16} />
                {isAr ? "طباعة / PDF" : "Print / PDF"}
              </ActionButton>
            </div>
          </div>

          <Card
            title={isAr ? selectedReport.titleAr : selectedReport.title}
            subtitle={isAr ? selectedReport.descriptionAr : selectedReport.description}
          >
            {/* Universal Filters */}
            <div className="mb-5 grid grid-cols-1 gap-3 rounded-2xl bg-slate-50 p-4 sm:grid-cols-2 lg:grid-cols-5">
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  {isAr ? "من تاريخ" : "From Date"}
                </label>
                <input
                  type="date"
                  value={filters.fromDate}
                  onChange={(e) => setFilters({ ...filters, fromDate: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  {isAr ? "إلى تاريخ" : "To Date"}
                </label>
                <input
                  type="date"
                  value={filters.toDate}
                  onChange={(e) => setFilters({ ...filters, toDate: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  {isAr ? "القسم" : "Department"}
                </label>
                <Select
                  value={filters.departmentId}
                  onChange={(e) => setFilters({ ...filters, departmentId: e.target.value })}
                  className="w-full"
                >
                  <option value="">{isAr ? "جميع الأقسام" : "All Departments"}</option>
                  {report?.datasets.departments.map((d) => (
                    <option key={d.id} value={d.id}>
                      {isAr ? d.name_ar ?? d.name : d.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-medium text-slate-600">
                  {isAr ? "الموظف" : "Employee"}
                </label>
                <Select
                  value={filters.employeeId}
                  onChange={(e) => setFilters({ ...filters, employeeId: e.target.value })}
                  className="w-full"
                >
                  <option value="">{isAr ? "جميع الموظفين" : "All Employees"}</option>
                  {report?.datasets.employees.map((e) => (
                    <option key={String(e.id)} value={String(e.id)}>
                      {String(e.employee_code ?? "")} — {String(e.full_name ?? "")}
                    </option>
                  ))}
                </Select>
              </div>
              {selectedReport.categoryId === "documents" ? (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    {isAr ? "نافذة الانتهاء" : "Expiry Window"}
                  </label>
                  <Select
                    value={String(filters.expiryDays)}
                    onChange={(e) =>
                      setFilters({ ...filters, expiryDays: Number(e.target.value) })
                    }
                    className="w-full"
                  >
                    <option value="7">7 days</option>
                    <option value="15">15 days</option>
                    <option value="30">30 days</option>
                    <option value="60">60 days</option>
                    <option value="90">90 days</option>
                  </Select>
                </div>
              ) : (
                <div>
                  <label className="mb-1 block text-xs font-medium text-slate-600">
                    {isAr ? "بحث سريع" : "Keyword Filter"}
                  </label>
                  <input
                    type="text"
                    value={filters.search}
                    onChange={(e) => setFilters({ ...filters, search: e.target.value })}
                    placeholder={isAr ? "تصفية النتائج..." : "Filter rows..."}
                    className="w-full"
                  />
                </div>
              )}
            </div>

            {/* Data Quality Warnings */}
            {activeReportResult.warnings.length > 0 ? (
              <div className="mb-4 space-y-2">
                {activeReportResult.warnings.map((w, idx) => (
                  <div
                    key={idx}
                    className="flex items-center gap-2 rounded-xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs font-medium text-amber-800"
                  >
                    <AlertTriangle className="h-4 w-4 shrink-0" />
                    <span>{w}</span>
                  </div>
                ))}
              </div>
            ) : null}

            {/* Summary Strip */}
            {activeReportResult.summaryCards.length > 0 ? (
              <div className="mb-5 grid grid-cols-1 gap-3 sm:grid-cols-3">
                {activeReportResult.summaryCards.map((s) => (
                  <div key={s.label} className="rounded-xl border border-slate-100 bg-slate-50/70 p-3.5">
                    <p className="text-xs font-medium text-slate-500">{s.label}</p>
                    <p className="hr-num mt-1 text-xl font-bold text-slate-900">{s.value}</p>
                  </div>
                ))}
              </div>
            ) : null}

            {/* Report Table */}
            {activeReportResult.rows.length === 0 ? (
              <EmptyState
                icon={<FileText size={20} />}
                title={isAr ? "لا توجد بيانات مطابقة" : "No matching records"}
                description={
                  isAr
                    ? "جرّب تعديل الفلاتر أو النطاق الزمني."
                    : "Try adjusting your filters or date range."
                }
                actionLabel={isAr ? "إعادة ضبط الفلاتر" : "Reset Filters"}
                onAction={() => setFilters(DEFAULT_FILTERS)}
              />
            ) : (
              <div className="table-scroll">
                <table className="w-full text-start">
                  <thead>
                    <tr>
                      {activeReportResult.columns.map((c) => (
                        <th key={c}>{c}</th>
                      ))}
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {activeReportResult.rows.map((row, rIdx) => (
                      <tr key={rIdx} className="hr-row">
                        {row.map((cell, cIdx) => (
                          <td key={cIdx} className="hr-num">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    ))}
                  </tbody>
                  {activeReportResult.totalsRow ? (
                    <tfoot>
                      <tr className="bg-orange-50/70 font-semibold text-slate-900">
                        {activeReportResult.totalsRow.map((cell, idx) => (
                          <td key={idx} className="hr-num">
                            {cell}
                          </td>
                        ))}
                      </tr>
                    </tfoot>
                  ) : null}
                </table>
              </div>
            )}
          </Card>
        </div>
      ) : viewMode === "custom" ? (
        /* ================= CUSTOM REPORT BUILDER ================= */
        <Card
          title={isAr ? "منشئ التقارير المخصصة" : "Custom Report Builder"}
          subtitle={
            isAr
              ? "اختر فئة البيانات والأعمدة والتجميع ثم احفظ أو صدّر التقرير."
              : "Select a dataset, choose columns, group results, and save or export."
          }
        >
          <div className="grid grid-cols-1 gap-4 rounded-2xl bg-slate-50 p-4 md:grid-cols-4">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                {isAr ? "اسم التقرير" : "Report Name"}
              </label>
              <input
                type="text"
                value={customName}
                onChange={(e) => setCustomName(e.target.value)}
                placeholder={isAr ? "مثال: موظفو المبيعات" : "e.g., Active Staff Breakdown"}
                className="w-full"
              />
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                {isAr ? "مصدر البيانات" : "Data Category"}
              </label>
              <Select
                value={customDataset}
                onChange={(e) => {
                  const ds = e.target.value as CustomDatasetKey;
                  setCustomDataset(ds);
                  setCustomCols(CUSTOM_DATASET_COLUMNS[ds].slice(0, 5).map((c) => c.key));
                }}
                className="w-full"
              >
                <option value="employees">Employees</option>
                <option value="attendance">Attendance</option>
                <option value="leave">Leave</option>
                <option value="documents">Documents</option>
                {isHrManager ? <option value="payroll">Payroll</option> : null}
                {isHrManager ? <option value="audit">Audit Logs</option> : null}
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                {isAr ? "تجميع حسب" : "Group By"}
              </label>
              <Select
                value={customGroupBy}
                onChange={(e) =>
                  setCustomGroupBy(e.target.value as "none" | "department" | "status")
                }
                className="w-full"
              >
                <option value="none">None (Detailed rows)</option>
                <option value="department">Department</option>
                <option value="status">Status</option>
              </Select>
            </div>
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                {isAr ? "القسم" : "Department Filter"}
              </label>
              <Select
                value={filters.departmentId}
                onChange={(e) => setFilters({ ...filters, departmentId: e.target.value })}
                className="w-full"
              >
                <option value="">All Departments</option>
                {report?.datasets.departments.map((d) => (
                  <option key={d.id} value={d.id}>
                    {d.name}
                  </option>
                ))}
              </Select>
            </div>
          </div>

          {customGroupBy === "none" ? (
            <div className="mt-4 flex flex-wrap gap-2">
              {CUSTOM_DATASET_COLUMNS[customDataset].map((col) => {
                const active = customCols.includes(col.key);
                return (
                  <button
                    key={col.key}
                    type="button"
                    onClick={() =>
                      setCustomCols((prev) =>
                        active
                          ? prev.filter((k) => k !== col.key)
                          : [...prev, col.key]
                      )
                    }
                    className={`rounded-full px-3 py-1.5 text-xs font-semibold transition-colors ${
                      active
                        ? "bg-orange-500 text-white"
                        : "border border-slate-200 bg-white text-slate-600 hover:bg-slate-50"
                    }`}
                  >
                    {col.label}
                  </button>
                );
              })}
            </div>
          ) : null}

          <div className="mt-4 flex flex-wrap justify-end gap-2">
            <button type="button" onClick={saveCustomReport} className="btn-ghost">
              <Bookmark size={16} />
              {isAr ? "حفظ الإعداد" : "Save Configuration"}
            </button>
            <button
              type="button"
              onClick={() => {
                exportReportCsv(
                  customName.trim() || `custom-${customDataset}`,
                  customBuilt.columns,
                  customBuilt.rows
                );
                showToast({ message: "Custom report exported.", tone: "success" });
              }}
              className="btn-primary"
            >
              <Download size={16} />
              {isAr ? "تصدير CSV" : "Export CSV"}
            </button>
          </div>

          <div className="table-scroll mt-4">
            <table className="w-full text-start">
              <thead>
                <tr>
                  {customBuilt.columns.map((c) => (
                    <th key={c}>{c}</th>
                  ))}
                </tr>
              </thead>
              <tbody className="divide-y divide-slate-100">
                {customBuilt.rows.slice(0, 50).map((row, idx) => (
                  <tr key={idx} className="hr-row">
                    {row.map((cell, cIdx) => (
                      <td key={cIdx} className="hr-num">
                        {cell}
                      </td>
                    ))}
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </Card>
      ) : selectedCategory ? (
        /* ================= CATEGORY DRILLDOWN ================= */
        <div className="space-y-4">
          <button
            type="button"
            onClick={() => setSelectedCategory(null)}
            className="btn-ghost"
          >
            <ArrowLeft size={16} className="rtl:rotate-180" />
            {isAr ? "العودة لجميع الفئات" : "Back to Categories"}
          </button>

          <Card
            title={
              isAr
                ? visibleCategories.find((c) => c.id === selectedCategory)?.titleAr ?? ""
                : visibleCategories.find((c) => c.id === selectedCategory)?.title ?? ""
            }
            subtitle={
              isAr
                ? visibleCategories.find((c) => c.id === selectedCategory)?.subtitleAr
                : visibleCategories.find((c) => c.id === selectedCategory)?.subtitle
            }
          >
            <div className="divide-y divide-slate-100">
              {visibleCatalog
                .filter((r) => r.categoryId === selectedCategory)
                .map((r) => (
                  <button
                    key={r.id}
                    type="button"
                    onClick={() => openReport(r)}
                    className="flex w-full items-center justify-between gap-3 py-3.5 text-start transition-colors hover:bg-slate-50/80"
                  >
                    <div>
                      <p className="text-sm font-semibold text-slate-900">
                        {isAr ? r.titleAr : r.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {isAr ? r.descriptionAr : r.description}
                      </p>
                    </div>
                    <ChevronRight className="h-4 w-4 shrink-0 text-slate-400 rtl:rotate-180" />
                  </button>
                ))}
            </div>
          </Card>
        </div>
      ) : (
        /* ================= OVERVIEW & CATEGORIES HUB ================= */
        <div className="space-y-6">
          {/* Overview KPI Cards */}
          {viewMode === "overview" ? (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-4">
                <div className="stat-card rounded-2xl border border-slate-100 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">
                    {isAr ? "إجمالي الموظفين" : "Total Employees"}
                  </p>
                  <p className="hr-num mt-1.5 text-3xl font-bold text-slate-900">
                    {report?.overview.totalEmployees ?? 0}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {report?.overview.activeEmployees ?? 0}{" "}
                    {isAr ? "موظف نشط" : "active employees"}
                  </p>
                </div>

                <div className="stat-card rounded-2xl border border-slate-100 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">
                    {isAr ? "الحاضرون اليوم" : "Present Today"}
                  </p>
                  <p className="hr-num mt-1.5 text-3xl font-bold text-emerald-600">
                    {report?.overview.presentToday ?? 0}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {isAr ? "حضور مؤكد" : "verified attendance"}
                  </p>
                </div>

                <div className="stat-card rounded-2xl border border-slate-100 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">
                    {isAr ? "إجازات قيد الانتظار" : "Pending Leave"}
                  </p>
                  <p className="hr-num mt-1.5 text-3xl font-bold text-orange-600">
                    {report?.overview.pendingLeave ?? 0}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {isAr ? "بانتظار الموافقة" : "awaiting approval"}
                  </p>
                </div>

                <div className="stat-card rounded-2xl border border-slate-100 bg-white p-5">
                  <p className="text-xs font-medium text-slate-500">
                    {isAr ? "حالة الرواتب" : "Payroll Status"}
                  </p>
                  <p className="mt-1.5 text-2xl font-bold capitalize text-slate-900">
                    {report?.overview.payrollStatus ?? "Draft"}
                  </p>
                  <p className="mt-1 text-xs text-slate-500">
                    {report?.overview.payrollPeriodCode ??
                      (isAr ? "الفترة الحالية" : "Current period")}
                  </p>
                </div>
              </div>

              {/* HR Insights & Pending HR Actions */}
              {report && report.insights.length > 0 ? (
                <Card
                  title={isAr ? "تنبيهات وإجراءات الموارد البشرية" : "HR Insights & Pending Actions"}
                  subtitle={
                    isAr
                      ? "بنود حية تتطلب انتباهاً — انقر للانتقال مباشرة إلى الوحدة المعنية."
                      : "Live operational items requiring attention — click any item to jump straight to the module."
                  }
                >
                  <div className="grid grid-cols-1 gap-3 md:grid-cols-2">
                    {report.insights.map((ins) => (
                      <button
                        key={ins.id}
                        type="button"
                        onClick={() => onNavigate?.(ins.targetPage)}
                        className="flex items-center justify-between gap-3 rounded-xl border border-slate-200/80 bg-slate-50/70 p-3.5 text-start transition-colors hover:border-orange-300 hover:bg-orange-50/50"
                      >
                        <div className="min-w-0">
                          <p className="text-sm font-semibold text-slate-900">{ins.title}</p>
                          <p className="mt-0.5 text-xs text-slate-500">{ins.description}</p>
                        </div>
                        <ChevronRight className="h-4 w-4 shrink-0 text-orange-600 rtl:rotate-180" />
                      </button>
                    ))}
                  </div>
                </Card>
              ) : null}

              {/* Visual Analytics Trends */}
              <div className="grid grid-cols-1 gap-4 lg:grid-cols-2">
                <Card
                  title={isAr ? "توزيع الموظفين حسب الأقسام" : "Department Distribution"}
                  subtitle={isAr ? "التوزيع الحالي للقوى العاملة" : "Current active & total headcount"}
                >
                  <div className="space-y-3">
                    {(report?.trends.departmentDistribution ?? []).map((d) => (
                      <div key={d.name}>
                        <div className="mb-1 flex justify-between text-xs font-medium text-slate-700">
                          <span>{d.name}</span>
                          <span className="hr-num font-bold">{d.count}</span>
                        </div>
                        <div className="h-2.5 overflow-hidden rounded-full bg-slate-100">
                          <div
                            className="h-full rounded-full bg-orange-500"
                            style={{ width: `${Math.round((d.count / maxDeptCount) * 100)}%` }}
                          />
                        </div>
                      </div>
                    ))}
                  </div>
                </Card>

                <Card
                  title={
                    isHrManager
                      ? isAr
                        ? "اتجاه تكاليف الرواتب"
                        : "Payroll Cost Trend"
                      : isAr
                        ? "استخدام الإجازات حسب النوع"
                        : "Leave Usage by Type"
                  }
                  subtitle={
                    isHrManager
                      ? isAr
                        ? "ملخص الفترات المحفوظة"
                        : "Historical period snapshots"
                      : isAr
                        ? "الأيام المعتمدة والمعلقة"
                        : "Approved vs pending days"
                  }
                >
                  {isHrManager && (report?.trends.payrollByPeriod.length ?? 0) > 0 ? (
                    <div className="space-y-3">
                      {report!.trends.payrollByPeriod.map((p) => (
                        <div
                          key={p.periodCode}
                          className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm"
                        >
                          <div>
                            <p className="font-semibold text-slate-900">{p.periodCode}</p>
                            <p className="text-xs capitalize text-slate-500">{p.status}</p>
                          </div>
                          <div className="text-end">
                            <p className="hr-num font-bold text-slate-900">
                              {formatCurrencyAmount(p.net, p.currency)}
                            </p>
                            <p className="hr-num text-xs text-slate-500">
                              Gross:{" "}
                              {formatCurrencyAmount(p.gross, p.currency)}
                            </p>
                          </div>
                        </div>
                      ))}
                    </div>
                  ) : (
                    <div className="space-y-3">
                      {(report?.trends.leaveByType ?? []).map((l) => (
                        <div
                          key={l.type}
                          className="flex items-center justify-between rounded-xl bg-slate-50 px-3.5 py-2.5 text-sm"
                        >
                          <span className="font-medium text-slate-800">{l.type}</span>
                          <span className="hr-num text-xs text-slate-600">
                            <strong>{l.approvedDays}</strong> approved ·{" "}
                            <strong>{l.pendingDays}</strong> pending
                          </span>
                        </div>
                      ))}
                    </div>
                  )}
                </Card>
              </div>
            </>
          ) : null}

          {/* Report Categories Grid (10 Categories) */}
          <div>
            <h2 className="mb-3 text-base font-bold text-slate-900">
              {isAr ? "فئات التقارير" : "Report Categories"}
            </h2>
            <div className="grid grid-cols-1 gap-3.5 sm:grid-cols-2 lg:grid-cols-3">
              {visibleCategories.map((cat) => {
                const count =
                  cat.id === "custom"
                    ? savedReports.length
                    : visibleCatalog.filter((r) => r.categoryId === cat.id).length;
                return (
                  <button
                    key={cat.id}
                    type="button"
                    onClick={() => {
                      if (cat.id === "custom") {
                        setViewMode("custom");
                      } else {
                        setSelectedCategory(cat.id);
                      }
                    }}
                    className="stat-card flex items-start gap-3.5 rounded-2xl border border-slate-200/80 bg-white p-4 text-start transition-all hover:border-orange-300"
                  >
                    <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-50">
                      {CATEGORY_ICONS[cat.id]}
                    </div>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-bold text-slate-900">
                        {isAr ? cat.titleAr : cat.title}
                      </p>
                      <p className="mt-0.5 text-xs text-slate-500">
                        {cat.id === "custom"
                          ? isAr
                            ? `${count} محفوظ`
                            : `${count} saved`
                          : isAr
                            ? `${count} تقارير`
                            : `${count} reports`}
                      </p>
                    </div>
                    <ChevronRight className="mt-1 h-4 w-4 shrink-0 text-slate-400 rtl:rotate-180" />
                  </button>
                );
              })}
            </div>
          </div>

          {/* Frequently Used Reports */}
          <Card title={isAr ? "التقارير الأكثر استخداماً" : "Frequently Used Reports"}>
            <div className="divide-y divide-slate-100">
              {frequentReports.map((r) => (
                <button
                  key={r.id}
                  type="button"
                  onClick={() => openReport(r)}
                  className="flex w-full items-center justify-between gap-3 py-3 text-start transition-colors hover:bg-slate-50/80"
                >
                  <span className="text-sm font-semibold text-slate-800">
                    {isAr ? r.titleAr : r.title}
                  </span>
                  <ChevronRight className="h-4 w-4 text-slate-400 rtl:rotate-180" />
                </button>
              ))}
            </div>
          </Card>

          {/* Saved Reports */}
          <Card
            title={isAr ? "التقارير المحفوظة" : "Saved Reports"}
            subtitle={
              isAr
                ? "تظهر إعدادات التقارير التي تستخدمها بشكل متكرر هنا."
                : "Your frequently used report configurations appear here."
            }
          >
            {savedReports.length === 0 ? (
              <EmptyState
                icon={<BookmarkCheck size={20} />}
                title={isAr ? "لا توجد تقارير محفوظة بعد" : "No saved reports yet"}
                description={
                  isAr
                    ? "افتح أي تقرير واضغط حفظ لإضافته هنا."
                    : "Open any report and click Save Report for one-click access."
                }
              />
            ) : (
              <div className="divide-y divide-slate-100">
                {savedReports.map((s) => (
                  <div
                    key={s.id}
                    className="flex items-center justify-between gap-3 py-3"
                  >
                    <button
                      type="button"
                      onClick={() => {
                        if (s.reportId === "custom" && s.customConfig) {
                          setCustomName(s.name);
                          setCustomDataset(s.customConfig.dataset);
                          setCustomCols(s.customConfig.columns);
                          setCustomGroupBy(s.customConfig.groupBy);
                          setFilters(s.filters);
                          setViewMode("custom");
                          return;
                        }
                        const found = visibleCatalog.find((r) => r.id === s.reportId);
                        if (found) openReport(found, s.filters);
                      }}
                      className="flex-1 text-start"
                    >
                      <p className="text-sm font-semibold text-slate-900 hover:text-orange-600">
                        {s.name}
                      </p>
                      <p className="text-xs text-slate-500">
                        Saved {new Date(s.createdAt).toLocaleDateString()}
                      </p>
                    </button>
                    <button
                      type="button"
                      onClick={() =>
                        setSavedReports((prev) => prev.filter((item) => item.id !== s.id))
                      }
                      aria-label="Delete saved report"
                      className="rounded-lg p-1.5 text-slate-400 hover:bg-rose-50 hover:text-rose-600"
                    >
                      <Trash2 className="h-4 w-4" />
                    </button>
                  </div>
                ))}
              </div>
            )}
          </Card>
        </div>
      )}
    </div>
  );
}
