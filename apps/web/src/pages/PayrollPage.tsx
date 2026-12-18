import React, { useEffect, useMemo, useState } from "react";
import { Select } from "../components/Select";
import {
  Card,
  HairlineProgressBar,
  LoadingButton,
  StatusPill,
  TableSkeleton,
  useDelayedSkeleton,
} from "@hr360/ui";
import {
  computePayrollTotals,
  getCurrencyConfig,
  minorUnitsToDecimalString,
  SUPPORTED_CURRENCIES,
  toMinorUnits,
} from "@hr360/hr-core";
import {
  Banknote,
  BarChart3,
  Calendar,
  CalendarDays,
  CheckCircle2,
  ChevronDown,
  ChevronRight,
  CreditCard,
  Download,
  Eye,
  FileText,
  Home,
  Layers,
  MoreHorizontal,
  Plus,
  Printer,
  Scale,
  Search,
  Settings2,
  SlidersHorizontal,
  Upload,
  Users,
  Wallet,
  X,
} from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { TRANSLATIONS, type Locale } from "../i18n/translations";

type PayrollTab =
  | "overview"
  | "runs"
  | "salary-setup"
  | "adjustments"
  | "payments"
  | "payslips"
  | "reports"
  | "settings";

interface PayrollPeriod {
  id: string;
  period_code: string;
  start_date: string;
  end_date: string;
  currency: string;
  status: "draft" | "calculated" | "approved" | "paid";
  approved_at: string | null;
}

interface PayrollRecord {
  id: string;
  payroll_period_id: string;
  employee_id: string;
  currency: string;
  basic_salary: string;
  total_earnings: string;
  total_deductions: string;
  net_salary: string;
  breakdown: {
    earnings?: Array<{ name: string; amount: string | number }>;
    deductions?: Array<{ name: string; amount: string | number }>;
  };
  employees?: {
    full_name: string;
    full_name_ar?: string | null;
    employee_code: string;
    departments?: { name: string } | null;
  } | null;
  payroll_periods?: {
    period_code: string;
    start_date: string;
    end_date: string;
    status: string;
    approved_at: string | null;
  } | null;
}

interface EmployeeItem {
  id: string;
  employee_code: string;
  full_name: string;
  full_name_ar?: string | null;
  department_id: string | null;
}

interface CatalogComponent {
  id: string;
  name: string;
  name_ar: string | null;
  component_type: "earning" | "deduction";
  calculation_method: "fixed" | "variable";
  default_amount: string;
  is_active: boolean;
}

interface SalaryStructureItem {
  id: string;
  employee_id: string;
  currency: string;
  basic_salary: string;
  effective_from: string;
  is_active: boolean;
  created_at: string;
  salary_components: Array<{
    id: string;
    name: string;
    component_type: "earning" | "deduction";
    amount: string;
  }>;
  employees?: {
    id: string;
    full_name: string;
    employee_code: string;
  } | null;
}

interface PayrollSettings {
  frequency: "monthly";
  currency: string;
  paymentDay?: number;
  workingDaysPerMonth?: number;
  workingHoursPerDay?: number;
  cutoffDay?: number;
  overtimeMultiplier?: number;
  unpaidLeaveDeductionPolicy?: "prorated_daily" | "none" | "manual_adjustment";
  requireApprovalBeforeLock: boolean;
  requireSecondReviewer?: boolean;
  autoPublishPayslips: boolean;
}

interface PayrollAdjustmentItem {
  id: string;
  payroll_period_id: string;
  employee_id: string;
  component_name: string;
  adjustment_type: "earning" | "deduction";
  category: string;
  amount: string;
  description: string;
  status: "pending" | "approved" | "rejected";
  employees?: { full_name: string; employee_code: string } | null;
  payroll_periods?: { period_code: string } | null;
}

interface PayrollPaymentItem {
  id: string;
  payroll_period_id: string;
  payroll_record_id: string;
  employee_id: string;
  currency: string;
  net_amount: string;
  payment_method: "bank_transfer" | "cash" | "other";
  payment_date: string | null;
  transaction_reference: string | null;
  status: "awaiting_payment" | "processing" | "paid" | "failed" | "on_hold";
  notes: string | null;
  employees?: { full_name: string; employee_code: string } | null;
  payroll_periods?: { period_code: string } | null;
}

const MONTHS = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
];

function getMonthBounds(year: number, monthIndex: number) {
  const mm = String(monthIndex + 1).padStart(2, "0");
  const lastDay = new Date(year, monthIndex + 1, 0).getDate();
  return {
    periodCode: `${year}-${mm}`,
    startDate: `${year}-${mm}-01`,
    endDate: `${year}-${mm}-${String(lastDay).padStart(2, "0")}`,
  };
}

function statusTone(status: string) {
  if (status === "paid") return "healthy" as const;
  if (status === "approved") return "warning" as const;
  return "neutral" as const;
}

export function PayrollPage({ locale }: { locale: Locale }) {
  const t = TRANSLATIONS[locale];
  const { apiFetch, hasAnyRole, session } = useAuth();
  const { showToast } = useToast();
  const isHrAdmin = hasAnyRole(["hr_manager"]);
  const isHr = isHrAdmin || hasAnyRole(["hr_manager"]);
  const [generating, setGenerating] = useState(false);
  const [reconcilingBulk, setReconcilingBulk] = useState(false);
  const [bulkModalOpen, setBulkModalOpen] = useState(false);
  const [bulkPeriodId, setBulkPeriodId] = useState("");
  const [bulkRows, setBulkRows] = useState<
    Array<{
      employeeCode: string;
      status: "awaiting_payment" | "processing" | "paid" | "failed" | "on_hold";
      paymentMethod: "bank_transfer" | "cash" | "other";
      paymentDate?: string;
      transactionReference?: string;
      notes?: string;
    }>
  >([]);

  const [tab, setTab] = useState<PayrollTab>(isHr ? "overview" : "payslips");
  const [moreMenuOpen, setMoreMenuOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const showSkeleton = useDelayedSkeleton(loading && (tab === "overview" || tab === "runs"));

  const [periods, setPeriods] = useState<PayrollPeriod[]>([]);
  const [records, setRecords] = useState<PayrollRecord[]>([]);
  const [structures, setStructures] = useState<SalaryStructureItem[]>([]);
  const [catalog, setCatalog] = useState<CatalogComponent[]>([]);
  const [adjustments, setAdjustments] = useState<PayrollAdjustmentItem[]>([]);
  const [payments, setPayments] = useState<PayrollPaymentItem[]>([]);
  const [employees, setEmployees] = useState<EmployeeItem[]>([]);
  const [departments, setDepartments] = useState<Record<string, string>>({});
  const [settings, setSettings] = useState<PayrollSettings>({
    frequency: "monthly",
    currency: "OMR",
    paymentDay: 28,
    workingDaysPerMonth: 22,
    workingHoursPerDay: 8,
    cutoffDay: 25,
    overtimeMultiplier: 1.25,
    unpaidLeaveDeductionPolicy: "prorated_daily",
    requireApprovalBeforeLock: true,
    requireSecondReviewer: false,
    autoPublishPayslips: false,
  });

  // Adjustments & Payments form states
  const [adjForm, setAdjForm] = useState({
    payrollPeriodId: "",
    employeeId: "",
    componentName: "",
    adjustmentType: "earning" as "earning" | "deduction",
    category: "bonus",
    amount: "",
    description: "",
  });
  const [editingPayment, setEditingPayment] = useState<PayrollPaymentItem | null>(null);
  const [payForm, setPayForm] = useState({
    paymentMethod: "bank_transfer" as "bank_transfer" | "cash" | "other",
    paymentDate: new Date().toISOString().slice(0, 10),
    transactionReference: "",
    status: "paid" as "awaiting_payment" | "processing" | "paid" | "failed" | "on_hold",
    notes: "",
  });

  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  // Payroll Runs state
  const now = new Date();
  const [runYear, setRunYear] = useState(now.getFullYear());
  const [runMonth, setRunMonth] = useState(now.getMonth());
  const [selectedEmpIds, setSelectedEmpIds] = useState<string[]>([]);
  const [activePeriodId, setActivePeriodId] = useState<string>("");
  const [inspectRecord, setInspectRecord] = useState<PayrollRecord | null>(null);
  const [confirmDecision, setConfirmDecision] = useState<{
    period: PayrollPeriod;
    nextStatus: "approved" | "paid";
  } | null>(null);

  // Salary Setup state
  const [empSearch, setEmpSearch] = useState("");
  const [setupEmpId, setSetupEmpId] = useState("");
  const [basicSalary, setBasicSalary] = useState("850.000");
  const [effectiveFrom, setEffectiveFrom] = useState(
    new Date().toISOString().slice(0, 10)
  );
  const [compAmounts, setCompAmounts] = useState<Record<string, string>>({});
  const [setupErrors, setSetupErrors] = useState<Record<string, string>>({});

  // Payslips state
  const [payslipPreview, setPayslipPreview] = useState<PayrollRecord | null>(
    null
  );
  const [revealedIds, setRevealedIds] = useState<Record<string, boolean>>({});

  // Settings state
  const [newCompName, setNewCompName] = useState("");
  const [newCompType, setNewCompType] = useState<"earning" | "deduction">(
    "earning"
  );
  const [newCompMethod, setNewCompMethod] = useState<"fixed" | "variable">(
    "fixed"
  );
  const [newCompDefault, setNewCompDefault] = useState("0.000");

  async function loadAll() {
    if (periods.length > 0) setSyncing(true);
    try {
      const [pRes, eRes, oRes] = await Promise.all([
        apiFetch("/api/payroll"),
        isHr ? apiFetch("/api/employees") : Promise.resolve(null),
        isHr ? apiFetch("/api/org") : Promise.resolve(null),
      ]);

      if (pRes.ok) {
        const pJson = (await pRes.json()) as {
          periods: PayrollPeriod[];
          records: PayrollRecord[];
          structures: SalaryStructureItem[];
          catalog: CatalogComponent[];
          adjustments?: PayrollAdjustmentItem[];
          payments?: PayrollPaymentItem[];
          payrollSettings: PayrollSettings | null;
        };
        setPeriods(pJson.periods ?? []);
        setRecords(pJson.records ?? []);
        setStructures(pJson.structures ?? []);
        setCatalog(pJson.catalog ?? []);
        setAdjustments(pJson.adjustments ?? []);
        setPayments(pJson.payments ?? []);
        if (pJson.payrollSettings) setSettings(pJson.payrollSettings);
        if (!activePeriodId && pJson.periods?.[0]?.id) {
          setActivePeriodId(pJson.periods[0].id);
        }
        if (!adjForm.payrollPeriodId && pJson.periods?.[0]?.id) {
          setAdjForm((a) => ({ ...a, payrollPeriodId: pJson.periods[0]!.id }));
        }
      }

      if (eRes && eRes.ok) {
        const eJson = (await eRes.json()) as { employees: EmployeeItem[] };
        setEmployees(eJson.employees ?? []);
      }

      if (oRes && oRes.ok) {
        const oJson = (await oRes.json()) as {
          departments: Array<{ id: string; name: string }>;
        };
        const map: Record<string, string> = {};
        for (const d of oJson.departments ?? []) map[d.id] = d.name;
        setDepartments(map);
      }
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }

  useEffect(() => {
    if (session?.access_token) void loadAll();
  }, [session?.access_token]);

  const activeStructureByEmp = useMemo(() => {
    const map = new Map<string, SalaryStructureItem>();
    for (const s of structures) {
      if (s.is_active && !map.has(s.employee_id)) {
        map.set(s.employee_id, s);
      }
    }
    return map;
  }, [structures]);

  // Populate Salary Setup form when employee changes
  useEffect(() => {
    if (!setupEmpId) return;
    const existing = activeStructureByEmp.get(setupEmpId);
    const nextAmounts: Record<string, string> = {};
    for (const c of catalog.filter((x) => x.is_active)) {
      const matched = existing?.salary_components.find(
        (sc) => sc.name === c.name
      );
      nextAmounts[c.id] = matched ? matched.amount : c.default_amount;
    }
    setBasicSalary(existing ? existing.basic_salary : "850.000");
    setEffectiveFrom(
      existing ? existing.effective_from : new Date().toISOString().slice(0, 10)
    );
    setCompAmounts(nextAmounts);
    setSetupErrors({});
  }, [setupEmpId, catalog, activeStructureByEmp]);

  const runBounds = useMemo(
    () => getMonthBounds(runYear, runMonth),
    [runYear, runMonth]
  );

  const duplicatePeriodExists = useMemo(
    () => periods.some((p) => p.period_code === runBounds.periodCode),
    [periods, runBounds.periodCode]
  );

  const activePeriod = useMemo(
    () => periods.find((p) => p.id === activePeriodId) ?? periods[0] ?? null,
    [periods, activePeriodId]
  );

  const periodRecords = useMemo(() => {
    if (!activePeriod) return [];
    return records.filter((r) => r.payroll_period_id === activePeriod.id);
  }, [records, activePeriod]);

  // Exact minor-unit dashboard totals (no JS float drift)
  const dashboardTotals = useMemo(() => {
    const cur = activePeriod?.currency ?? settings.currency ?? "OMR";
    let grossMinor = 0;
    let dedMinor = 0;
    let netMinor = 0;
    for (const r of periodRecords) {
      grossMinor += toMinorUnits(r.total_earnings, cur);
      dedMinor += toMinorUnits(r.total_deductions, cur);
      netMinor += toMinorUnits(r.net_salary, cur);
    }
    return {
      currency: cur,
      gross: minorUnitsToDecimalString(grossMinor, cur),
      deductions: minorUnitsToDecimalString(dedMinor, cur),
      net: minorUnitsToDecimalString(netMinor, cur),
    };
  }, [periodRecords, activePeriod, settings.currency]);

  // Salary Setup Live Preview (exact decimal math)
  const setupPreview = useMemo(() => {
    const activeCat = catalog.filter((c) => c.is_active);
    const earnings = activeCat
      .filter((c) => c.component_type === "earning")
      .map((c) => ({
        name: c.name,
        amount: compAmounts[c.id] || "0.000",
      }));
    const deductions = activeCat
      .filter((c) => c.component_type === "deduction")
      .map((c) => ({
        name: c.name,
        amount: compAmounts[c.id] || "0.000",
      }));
    try {
      return {
        valid: true as const,
        ...computePayrollTotals({
          currency: settings.currency,
          basicSalary: basicSalary || "0.000",
          earnings,
          deductions,
        }),
        earnings,
        deductions,
      };
    } catch {
      return {
        valid: false as const,
        basicSalary: "0.000",
        totalEarnings: "0.000",
        totalDeductions: "0.000",
        netSalary: "0.000",
        earnings,
        deductions,
      };
    }
  }, [catalog, compAmounts, basicSalary, settings.currency]);

  const filteredEmployees = useMemo(() => {
    const q = empSearch.trim().toLowerCase();
    if (!q) return employees;
    return employees.filter(
      (e) =>
        e.full_name.toLowerCase().includes(q) ||
        e.employee_code.toLowerCase().includes(q)
    );
  }, [employees, empSearch]);

  async function handleSaveStructure(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setErrorMsg(null);
    const errs: Record<string, string> = {};
    if (!setupEmpId) errs.employee = "Please select an employee first.";
    if (!/^\d+(?:\.\d{1,3})?$/.test(basicSalary.trim())) {
      errs.basicSalary = `Enter a valid ${settings.currency} amount (up to ${getCurrencyConfig(settings.currency).decimalPlaces} decimals).`;
    }
    if (!effectiveFrom) errs.effectiveFrom = "Select an effective date.";
    if (Object.keys(errs).length > 0) {
      setSetupErrors(errs);
      return;
    }

    const components = [
      ...setupPreview.earnings.filter((x) => Number(x.amount) > 0).map((x) => ({
        name: x.name,
        componentType: "earning" as const,
        amount: x.amount,
      })),
      ...setupPreview.deductions.filter((x) => Number(x.amount) > 0).map((x) => ({
        name: x.name,
        componentType: "deduction" as const,
        amount: x.amount,
      })),
    ];

    const res = await apiFetch("/api/payroll", {
      method: "POST",
      body: JSON.stringify({
        action: "set_structure",
        employeeId: setupEmpId,
        currency: settings.currency,
        basicSalary,
        effectiveFrom,
        components,
      }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setErrorMsg(json.error ?? "Could not save salary structure.");
      return;
    }
    setNotice("Salary structure saved successfully.");
    await loadAll();
  }

  async function handleGenerateRun() {
    setNotice(null);
    setErrorMsg(null);
    if (duplicatePeriodExists) {
      const msg = `A payroll run for ${runBounds.periodCode} already exists. Select a different month or review the existing run below.`;
      setErrorMsg(msg);
      showToast({ message: msg, tone: "warning" });
      return;
    }
    const eligibleIds =
      selectedEmpIds.length > 0
        ? selectedEmpIds
        : employees
            .filter((e) => activeStructureByEmp.has(e.id))
            .map((e) => e.id);

    if (eligibleIds.length === 0) {
      const msg =
        "No eligible employees have a configured salary structure yet. Go to Salary Structures to set at least one employee salary first.";
      setErrorMsg(msg);
      showToast({ message: msg, tone: "warning" });
      return;
    }

    setGenerating(true);
    try {
      const res = await apiFetch("/api/payroll", {
        method: "POST",
        body: JSON.stringify({
          action: "generate_run",
          periodCode: runBounds.periodCode,
          startDate: runBounds.startDate,
          endDate: runBounds.endDate,
          currency: settings.currency,
          employeeIds: eligibleIds,
        }),
      });

      const json = (await res.json()) as {
        error?: string;
        period?: PayrollPeriod;
        generatedCount?: number;
      };
      if (!res.ok) {
        const msg = json.error ?? "Could not generate payroll run.";
        setErrorMsg(msg);
        showToast({ message: msg, tone: "error" });
        return;
      }
      if (json.period?.id) setActivePeriodId(json.period.id);
      const okMsg = `Draft payroll generated for ${json.generatedCount ?? eligibleIds.length} employee(s) (${runBounds.periodCode}).`;
      setNotice(okMsg);
      showToast({ message: okMsg, tone: "success" });
      await loadAll();
    } catch {
      const msg = "Network error while generating payroll run.";
      setErrorMsg(msg);
      showToast({ message: msg, tone: "error" });
    } finally {
      setGenerating(false);
    }
  }

  async function handleConfirmDecision() {
    if (!confirmDecision) return;
    setNotice(null);
    setErrorMsg(null);
    const res = await apiFetch("/api/payroll", {
      method: "PATCH",
      body: JSON.stringify({
        periodId: confirmDecision.period.id,
        status: confirmDecision.nextStatus,
      }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setErrorMsg(json.error ?? "Unable to update payroll status.");
      setConfirmDecision(null);
      return;
    }
    setNotice(
      confirmDecision.nextStatus === "approved"
        ? `Payroll ${confirmDecision.period.period_code} approved and locked. Payslips are now available.`
        : `Payroll ${confirmDecision.period.period_code} marked as Paid.`
    );
    setConfirmDecision(null);
    await loadAll();
  }

  async function handleAddCatalogItem(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setErrorMsg(null);
    const res = await apiFetch("/api/payroll", {
      method: "POST",
      body: JSON.stringify({
        action: "upsert_catalog",
        name: newCompName.trim(),
        componentType: newCompType,
        calculationMethod: newCompMethod,
        defaultAmount: newCompDefault || "0.000",
        isActive: true,
      }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setErrorMsg(json.error ?? "Could not add salary component.");
      return;
    }
    setNewCompName("");
    setNewCompDefault("0.000");
    setNotice("Salary component added to catalog.");
    await loadAll();
  }

  async function handleToggleCatalogItem(item: CatalogComponent) {
    const res = await apiFetch("/api/payroll", {
      method: "POST",
      body: JSON.stringify({
        action: "upsert_catalog",
        id: item.id,
        name: item.name,
        componentType: item.component_type,
        calculationMethod: item.calculation_method,
        defaultAmount: item.default_amount,
        isActive: !item.is_active,
      }),
    });
    if (res.ok) await loadAll();
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    setNotice(null);
    setErrorMsg(null);
    const res = await apiFetch("/api/payroll", {
      method: "POST",
      body: JSON.stringify({ action: "update_settings", ...settings }),
    });
    const json = (await res.json()) as { error?: string };
    if (!res.ok) {
      setErrorMsg(json.error ?? "Could not save payroll settings.");
      return;
    }
    setNotice("Payroll settings saved.");
  }

  const eligiblePayslips = useMemo(() => {
    return records.filter(
      (r) =>
        r.payroll_periods?.status === "approved" ||
        r.payroll_periods?.status === "paid"
    );
  }, [records]);

  const selectedEmployeeObj = employees.find((e) => e.id === setupEmpId);
  const selectedEmpHistory = structures.filter(
    (s) => s.employee_id === setupEmpId
  );

  return (
    <div className="space-y-6">
      <HairlineProgressBar active={syncing} />

      <div className="page-heading">
        <div>
          <div className="eyebrow">
            <Wallet size={15} /> {t.navPayroll}
          </div>
          <h1>Payroll Management</h1>
          <p>
            Manage employee salaries, run monthly payroll, approve payouts and
            view payroll insights.
          </p>
        </div>
      </div>

      {errorMsg ? (
        <div className="auth-alert" role="alert">
          {errorMsg}
        </div>
      ) : null}
      {notice ? (
        <div className="notice" role="status">
          <CheckCircle2 size={16} />
          <span>{notice}</span>
          <button
            type="button"
            aria-label="Dismiss"
            onClick={() => setNotice(null)}
          >
            <X size={15} />
          </button>
        </div>
      ) : null}

      {/* Section Navigation Tabs (Icon-above-label underline tabs + More menu) */}
      {isHr ? (
        <div className="relative border-b border-slate-200">
          <nav
            className="-mb-px flex items-end justify-between gap-2 overflow-x-auto sm:justify-start sm:gap-7"
            aria-label="Payroll sections"
          >
            {(
              [
                ["overview", "Overview", Home],
                ["salary-setup", "Salary", Layers],
                ["runs", "Runs", Calendar],
                ["adjustments", "Adjustments", SlidersHorizontal],
                ["payments", "Payments", CreditCard],
              ] as const
            ).map(([key, label, Icon]) => {
              const active = tab === key;
              return (
                <button
                  key={key}
                  type="button"
                  onClick={() => {
                    setTab(key);
                    setMoreMenuOpen(false);
                  }}
                  className={`relative flex shrink-0 flex-col items-center gap-1.5 px-2 pb-3 pt-1 text-xs font-semibold transition-colors sm:text-sm ${
                    active
                      ? "text-orange-600"
                      : "text-slate-600 hover:text-slate-900"
                  }`}
                >
                  <Icon className="h-4 w-4" />
                  <span>{label}</span>
                  {active ? (
                    <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-orange-500" />
                  ) : null}
                </button>
              );
            })}

            <div className="relative shrink-0">
              <button
                type="button"
                onClick={() => setMoreMenuOpen((prev) => !prev)}
                aria-expanded={moreMenuOpen}
                className={`relative flex flex-col items-center gap-1.5 px-2 pb-3 pt-1 text-xs font-semibold transition-colors sm:text-sm ${
                  tab === "payslips" || tab === "reports" || tab === "settings"
                    ? "text-orange-600"
                    : "text-slate-600 hover:text-slate-900"
                }`}
              >
                <MoreHorizontal className="h-4 w-4" />
                <span className="inline-flex items-center gap-0.5">
                  More <ChevronDown className="h-3.5 w-3.5" />
                </span>
                {tab === "payslips" || tab === "reports" || tab === "settings" ? (
                  <span className="absolute inset-x-0 bottom-0 h-0.5 rounded-full bg-orange-500" />
                ) : null}
              </button>

              {moreMenuOpen ? (
                <div className="hr-dropdown-menu absolute end-0 top-full z-40 mt-2 w-48 rounded-2xl border border-slate-200/90 bg-white/98 p-1.5 shadow-xl backdrop-blur-md">
                  {(
                    [
                      ["payslips", "Payslips", FileText],
                      ["reports", "Reports", BarChart3],
                      ["settings", "Payroll Settings", Settings2],
                    ] as const
                  ).map(([key, label, Icon]) => (
                    <button
                      key={key}
                      type="button"
                      onClick={() => {
                        setTab(key);
                        setMoreMenuOpen(false);
                      }}
                      className={`flex w-full items-center gap-2.5 rounded-xl px-3 py-2.5 text-start text-sm font-medium transition-colors ${
                        tab === key
                          ? "bg-orange-50 font-semibold text-orange-700"
                          : "text-slate-700 hover:bg-orange-50/60 hover:text-slate-900"
                      }`}
                    >
                      <Icon className="h-4 w-4" />
                      <span>{label}</span>
                    </button>
                  ))}
                </div>
              ) : null}
            </div>
          </nav>
        </div>
      ) : null}

      {/* TAB 0: OVERVIEW */}
      {tab === "overview" && isHr ? (
        <div className="space-y-5">
          {/* 3-Column Summary Strip */}
          {(() => {
            const latestPeriod = periods[0] ?? activePeriod;
            const latestRecs = latestPeriod
              ? records.filter((r) => r.payroll_period_id === latestPeriod.id)
              : periodRecords;
            const cfg = getCurrencyConfig(latestPeriod?.currency ?? settings.currency);
            const grossMinor = latestRecs.reduce(
              (acc, r) =>
                acc +
                toMinorUnits(r.basic_salary, cfg.code) +
                toMinorUnits(r.total_earnings, cfg.code),
              0
            );
            const grossDisplay = `${cfg.symbol} ${minorUnitsToDecimalString(grossMinor, cfg.code)}`;
            const statusText = latestPeriod?.status ?? "draft";
            const statusClass =
              statusText === "paid"
                ? "bg-emerald-50 text-emerald-700"
                : statusText === "approved"
                  ? "bg-slate-100 text-slate-700"
                  : "bg-orange-50 text-orange-700";

            return (
              <div className="grid grid-cols-3 divide-x divide-slate-200/70 rounded-2xl border border-slate-100 bg-white p-5 shadow-xs rtl:divide-x-reverse">
                <div className="px-2 sm:px-4">
                  <p className="hr-num text-xl font-bold text-slate-900 sm:text-2xl">
                    {employees.length}
                  </p>
                  <p className="mt-1 text-xs font-medium text-slate-500">
                    Employees
                  </p>
                </div>
                <div className="px-3 sm:px-5">
                  <p className="hr-num truncate text-xl font-bold text-slate-900 sm:text-2xl">
                    {grossDisplay}
                  </p>
                  <p className="mt-1 text-xs font-medium text-slate-500">
                    This Month (Gross)
                  </p>
                </div>
                <div className="px-3 sm:px-5">
                  <span
                    className={`inline-block rounded-full px-3 py-1 text-xs font-semibold capitalize ${statusClass}`}
                  >
                    {statusText}
                  </span>
                  <p className="mt-1.5 text-xs font-medium text-slate-500">
                    Current Status
                  </p>
                </div>
              </div>
            );
          })()}

          {/* Start a Payroll Run Banner Card */}
          <button
            type="button"
            onClick={() => setTab("runs")}
            className="stat-card flex w-full items-center justify-between gap-4 rounded-2xl border border-slate-100 bg-white p-5 text-start shadow-xs transition-all hover:border-orange-300"
          >
            <div className="flex items-center gap-4">
              <div className="flex h-11 w-11 shrink-0 items-center justify-center rounded-xl bg-orange-50 text-orange-600">
                <Calendar className="h-5 w-5" />
              </div>
              <div>
                <p className="text-base font-bold text-slate-900">
                  Start a Payroll Run
                </p>
                <p className="mt-0.5 text-sm text-slate-500">
                  Create a new monthly payroll for all eligible employees.
                </p>
              </div>
            </div>
            <ChevronRight className="h-5 w-5 shrink-0 text-slate-400 rtl:rotate-180" />
          </button>

          {/* Recent Payroll Runs Card */}
          <div className="rounded-2xl border border-slate-100 bg-white p-5 shadow-xs">
            <div className="flex items-center justify-between gap-3">
              <h2 className="text-base font-bold text-slate-900">
                Recent Payroll Runs
              </h2>
              <button
                type="button"
                onClick={() => setTab("runs")}
                className="text-sm font-semibold text-orange-600 hover:text-orange-700"
              >
                View All
              </button>
            </div>

            {periods.length === 0 ? (
              <p className="mt-4 text-sm text-slate-500">
                No payroll runs generated yet. Click “Start a Payroll Run” above
                to begin.
              </p>
            ) : (
              <div className="mt-3 divide-y divide-slate-100">
                {periods.slice(0, 5).map((p) => {
                  const count = records.filter(
                    (r) => r.payroll_period_id === p.id
                  ).length;
                  const periodLabel = new Date(
                    `${p.start_date}T00:00:00`
                  ).toLocaleDateString("en-US", {
                    month: "short",
                    year: "numeric",
                  });
                  const badgeStyle =
                    p.status === "paid"
                      ? "bg-emerald-50 text-emerald-700"
                      : p.status === "approved"
                        ? "bg-slate-100 text-slate-700"
                        : "bg-orange-50 text-orange-700";
                  return (
                    <button
                      key={p.id}
                      type="button"
                      onClick={() => {
                        setActivePeriodId(p.id);
                        setTab("runs");
                      }}
                      className="flex w-full items-center justify-between gap-3 py-3.5 text-start transition-colors hover:bg-slate-50/70"
                    >
                      <div className="flex items-center gap-3.5">
                        <div className="flex h-10 w-10 shrink-0 items-center justify-center rounded-xl bg-orange-50/80 text-orange-500">
                          <Calendar className="h-4 w-4" />
                        </div>
                        <div>
                          <p className="text-sm font-bold text-slate-900">
                            {periodLabel}
                          </p>
                          <p className="text-xs text-slate-500">
                            {count || employees.length} Employees
                          </p>
                        </div>
                      </div>
                      <div className="flex items-center gap-2.5">
                        <span
                          className={`rounded-full px-3 py-1 text-xs font-semibold capitalize ${badgeStyle}`}
                        >
                          {p.status}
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
      ) : null}

      {/* TAB 1: PAYROLL RUNS */}
      {tab === "runs" && isHr ? (
        <div className="space-y-6">
          {/* Payroll Dashboard KPI Cards */}
          <div className="stats-grid">
            <div className="stat-card">
              <div className="stat-label">
                Payroll Period
                <span className="stat-icon green">
                  <CalendarDays size={18} />
                </span>
              </div>
              <div className="stat-value hr-num">
                {activePeriod?.period_code ?? runBounds.periodCode}
                {activePeriod ? (
                  <StatusPill
                    label={activePeriod.status}
                    tone={statusTone(activePeriod.status)}
                  />
                ) : (
                  <StatusPill label="not generated" tone="neutral" />
                )}
              </div>
              <div className="stat-sub">
                {activePeriod
                  ? `${activePeriod.start_date} → ${activePeriod.end_date}`
                  : "Select a period below"}
              </div>
            </div>

            <div className="stat-card">
              <div className="stat-label">
                Total Employees
                <span className="stat-icon green">
                  <Users size={18} />
                </span>
              </div>
              <div className="stat-value hr-num">{periodRecords.length}</div>
              <div className="stat-sub">
                {activeStructureByEmp.size} of {employees.length} with salary
                setup
              </div>
            </div>

            <div className="stat-card">
              <div className="stat-label">Total Gross Salary</div>
              <div className="stat-value hr-num">
                {dashboardTotals.gross}{" "}
                <small style={{ fontSize: "14px" }}>
                  {dashboardTotals.currency}
                </small>
              </div>
              <div className="stat-sub">
                Deductions: {dashboardTotals.deductions}{" "}
                {dashboardTotals.currency}
              </div>
            </div>

            <div className="stat-card">
              <div className="stat-label">Total Net Salary</div>
              <div className="stat-value hr-num">
                {dashboardTotals.net}{" "}
                <small style={{ fontSize: "14px" }}>
                  {dashboardTotals.currency}
                </small>
              </div>
              <div className="stat-sub">Exact 3-decimal baisa calculation</div>
            </div>
          </div>

          {/* Step 1-3: Guided Monthly Payroll Run */}
          <Card
            title="Start a Monthly Payroll Run"
            subtitle="Step 1: Choose period · Step 2: Select eligible employees · Step 3: Generate Draft"
          >
            <div className="grid gap-4 md:grid-cols-3">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Month *
                </label>
                <Select
                  value={runMonth}
                  onChange={(e) => setRunMonth(Number(e.target.value))}
                  className="w-full"
                >
                  {MONTHS.map((m, idx) => (
                    <option key={m} value={idx}>
                      {m}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Year *
                </label>
                <Select
                  value={runYear}
                  onChange={(e) => setRunYear(Number(e.target.value))}
                  className="w-full"
                >
                  {[2025, 2026, 2027].map((y) => (
                    <option key={y} value={y}>
                      {y}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Auto-Calculated Dates
                </label>
                <input
                  readOnly
                  value={`${runBounds.startDate} to ${runBounds.endDate}`}
                  className="w-full hr-num"
                />
              </div>
            </div>

            {duplicatePeriodExists ? (
              <p className="mt-3 text-xs font-medium text-amber-700">
                Payroll for {runBounds.periodCode} already exists. Choose it in
                the Review selector below or pick a new month.
              </p>
            ) : null}

            <div className="mt-5">
              <p className="mb-2 text-xs font-semibold text-slate-600">
                Step 2: Eligible Employees ({activeStructureByEmp.size} ready)
              </p>
              <div className="table-scroll" style={{ maxHeight: "220px" }}>
                <table className="w-full text-start text-sm">
                  <thead>
                    <tr>
                      <th>Include</th>
                      <th>Employee</th>
                      <th>ID</th>
                      <th>Salary Status</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {employees.map((emp) => {
                      const hasStruct = activeStructureByEmp.has(emp.id);
                      const checked = selectedEmpIds.includes(emp.id);
                      return (
                        <tr key={emp.id} className="hr-row">
                          <td>
                            <input
                              type="checkbox"
                              disabled={!hasStruct}
                              checked={checked}
                              onChange={(e) => {
                                setSelectedEmpIds((prev) =>
                                  e.target.checked
                                    ? [...prev, emp.id]
                                    : prev.filter((id) => id !== emp.id)
                                );
                              }}
                            />
                          </td>
                          <td className="font-medium">{emp.full_name}</td>
                          <td className="hr-num font-mono text-xs">
                            {emp.employee_code}
                          </td>
                          <td>
                            <StatusPill
                              label={
                                hasStruct
                                  ? "Salary Configured"
                                  : "Missing Salary Setup"
                              }
                              tone={hasStruct ? "healthy" : "warning"}
                            />
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </div>

            <div className="mt-4 flex flex-wrap items-center justify-between gap-3">
              <span className="text-sm text-slate-600">
                Leave checkboxes empty to include all employees with configured
                salaries.
              </span>
              <LoadingButton
                type="button"
                variant="primary"
                loading={generating}
                loadingText="Generating..."
                disabled={duplicatePeriodExists}
                disabledReason={
                  duplicatePeriodExists
                    ? `Payroll for ${runBounds.periodCode} already exists`
                    : undefined
                }
                onClick={() => void handleGenerateRun()}
              >
                <Plus size={15} />
                Generate Draft Payroll ({runBounds.periodCode})
              </LoadingButton>
            </div>
          </Card>

          {/* Step 4 & 5: Review & Approve Payroll */}
          <Card
            title="Review & Approve Payroll"
            subtitle="Inspect individual calculations before approving and locking the payroll period."
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex items-center gap-2">
                <label className="text-xs font-semibold text-slate-600">
                  Viewing Period:
                </label>
                <Select
                  value={activePeriod?.id ?? ""}
                  onChange={(e) => setActivePeriodId(e.target.value)}
                >
                  {periods.length === 0 ? (
                    <option value="">No payroll runs yet</option>
                  ) : (
                    periods.map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.period_code} ({p.status.toUpperCase()})
                      </option>
                    ))
                  )}
                </Select>
              </div>

              {activePeriod ? (
                <div className="flex items-center gap-2">
                  {(activePeriod.status === "draft" ||
                    activePeriod.status === "calculated") && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDecision({
                          period: activePeriod,
                          nextStatus: "approved",
                        })
                      }
                      className="button button-primary"
                    >
                      <CheckCircle2 size={15} />
                      Approve Payroll
                    </button>
                  )}
                  {activePeriod.status === "approved" && (
                    <button
                      type="button"
                      onClick={() =>
                        setConfirmDecision({
                          period: activePeriod,
                          nextStatus: "paid",
                        })
                      }
                      className="button button-outline"
                    >
                      Mark as Paid
                    </button>
                  )}
                </div>
              ) : null}
            </div>

            {showSkeleton ? (
              <TableSkeleton rows={4} withAvatar={false} />
            ) : periodRecords.length === 0 ? (
              <p className="py-6 text-center text-sm text-slate-500">
                No payroll records for this period yet. Use &ldquo;Generate
                Draft Payroll&rdquo; above.
              </p>
            ) : (
              <div className="table-scroll hr-fade-in">
                <table className="w-full text-start text-sm">
                  <thead>
                    <tr>
                      <th>Employee</th>
                      <th>ID</th>
                      <th>Basic</th>
                      <th>Gross</th>
                      <th>Deductions</th>
                      <th>Net Salary</th>
                      <th>Status</th>
                      <th>Actions</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-slate-100">
                    {periodRecords.map((r) => (
                      <tr key={r.id} className="hr-row">
                        <td className="font-medium">
                          {r.employees?.full_name ?? "Employee"}
                        </td>
                        <td className="hr-num font-mono text-xs">
                          {r.employees?.employee_code ?? "—"}
                        </td>
                        <td className="hr-num font-mono">
                          {r.basic_salary} {r.currency}
                        </td>
                        <td className="hr-num font-mono">
                          {r.total_earnings} {r.currency}
                        </td>
                        <td className="hr-num font-mono">
                          {r.total_deductions} {r.currency}
                        </td>
                        <td className="hr-num font-mono font-semibold">
                          {r.net_salary} {r.currency}
                        </td>
                        <td>
                          <StatusPill
                            label={activePeriod?.status ?? "draft"}
                            tone={statusTone(activePeriod?.status ?? "draft")}
                          />
                        </td>
                        <td>
                          <button
                            type="button"
                            onClick={() => setInspectRecord(r)}
                            className="button button-outline"
                            style={{
                              height: "32px",
                              padding: "0 12px",
                              fontSize: "12px",
                            }}
                          >
                            <Eye size={13} />
                            Inspect
                          </button>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </Card>
        </div>
      ) : null}

      {/* TAB 2: SALARY SETUP */}
      {tab === "salary-setup" && isHr ? (
        <div className="grid gap-6 md:grid-cols-3">
          <Card
            title="Select Employee"
            subtitle="Search by name or employee ID."
          >
            <div className="mb-3 flex items-center gap-2">
              <Search size={15} className="text-slate-400" />
              <input
                type="search"
                value={empSearch}
                onChange={(e) => setEmpSearch(e.target.value)}
                placeholder="Search employee..."
                className="w-full"
              />
            </div>
            <div className="space-y-1.5" style={{ maxHeight: "360px", overflowY: "auto" }}>
              {filteredEmployees.map((emp) => {
                const configured = activeStructureByEmp.has(emp.id);
                const selected = setupEmpId === emp.id;
                return (
                  <button
                    key={emp.id}
                    type="button"
                    onClick={() => setSetupEmpId(emp.id)}
                    className={`w-full rounded-xl p-3 text-start transition ${
                      selected
                        ? "bg-orange-50 ring-1 ring-orange-400"
                        : "bg-slate-50 hover:bg-slate-100"
                    }`}
                  >
                    <div className="flex items-center justify-between gap-2">
                      <strong className="text-sm text-slate-900">
                        {emp.full_name}
                      </strong>
                      <StatusPill
                        label={configured ? "Configured" : "Not set"}
                        tone={configured ? "healthy" : "neutral"}
                      />
                    </div>
                    <p className="mt-0.5 text-xs text-slate-500">
                      {emp.employee_code} ·{" "}
                      {emp.department_id
                        ? (departments[emp.department_id] ?? "Department")
                        : "No department"}
                    </p>
                  </button>
                );
              })}
            </div>
          </Card>

          <div className="space-y-6 md:col-span-2">
            <Card
              title={
                selectedEmployeeObj
                  ? `Salary Structure — ${selectedEmployeeObj.full_name} (${selectedEmployeeObj.employee_code})`
                  : "Salary Structure"
              }
              subtitle={`All amounts are stored and calculated in ${settings.currency} (${getCurrencyConfig(settings.currency).decimalPlaces} decimal places).`}
            >
              {!selectedEmployeeObj ? (
                <p className="py-8 text-center text-sm text-slate-500">
                  Select an employee from the directory on the left to configure
                  or edit their salary.
                </p>
              ) : (
                <form onSubmit={handleSaveStructure} className="space-y-5">
                  <div className="grid gap-4 md:grid-cols-2">
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-600">
                        Basic Salary ({settings.currency}) *
                      </label>
                      <input
                        required
                        value={basicSalary}
                        onChange={(e) => setBasicSalary(e.target.value)}
                        placeholder="e.g. 850.000"
                        className="w-full hr-num font-mono"
                      />
                      {setupErrors.basicSalary ? (
                        <p className="mt-1 text-xs text-rose-600">
                          {setupErrors.basicSalary}
                        </p>
                      ) : null}
                    </div>
                    <div>
                      <label className="mb-1 block text-xs font-semibold text-slate-600">
                        Effective Date *
                      </label>
                      <input
                        type="date"
                        required
                        value={effectiveFrom}
                        onChange={(e) => setEffectiveFrom(e.target.value)}
                        className="w-full"
                      />
                    </div>
                  </div>

                  {/* Dynamic Allowances from Catalog */}
                  <div>
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Allowances ({settings.currency})
                    </h3>
                    <div className="grid gap-3 md:grid-cols-2">
                      {catalog
                        .filter(
                          (c) => c.is_active && c.component_type === "earning"
                        )
                        .map((c) => (
                          <div key={c.id}>
                            <label className="mb-1 block text-xs text-slate-600">
                              {c.name} ({c.calculation_method})
                            </label>
                            <input
                              value={compAmounts[c.id] ?? "0.000"}
                              onChange={(e) =>
                                setCompAmounts({
                                  ...compAmounts,
                                  [c.id]: e.target.value,
                                })
                              }
                              className="w-full hr-num font-mono"
                            />
                          </div>
                        ))}
                    </div>
                  </div>

                  {/* Dynamic Deductions from Catalog */}
                  <div>
                    <h3 className="mb-2 text-xs font-semibold uppercase tracking-wider text-slate-500">
                      Deductions ({settings.currency})
                    </h3>
                    <div className="grid gap-3 md:grid-cols-2">
                      {catalog
                        .filter(
                          (c) => c.is_active && c.component_type === "deduction"
                        )
                        .map((c) => (
                          <div key={c.id}>
                            <label className="mb-1 block text-xs text-slate-600">
                              {c.name} ({c.calculation_method})
                            </label>
                            <input
                              value={compAmounts[c.id] ?? "0.000"}
                              onChange={(e) =>
                                setCompAmounts({
                                  ...compAmounts,
                                  [c.id]: e.target.value,
                                })
                              }
                              className="w-full hr-num font-mono"
                            />
                          </div>
                        ))}
                    </div>
                  </div>

                  {/* Calculation Preview */}
                  <div className="grid gap-3 rounded-2xl bg-orange-50 p-4 md:grid-cols-3">
                    <div>
                      <span className="text-xs text-slate-600">
                        Gross Salary
                      </span>
                      <p className="hr-num font-mono text-lg font-bold text-slate-900">
                        {setupPreview.totalEarnings} {settings.currency}
                      </p>
                    </div>
                    <div>
                      <span className="text-xs text-slate-600">
                        Total Deductions
                      </span>
                      <p className="hr-num font-mono text-lg font-bold text-rose-700">
                        {setupPreview.totalDeductions} {settings.currency}
                      </p>
                    </div>
                    <div>
                      <span className="text-xs text-slate-600">
                        Estimated Net Salary
                      </span>
                      <p className="hr-num font-mono text-lg font-bold text-emerald-700">
                        {setupPreview.netSalary} {settings.currency}
                      </p>
                    </div>
                  </div>

                  <button type="submit" className="button button-primary">
                    Save Salary Structure
                  </button>
                </form>
              )}
            </Card>

            {selectedEmployeeObj && selectedEmpHistory.length > 0 ? (
              <Card title="Salary Structure History">
                <ul className="divide-y divide-slate-100 text-xs">
                  {selectedEmpHistory.map((h) => (
                    <li
                      key={h.id}
                      className="flex items-center justify-between py-2.5"
                    >
                      <span>
                        Effective <strong>{h.effective_from}</strong> — Basic{" "}
                        <span className="hr-num font-mono">
                          {h.basic_salary} {h.currency}
                        </span>
                      </span>
                      <StatusPill
                        label={h.is_active ? "Active" : "Archived"}
                        tone={h.is_active ? "healthy" : "neutral"}
                      />
                    </li>
                  ))}
                </ul>
              </Card>
            ) : null}
          </div>
        </div>
      ) : null}

      {/* TAB 3: PAYSLIPS */}
      {tab === "payslips" ? (
        <Card
          title="Payslips"
          subtitle="Only approved and paid payroll periods generate employee payslips. Click any net amount to reveal."
        >
          {eligiblePayslips.length === 0 ? (
            <p className="py-8 text-center text-sm text-slate-500">
              No approved payslips available yet.
            </p>
          ) : (
            <div className="table-scroll">
              <table className="w-full text-start text-sm">
                <thead>
                  <tr>
                    <th>Period</th>
                    <th>Employee</th>
                    <th>Gross</th>
                    <th>Deductions</th>
                    <th>Net Salary</th>
                    <th>Status</th>
                    <th>Payslip</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {eligiblePayslips.map((r) => (
                    <tr key={r.id} className="hr-row">
                      <td className="hr-num font-mono text-xs">
                        {r.payroll_periods?.period_code ?? "—"}
                      </td>
                      <td>{r.employees?.full_name ?? "Self"}</td>
                      <td className="hr-num font-mono">
                        {r.total_earnings} {r.currency}
                      </td>
                      <td className="hr-num font-mono">
                        {r.total_deductions} {r.currency}
                      </td>
                      <td
                        className={`hr-num hr-masked font-mono font-semibold ${
                          revealedIds[r.id] ? "is-revealed" : ""
                        }`}
                        onClick={() =>
                          setRevealedIds((p) => ({ ...p, [r.id]: !p[r.id] }))
                        }
                        title="Click to reveal / hide"
                      >
                        {r.net_salary} {r.currency}
                      </td>
                      <td>
                        <StatusPill
                          label={r.payroll_periods?.status ?? "approved"}
                          tone={statusTone(
                            r.payroll_periods?.status ?? "approved"
                          )}
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          onClick={() => setPayslipPreview(r)}
                          className="button button-outline"
                          style={{
                            height: "32px",
                            padding: "0 12px",
                            fontSize: "12px",
                          }}
                        >
                          <FileText size={13} />
                          Preview / PDF
                        </button>
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          )}
        </Card>
      ) : null}

      {/* TAB 4: PAYROLL SETTINGS */}
      {tab === "settings" && isHr ? (
        <div className="grid gap-6 md:grid-cols-2">
          <Card
            title="Allowance & Deduction Categories"
            subtitle="Categories configured here appear dynamically in Salary Setup."
          >
            {isHrAdmin ? (
              <form
                onSubmit={handleAddCatalogItem}
                className="mb-4 grid gap-2 md:grid-cols-2"
              >
                <input
                  required
                  placeholder="Component Name (e.g. Fuel Allowance)"
                  value={newCompName}
                  onChange={(e) => setNewCompName(e.target.value)}
                />
                <Select
                  value={newCompType}
                  onChange={(e) =>
                    setNewCompType(e.target.value as "earning" | "deduction")
                  }
                >
                  <option value="earning">Allowance (Earning)</option>
                  <option value="deduction">Deduction</option>
                </Select>
                <Select
                  value={newCompMethod}
                  onChange={(e) =>
                    setNewCompMethod(e.target.value as "fixed" | "variable")
                  }
                >
                  <option value="fixed">Fixed</option>
                  <option value="variable">Variable</option>
                </Select>
                <input
                  placeholder={`Default ${settings.currency}`}
                  value={newCompDefault}
                  onChange={(e) => setNewCompDefault(e.target.value)}
                  className="hr-num font-mono"
                />
                <div className="md:col-span-2">
                  <button type="submit" className="button button-primary">
                    <Plus size={14} />
                    Add Component
                  </button>
                </div>
              </form>
            ) : null}

            <ul className="divide-y divide-slate-100 text-sm">
              {catalog.map((c) => (
                <li
                  key={c.id}
                  className="flex items-center justify-between py-2.5"
                >
                  <div>
                    <strong className="text-slate-900">{c.name}</strong>
                    <p className="text-xs text-slate-500">
                      {c.component_type} · {c.calculation_method} · Default{" "}
                      {c.default_amount} {settings.currency}
                    </p>
                  </div>
                  {isHrAdmin ? (
                    <button
                      type="button"
                      onClick={() => void handleToggleCatalogItem(c)}
                      className="button button-outline"
                      style={{ height: "30px", padding: "0 12px", fontSize: "12px" }}
                    >
                      {c.is_active ? "Active" : "Inactive"}
                    </button>
                  ) : (
                    <StatusPill
                      label={c.is_active ? "Active" : "Inactive"}
                      tone={c.is_active ? "healthy" : "neutral"}
                    />
                  )}
                </li>
              ))}
            </ul>
          </Card>

          <Card
            title="Payroll Policy & Currency"
            subtitle="Oman statutory modules (WPS SIF, SPF, EOSB) remain disabled until specialist validation."
          >
            <form onSubmit={handleSaveSettings} className="space-y-4">
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Payroll Frequency
                </label>
                <Select
                  disabled={!isHrAdmin}
                  value={settings.frequency}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      frequency: e.target.value as "monthly",
                    })
                  }
                  className="w-full"
                >
                  <option value="monthly">Monthly</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block text-xs font-semibold text-slate-600">
                  Currency ({getCurrencyConfig(settings.currency).decimalPlaces}-decimal precision)
                </label>
                <Select
                  disabled={!isHrAdmin}
                  value={settings.currency}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      currency: e.target.value,
                    })
                  }
                  className="w-full"
                >
                  {SUPPORTED_CURRENCIES.map((c) => (
                    <option key={c.code} value={c.code}>
                      {c.code} – {c.name} ({c.symbol})
                    </option>
                  ))}
                </Select>
              </div>
              <label className="flex items-center gap-2 text-sm text-slate-700">
                <input
                  type="checkbox"
                  disabled={!isHrAdmin}
                  checked={settings.requireApprovalBeforeLock}
                  onChange={(e) =>
                    setSettings({
                      ...settings,
                      requireApprovalBeforeLock: e.target.checked,
                    })
                  }
                />
                Require explicit approval before locking payroll
              </label>
              {isHrAdmin ? (
                <button type="submit" className="button button-primary">
                  Save Payroll Settings
                </button>
              ) : null}
            </form>
          </Card>
        </div>
      ) : null}

      {/* ================================================================= */}
      {/* TAB: ADJUSTMENTS                                                  */}
      {/* ================================================================= */}
      {tab === "adjustments" && isHr ? (
        <div className="space-y-6">
          <Card
            title="Create Payroll Adjustment"
            subtitle="Record bonuses, incentives, commissions, overtime, reimbursements, loan repayments, or salary advances for a draft/calculated period."
          >
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                setErrorMsg(null);
                setNotice(null);
                const res = await apiFetch("/api/payroll", {
                  method: "POST",
                  body: JSON.stringify({
                    action: "create_adjustment",
                    ...adjForm,
                  }),
                });
                const json = (await res.json()) as {
                  error?: string;
                  requiresIndependentReview?: boolean;
                };
                if (!res.ok) {
                  setErrorMsg(json.error ?? "Failed to save adjustment.");
                  return;
                }
                setAdjForm((f) => ({
                  ...f,
                  componentName: "",
                  amount: "",
                  description: "",
                }));
                setNotice(
                  json.requiresIndependentReview
                    ? "Self-adjustment recorded as Pending and requires independent review."
                    : "Payroll adjustment recorded."
                );
                await loadAll();
              }}
              className="grid gap-4 md:grid-cols-3"
            >
              <div>
                <label className="mb-1 block">Payroll Period</label>
                <Select
                  required
                  value={adjForm.payrollPeriodId}
                  onChange={(e) =>
                    setAdjForm({ ...adjForm, payrollPeriodId: e.target.value })
                  }
                  className="w-full"
                >
                  <option value="">Select period</option>
                  {periods.map((p) => (
                    <option key={p.id} value={p.id}>
                      {p.period_code} ({p.status})
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block">Employee</label>
                <Select
                  required
                  value={adjForm.employeeId}
                  onChange={(e) =>
                    setAdjForm({ ...adjForm, employeeId: e.target.value })
                  }
                  className="w-full"
                >
                  <option value="">Select employee</option>
                  {employees.map((emp) => (
                    <option key={emp.id} value={emp.id}>
                      {emp.employee_code} — {emp.full_name}
                    </option>
                  ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block">Category</label>
                <Select
                  value={adjForm.category}
                  onChange={(e) => {
                    const cat = e.target.value;
                    const isDed = [
                      "loan_repayment",
                      "salary_advance",
                      "unpaid_leave",
                    ].includes(cat);
                    setAdjForm({
                      ...adjForm,
                      category: cat,
                      adjustmentType: isDed ? "deduction" : "earning",
                    });
                  }}
                  className="w-full"
                >
                  <option value="bonus">Bonus (Earning)</option>
                  <option value="incentive">Incentive (Earning)</option>
                  <option value="commission">Commission (Earning)</option>
                  <option value="overtime">Overtime Payment (Earning)</option>
                  <option value="reimbursement">Reimbursement (Earning)</option>
                  <option value="loan_repayment">Loan Repayment (Deduction)</option>
                  <option value="salary_advance">Salary Advance Recovery (Deduction)</option>
                  <option value="unpaid_leave">Unpaid Leave Deduction (Deduction)</option>
                  <option value="other">Other</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block">Component Name</label>
                <input
                  required
                  placeholder="e.g. Q4 Performance Bonus"
                  value={adjForm.componentName}
                  onChange={(e) =>
                    setAdjForm({ ...adjForm, componentName: e.target.value })
                  }
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block">Amount ({settings.currency})</label>
                <input
                  required
                  placeholder="0.000"
                  value={adjForm.amount}
                  onChange={(e) =>
                    setAdjForm({ ...adjForm, amount: e.target.value })
                  }
                  className="w-full font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block">Description / Reason</label>
                <input
                  required
                  placeholder="Reason for adjustment"
                  value={adjForm.description}
                  onChange={(e) =>
                    setAdjForm({ ...adjForm, description: e.target.value })
                  }
                  className="w-full"
                />
              </div>
              <div className="md:col-span-3">
                <button type="submit" className="btn-primary">
                  <Plus size={16} /> Save Adjustment
                </button>
              </div>
            </form>
          </Card>

          <Card title="Recorded Adjustments">
            <div className="table-scroll">
              <table className="w-full text-start">
                <thead>
                  <tr>
                    <th>Period</th>
                    <th>Employee</th>
                    <th>Component</th>
                    <th>Type</th>
                    <th>Amount</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {adjustments.map((a) => (
                    <tr key={a.id} className="hr-row">
                      <td className="font-mono">{a.payroll_periods?.period_code ?? "—"}</td>
                      <td className="font-medium">{a.employees?.full_name ?? "Employee"}</td>
                      <td>{a.component_name}</td>
                      <td>
                        <StatusPill
                          label={a.adjustment_type}
                          tone={a.adjustment_type === "earning" ? "healthy" : "warning"}
                        />
                      </td>
                      <td className="hr-num font-mono">
                        {a.amount} {settings.currency}
                      </td>
                      <td>
                        <StatusPill
                          label={a.status}
                          tone={
                            a.status === "approved"
                              ? "healthy"
                              : a.status === "rejected"
                                ? "error"
                                : "warning"
                          }
                        />
                      </td>
                      <td>
                        {a.status === "pending" ? (
                          <div className="flex gap-2">
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch("/api/payroll", {
                                  method: "POST",
                                  body: JSON.stringify({
                                    action: "review_adjustment",
                                    adjustmentId: a.id,
                                    decision: "approved",
                                  }),
                                });
                                await loadAll();
                              }}
                              className="btn-primary"
                              style={{ minHeight: 32, padding: "0 10px" }}
                            >
                              Approve
                            </button>
                            <button
                              type="button"
                              onClick={async () => {
                                await apiFetch("/api/payroll", {
                                  method: "POST",
                                  body: JSON.stringify({
                                    action: "review_adjustment",
                                    adjustmentId: a.id,
                                    decision: "rejected",
                                  }),
                                });
                                await loadAll();
                              }}
                              className="btn-danger"
                              style={{ minHeight: 32, padding: "0 10px" }}
                            >
                              Reject
                            </button>
                          </div>
                        ) : (
                          <span className="text-sm text-slate-500">{a.description}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                  {adjustments.length === 0 ? (
                    <tr>
                      <td colSpan={7} className="py-6 text-center text-slate-500">
                        No variable adjustments recorded yet.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : null}

      {/* ================================================================= */}
      {/* TAB: PAYMENTS                                                     */}
      {/* ================================================================= */}
      {tab === "payments" && isHr ? (
        <div className="space-y-6">
          <Card
            title="Salary Payments & Reconciliation"
            subtitle="Track actual salary disbursements separately from payroll approval. No real bank transfer is claimed without a verified payment integration."
          >
            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  onClick={() => {
                    const approvedPeriods = periods.filter(
                      (p) => p.status === "approved" || p.status === "paid"
                    );
                    setBulkPeriodId(approvedPeriods[0]?.id ?? "");
                    setBulkRows([]);
                    setBulkModalOpen(true);
                  }}
                  className="btn-primary"
                >
                  <Upload size={16} />
                  Bulk Payment Import (CSV)
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const header = [
                      "employee_code",
                      "status",
                      "payment_method",
                      "payment_date",
                      "transaction_reference",
                      "notes",
                    ];
                    const sampleRows = payments.slice(0, 10).map((p) => [
                      p.employees?.employee_code ?? "EMP-001",
                      "paid",
                      p.payment_method,
                      new Date().toISOString().slice(0, 10),
                      p.transaction_reference ?? "TXN-001",
                      p.notes ?? "",
                    ]);
                    const csv = [header, ...sampleRows]
                      .map((r) => r.map((v) => `"${v}"`).join(","))
                      .join("\n");
                    const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
                    const url = URL.createObjectURL(blob);
                    const a = document.createElement("a");
                    a.href = url;
                    a.download = "bulk-payment-template.csv";
                    a.click();
                    URL.revokeObjectURL(url);
                  }}
                  className="btn-ghost"
                >
                  <Download size={16} />
                  Download CSV Template
                </button>
              </div>
            </div>

            <div className="table-scroll">
              <table className="w-full text-start">
                <thead>
                  <tr>
                    <th>Period</th>
                    <th>Employee</th>
                    <th>Net Salary</th>
                    <th>Method</th>
                    <th>Payment Date</th>
                    <th>Reference</th>
                    <th>Status</th>
                    <th>Actions</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {payments.map((p) => (
                    <tr key={p.id} className="hr-row">
                      <td className="font-mono">{p.payroll_periods?.period_code ?? "—"}</td>
                      <td className="font-medium">{p.employees?.full_name ?? "Employee"}</td>
                      <td className="hr-num font-mono font-semibold">
                        {p.net_amount} {p.currency}
                      </td>
                      <td>{p.payment_method.replace("_", " ")}</td>
                      <td className="hr-num">{p.payment_date ?? "—"}</td>
                      <td className="font-mono">{p.transaction_reference ?? "—"}</td>
                      <td>
                        <StatusPill
                          label={p.status.replace("_", " ")}
                          tone={
                            p.status === "paid"
                              ? "healthy"
                              : p.status === "failed"
                                ? "error"
                                : "warning"
                          }
                        />
                      </td>
                      <td>
                        <button
                          type="button"
                          onClick={() => {
                            setEditingPayment(p);
                            setPayForm({
                              paymentMethod: p.payment_method,
                              paymentDate:
                                p.payment_date ?? new Date().toISOString().slice(0, 10),
                              transactionReference: p.transaction_reference ?? "",
                              status: p.status === "awaiting_payment" ? "paid" : p.status,
                              notes: p.notes ?? "",
                            });
                          }}
                          className="btn-ghost"
                          style={{ minHeight: 34, padding: "0 12px" }}
                        >
                          Record / Update
                        </button>
                      </td>
                    </tr>
                  ))}
                  {payments.length === 0 ? (
                    <tr>
                      <td colSpan={8} className="py-6 text-center text-slate-500">
                        Approve a payroll run first to generate awaiting payment records.
                      </td>
                    </tr>
                  ) : null}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : null}

      {/* ================================================================= */}
      {/* TAB: REPORTS                                                      */}
      {/* ================================================================= */}
      {tab === "reports" && isHr ? (
        <div className="space-y-6">
          <Card
            title="Payroll History & Summary Reports"
            subtitle="Immutable approved payroll snapshots, gross/net totals, and payment reconciliation summary."
          >
            <div className="mb-4 flex justify-end">
              <button
                type="button"
                onClick={() => {
                  const header = [
                    "Period",
                    "Start",
                    "End",
                    "Status",
                    "Currency",
                    "Employees",
                    "Gross Total",
                    "Deductions Total",
                    "Net Total",
                  ];
                  const rows = periods.map((p) => [
                    p.period_code,
                    p.start_date,
                    p.end_date,
                    p.status,
                    p.currency,
                    String((p as unknown as { total_employees?: number }).total_employees ?? 0),
                    String((p as unknown as { gross_total?: number }).gross_total ?? 0),
                    String((p as unknown as { deductions_total?: number }).deductions_total ?? 0),
                    String((p as unknown as { net_total?: number }).net_total ?? 0),
                  ]);
                  const csv = [header, ...rows]
                    .map((r) => r.map((v) => `"${v}"`).join(","))
                    .join("\n");
                  const blob = new Blob([csv], { type: "text/csv;charset=utf-8;" });
                  const url = URL.createObjectURL(blob);
                  const a = document.createElement("a");
                  a.href = url;
                  a.download = "payroll-summary.csv";
                  a.click();
                  URL.revokeObjectURL(url);
                }}
                className="btn-ghost"
              >
                Export CSV
              </button>
            </div>
            <div className="table-scroll">
              <table className="w-full text-start">
                <thead>
                  <tr>
                    <th>Period</th>
                    <th>Dates</th>
                    <th>Status</th>
                    <th>Employees</th>
                    <th>Gross</th>
                    <th>Deductions</th>
                    <th>Net</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-slate-100">
                  {periods.map((p) => {
                    const ext = p as unknown as {
                      total_employees?: number;
                      gross_total?: number;
                      deductions_total?: number;
                      net_total?: number;
                    };
                    return (
                      <tr key={p.id} className="hr-row">
                        <td className="font-mono font-semibold">{p.period_code}</td>
                        <td className="hr-num font-mono">
                          {p.start_date} → {p.end_date}
                        </td>
                        <td>
                          <StatusPill label={p.status} tone={statusTone(p.status)} />
                        </td>
                        <td className="hr-num">{ext.total_employees ?? 0}</td>
                        <td className="hr-num font-mono">
                          {ext.gross_total ?? 0} {p.currency}
                        </td>
                        <td className="hr-num font-mono">
                          {ext.deductions_total ?? 0} {p.currency}
                        </td>
                        <td className="hr-num font-mono font-semibold">
                          {ext.net_total ?? 0} {p.currency}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </div>
          </Card>
        </div>
      ) : null}

      {/* Bulk Payment CSV Reconciliation Modal */}
      {bulkModalOpen ? (
        <div
          className="hr-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="hr-modal-panel flex max-h-[90vh] w-full max-w-2xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
            <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  Bulk Payment CSV Reconciliation
                </h3>
                <p className="text-sm text-slate-600">
                  Upload bank/payment results CSV. Only matched rows in the selected approved period are updated; existing Paid records are protected from duplicates.
                </p>
              </div>
              <button
                type="button"
                aria-label="Close"
                onClick={() => setBulkModalOpen(false)}
                className="btn-ghost"
                style={{ minHeight: 36, padding: "0 10px" }}
              >
                <X size={16} />
              </button>
            </div>
            <div className="flex-1 space-y-4 overflow-y-auto p-6">
              <div>
                <label className="mb-1 block">Approved Payroll Period</label>
                <Select
                  value={bulkPeriodId}
                  onChange={(e) => setBulkPeriodId(e.target.value)}
                  className="w-full"
                >
                  <option value="">Select approved period</option>
                  {periods
                    .filter((p) => p.status === "approved" || p.status === "paid")
                    .map((p) => (
                      <option key={p.id} value={p.id}>
                        {p.period_code} ({p.status})
                      </option>
                    ))}
                </Select>
              </div>
              <div>
                <label className="mb-1 block">
                  Upload CSV File (columns: employee_code, status, payment_method, payment_date, transaction_reference, notes)
                </label>
                <input
                  type="file"
                  accept=".csv,text/csv"
                  onChange={async (e) => {
                    const file = e.target.files?.[0];
                    if (!file) return;
                    const text = await file.text();
                    const lines = text
                      .split(/\r?\n/)
                      .map((l) => l.trim())
                      .filter(Boolean);
                    if (lines.length < 2) {
                      showToast({
                        message: "CSV must include a header row and at least one data row.",
                        tone: "warning",
                      });
                      return;
                    }
                    const parsedRows = lines.slice(1).map((line) => {
                      const cols = line
                        .split(",")
                        .map((c) => c.trim().replace(/^"|"$/g, ""));
                      const statusRaw = (cols[1] || "paid").toLowerCase();
                      const status = (
                        ["awaiting_payment", "processing", "paid", "failed", "on_hold"].includes(
                          statusRaw
                        )
                          ? statusRaw
                          : "paid"
                      ) as "awaiting_payment" | "processing" | "paid" | "failed" | "on_hold";
                      const methodRaw = (cols[2] || "bank_transfer").toLowerCase();
                      const paymentMethod = (
                        ["bank_transfer", "cash", "other"].includes(methodRaw)
                          ? methodRaw
                          : "bank_transfer"
                      ) as "bank_transfer" | "cash" | "other";
                      return {
                        employeeCode: cols[0] ?? "",
                        status,
                        paymentMethod,
                        paymentDate: cols[3] || undefined,
                        transactionReference: cols[4] || undefined,
                        notes: cols[5] || undefined,
                      };
                    });
                    setBulkRows(parsedRows);
                  }}
                  className="w-full"
                />
              </div>

              {bulkRows.length > 0 ? (
                <div className="table-scroll max-h-60 rounded-xl border border-slate-200">
                  <table className="w-full text-start">
                    <thead>
                      <tr>
                        <th>Employee Code</th>
                        <th>Status</th>
                        <th>Method</th>
                        <th>Date</th>
                        <th>Reference</th>
                      </tr>
                    </thead>
                    <tbody className="divide-y divide-slate-100">
                      {bulkRows.map((r, i) => (
                        <tr key={i}>
                          <td className="font-mono">{r.employeeCode}</td>
                          <td>
                            <StatusPill label={r.status} tone={r.status === "paid" ? "healthy" : "warning"} />
                          </td>
                          <td>{r.paymentMethod}</td>
                          <td className="hr-num">{r.paymentDate ?? "—"}</td>
                          <td className="font-mono">{r.transactionReference ?? "—"}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              ) : null}
            </div>
            <div className="flex items-center justify-end gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
              <button
                type="button"
                onClick={() => setBulkModalOpen(false)}
                className="btn-ghost"
              >
                Cancel
              </button>
              <LoadingButton
                type="button"
                variant="primary"
                loading={reconcilingBulk}
                loadingText="Reconciling..."
                disabled={!bulkPeriodId || bulkRows.length === 0}
                onClick={async () => {
                  setReconcilingBulk(true);
                  try {
                    const res = await apiFetch("/api/payroll", {
                      method: "POST",
                      body: JSON.stringify({
                        action: "bulk_payments",
                        payrollPeriodId: bulkPeriodId,
                        rows: bulkRows,
                      }),
                    });
                    const json = (await res.json()) as {
                      error?: string;
                      updatedCount?: number;
                      skippedCount?: number;
                    };
                    if (!res.ok) {
                      showToast({
                        message: json.error ?? "Bulk payment reconciliation failed.",
                        tone: "error",
                      });
                      return;
                    }
                    showToast({
                      message: `Reconciled ${json.updatedCount ?? 0} payment(s) (${json.skippedCount ?? 0} skipped).`,
                      tone: "success",
                    });
                    setBulkModalOpen(false);
                    await loadAll();
                  } finally {
                    setReconcilingBulk(false);
                  }
                }}
              >
                Reconcile Matched Payments ({bulkRows.length})
              </LoadingButton>
            </div>
          </div>
        </div>
      ) : null}

      {/* Payment Recording Modal */}
      {editingPayment ? (
        <div
          className="hr-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="hr-modal-panel w-full max-w-md rounded-2xl bg-white p-6 shadow-xl">
            <h3 className="text-lg font-bold text-slate-900">
              Record Payment — {editingPayment.employees?.full_name}
            </h3>
            <p className="mt-1 text-sm text-slate-600">
              Net Payable:{" "}
              <strong className="font-mono">
                {editingPayment.net_amount} {editingPayment.currency}
              </strong>
            </p>
            <div className="mt-4 space-y-3">
              <div>
                <label className="mb-1 block">Payment Status</label>
                <Select
                  value={payForm.status}
                  onChange={(e) =>
                    setPayForm({
                      ...payForm,
                      status: e.target.value as
                        | "awaiting_payment"
                        | "processing"
                        | "paid"
                        | "failed"
                        | "on_hold",
                    })
                  }
                  className="w-full"
                >
                  <option value="awaiting_payment">Awaiting Payment</option>
                  <option value="processing">Processing</option>
                  <option value="paid">Paid</option>
                  <option value="failed">Failed</option>
                  <option value="on_hold">On Hold</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block">Payment Method</label>
                <Select
                  value={payForm.paymentMethod}
                  onChange={(e) =>
                    setPayForm({
                      ...payForm,
                      paymentMethod: e.target.value as
                        | "bank_transfer"
                        | "cash"
                        | "other",
                    })
                  }
                  className="w-full"
                >
                  <option value="bank_transfer">Bank Transfer</option>
                  <option value="cash">Cash</option>
                  <option value="other">Other</option>
                </Select>
              </div>
              <div>
                <label className="mb-1 block">Payment Date</label>
                <input
                  type="date"
                  value={payForm.paymentDate}
                  onChange={(e) =>
                    setPayForm({ ...payForm, paymentDate: e.target.value })
                  }
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block">Transaction Reference</label>
                <input
                  placeholder="Bank / transfer reference"
                  value={payForm.transactionReference}
                  onChange={(e) =>
                    setPayForm({
                      ...payForm,
                      transactionReference: e.target.value,
                    })
                  }
                  className="w-full font-mono"
                />
              </div>
              <div>
                <label className="mb-1 block">Notes</label>
                <input
                  placeholder="Optional payment notes"
                  value={payForm.notes}
                  onChange={(e) =>
                    setPayForm({ ...payForm, notes: e.target.value })
                  }
                  className="w-full"
                />
              </div>
            </div>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setEditingPayment(null)}
                className="btn-ghost"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  const res = await apiFetch("/api/payroll", {
                    method: "POST",
                    body: JSON.stringify({
                      action: "record_payment",
                      payrollPeriodId: editingPayment.payroll_period_id,
                      payrollRecordId: editingPayment.payroll_record_id,
                      employeeId: editingPayment.employee_id,
                      ...payForm,
                    }),
                  });
                  const json = (await res.json()) as { error?: string };
                  if (!res.ok) {
                    setErrorMsg(json.error ?? "Failed to update payment.");
                  } else {
                    setNotice("Payment status recorded.");
                    setEditingPayment(null);
                    await loadAll();
                  }
                }}
                className="btn-primary"
              >
                Save Payment
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Modal: Inspect Individual Calculation */}
      {inspectRecord ? (
        <div
          className="hr-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="hr-modal-panel hr-drawer w-full max-w-md rounded-2xl bg-white p-6">
            <div className="mb-4 flex items-center justify-between">
              <h3 className="text-base font-bold text-slate-900">
                Calculation — {inspectRecord.employees?.full_name}
              </h3>
              <button
                type="button"
                onClick={() => setInspectRecord(null)}
                className="icon-button"
              >
                <X size={18} />
              </button>
            </div>
            <div className="space-y-2 text-sm">
              <div className="flex justify-between">
                <span>Basic Salary</span>
                <strong className="hr-num font-mono">
                  {inspectRecord.basic_salary} {inspectRecord.currency}
                </strong>
              </div>
              {(inspectRecord.breakdown?.earnings ?? []).map((e, i) => (
                <div key={i} className="flex justify-between text-emerald-700">
                  <span>+ {e.name}</span>
                  <span className="hr-num font-mono">
                    {e.amount} {inspectRecord.currency}
                  </span>
                </div>
              ))}
              {(inspectRecord.breakdown?.deductions ?? []).map((d, i) => (
                <div key={i} className="flex justify-between text-rose-700">
                  <span>- {d.name}</span>
                  <span className="hr-num font-mono">
                    {d.amount} {inspectRecord.currency}
                  </span>
                </div>
              ))}
              <hr />
              <div className="flex justify-between text-base font-bold">
                <span>Net Salary</span>
                <span className="hr-num font-mono">
                  {inspectRecord.net_salary} {inspectRecord.currency}
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : null}

      {/* Modal: Explicit Approval Confirmation */}
      {confirmDecision ? (
        <div
          className="hr-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="hr-modal-panel hr-drawer w-full max-w-md rounded-2xl bg-white p-6">
            <h3 className="text-base font-bold text-slate-900">
              {confirmDecision.nextStatus === "approved"
                ? `Approve & Lock Payroll ${confirmDecision.period.period_code}?`
                : `Mark Payroll ${confirmDecision.period.period_code} as Paid?`}
            </h3>
            <p className="mt-2 text-sm text-slate-600">
              {confirmDecision.nextStatus === "approved"
                ? `This will lock ${periodRecords.length} employee record(s) totaling ${dashboardTotals.net} ${dashboardTotals.currency} and publish payslips.`
                : "This records that bank disbursements have been completed."}
            </p>
            <div className="mt-5 flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setConfirmDecision(null)}
                className="button button-outline"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => void handleConfirmDecision()}
                className="button button-primary"
              >
                Confirm
              </button>
            </div>
          </div>
        </div>
      ) : null}

      {/* Modal: Payslip Preview & Print/PDF */}
      {payslipPreview ? (
        <div
          className="hr-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/45 p-4 backdrop-blur-xs"
          role="dialog"
          aria-modal="true"
        >
          <div className="hr-modal-panel hr-drawer w-full max-w-lg rounded-2xl bg-white p-6">
            <div className="mb-4 flex items-center justify-between">
              <div>
                <h3 className="text-lg font-bold text-slate-900">
                  HR360 Payslip ·{" "}
                  {payslipPreview.payroll_periods?.period_code}
                </h3>
                <p className="text-xs text-slate-500">
                  {payslipPreview.employees?.full_name} (
                  {payslipPreview.employees?.employee_code})
                </p>
              </div>
              <div className="flex gap-2">
                <button
                  type="button"
                  onClick={() => window.print()}
                  className="button button-primary"
                  style={{ height: "34px", padding: "0 14px", fontSize: "12px" }}
                >
                  <Printer size={14} />
                  Print / PDF
                </button>
                <button
                  type="button"
                  onClick={() => setPayslipPreview(null)}
                  className="icon-button"
                >
                  <X size={18} />
                </button>
              </div>
            </div>
            <div className="space-y-2 rounded-xl bg-slate-50 p-4 text-sm">
              <div className="flex justify-between">
                <span>Basic Salary</span>
                <span className="hr-num font-mono">
                  {payslipPreview.basic_salary} {payslipPreview.currency}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Total Earnings</span>
                <span className="hr-num font-mono text-emerald-700">
                  {payslipPreview.total_earnings} {payslipPreview.currency}
                </span>
              </div>
              <div className="flex justify-between">
                <span>Total Deductions</span>
                <span className="hr-num font-mono text-rose-700">
                  {payslipPreview.total_deductions} {payslipPreview.currency}
                </span>
              </div>
              <hr />
              <div className="flex justify-between text-base font-bold">
                <span>Net Pay</span>
                <span className="hr-num font-mono">
                  {payslipPreview.net_salary} {payslipPreview.currency}
                </span>
              </div>
            </div>
          </div>
        </div>
      ) : null}
    </div>
  );
}
