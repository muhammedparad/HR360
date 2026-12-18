import { z } from "zod";

/**
 * Client HR360 Role Definitions
 */
export const ClientRoleSchema = z.enum([
  "hr_manager",
  "line_manager",
  "employee",
  "support_observer",
]);
export type ClientRole = z.infer<typeof ClientRoleSchema>;

/**
 * Control Plane Role Definitions
 */
export const ControlPlaneRoleSchema = z.enum([
  "super_admin",
  "release_operator",
  "support_viewer",
]);
export type ControlPlaneRole = z.infer<typeof ControlPlaneRoleSchema>;

/**
 * Health Check Schemas (Refinement #2: public vs authenticated diagnostics)
 */
export const PublicHealthResponseSchema = z.object({
  status: z.literal("ok"),
  timestamp: z.string().datetime(),
});
export type PublicHealthResponse = z.infer<typeof PublicHealthResponseSchema>;

export const AdminHealthResponseSchema = z.object({
  status: z.enum(["healthy", "degraded", "down"]),
  version: z.string().min(1),
  dbConnected: z.boolean(),
  dbLatencyMs: z.number().int().nonnegative(),
  migrationVersion: z.string().min(1),
  timestamp: z.string().datetime(),
});
export type AdminHealthResponse = z.infer<typeof AdminHealthResponseSchema>;

/**
 * Break-Glass Support Access Schemas (Refinement #1)
 */
export const GrantSupportAccessRequestSchema = z.object({
  operatorEmail: z.string().email(),
  reason: z.string().min(5).max(300),
  durationHours: z.number().int().min(1).max(24).default(4),
  permittedRole: z.literal("support_observer").default("support_observer"),
});
export type GrantSupportAccessRequest = z.infer<
  typeof GrantSupportAccessRequestSchema
>;

export const RevokeSupportAccessRequestSchema = z.object({
  grantId: z.string().uuid(),
});
export type RevokeSupportAccessRequest = z.infer<
  typeof RevokeSupportAccessRequestSchema
>;

export const ExchangeSupportAccessRequestSchema = z.object({
  grantId: z.string().uuid(),
  operatorEmail: z.string().email(),
  oneTimeToken: z.string().min(16).max(256),
});
export type ExchangeSupportAccessRequest = z.infer<
  typeof ExchangeSupportAccessRequestSchema
>;

/**
 * Company Configuration & Organization Schemas
 */
export const CompanySettingsUpdateSchema = z.object({
  companyName: z.string().min(2).max(150),
  companyNameAr: z.string().max(150).nullable().optional(),
  branding: z
    .object({
      logoUrl: z.string().url().optional().or(z.literal("")),
      primaryColor: z
        .string()
        .regex(/^#[0-9a-fA-F]{6}$/)
        .optional(),
    })
    .default({}),
  languages: z.array(z.enum(["en", "ar"])).min(1),
  defaultLanguage: z.enum(["en", "ar"]),
  defaultCurrency: z.string().length(3).default("OMR"),
  modules: z
    .object({
      attendance: z.boolean(),
      leave: z.boolean(),
      payroll: z.boolean().default(false),
    })
    .strict(),
  telemetryOptIn: z.boolean().default(false),
  changeReason: z.string().min(3).max(300).default("Updated via HR360 Admin"),
});
export type CompanySettingsUpdate = z.infer<
  typeof CompanySettingsUpdateSchema
>;

export const CreateBranchSchema = z.object({
  name: z.string().min(2).max(100),
  nameAr: z.string().max(100).optional(),
  code: z.string().min(1).max(20).optional(),
  timezone: z.string().min(2).max(64).default("Asia/Muscat"),
});
export type CreateBranch = z.infer<typeof CreateBranchSchema>;

export const CreateDepartmentSchema = z.object({
  name: z.string().min(2).max(100),
  nameAr: z.string().max(100).optional(),
  parentId: z.string().uuid().nullable().optional(),
});
export type CreateDepartment = z.infer<typeof CreateDepartmentSchema>;

export const CreateDesignationSchema = z.object({
  title: z.string().min(2).max(100),
  titleAr: z.string().max(100).optional(),
  level: z.number().int().min(1).max(20).optional(),
});
export type CreateDesignation = z.infer<typeof CreateDesignationSchema>;

/**
 * Employee Management Schemas
 */
export const EmploymentStatusSchema = z.enum([
  "active",
  "probation",
  "on_leave",
  "suspended",
  "terminated",
]);
export type EmploymentStatus = z.infer<typeof EmploymentStatusSchema>;

export const EmploymentTypeSchema = z.enum([
  "full_time",
  "part_time",
  "contract",
  "temporary",
]);

export const CreateEmployeeSchema = z.object({
  employeeCode: z.string().min(2).max(32),
  fullName: z.string().min(2).max(150),
  fullNameAr: z.string().max(150).optional(),
  workEmail: z.string().email().optional().or(z.literal("")),
  personalEmail: z.string().email().optional().or(z.literal("")),
  phone: z.string().max(32).optional(),
  dateOfBirth: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional()
    .or(z.literal("")),
  gender: z.string().max(32).optional(),
  nationality: z.string().max(80).optional(),
  emergencyContactName: z.string().max(120).optional(),
  emergencyContactPhone: z.string().max(32).optional(),
  residentialAddress: z.string().max(300).optional(),
  branchId: z.string().uuid().nullable().optional(),
  departmentId: z.string().uuid().nullable().optional(),
  designationId: z.string().uuid().nullable().optional(),
  managerId: z.string().uuid().nullable().optional(),
  employmentType: EmploymentTypeSchema.default("full_time"),
  employmentStatus: EmploymentStatusSchema.default("active"),
  workLocation: z.string().max(150).optional(),
  hireDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  preferredLanguage: z.enum(["en", "ar"]).default("en"),
  createPortalAccount: z.boolean().default(false),
  loginEmail: z.string().email().optional().or(z.literal("")),
  accountStatus: z
    .enum(["none", "active", "pending_invitation", "disabled"])
    .default("none"),
  roleName: ClientRoleSchema.default("employee"),
  skills: z.string().max(500).optional(),
  qualifications: z.string().max(500).optional(),
  previousExperience: z.string().max(500).optional(),
  notes: z.string().max(500).optional(),
  hrRemarks: z.string().max(500).optional(),
});
export type CreateEmployee = z.infer<typeof CreateEmployeeSchema>;

export const UpdateEmployeeSchema = CreateEmployeeSchema.partial().extend({
  id: z.string().uuid(),
});
export type UpdateEmployee = z.infer<typeof UpdateEmployeeSchema>;

/**
 * Attendance & Leave Schemas (Step 4)
 */
export const AttendanceVerificationStatusSchema = z.enum([
  "pending_verification",
  "verified",
  "correction_required",
  "rejected",
]);
export type AttendanceVerificationStatus = z.infer<
  typeof AttendanceVerificationStatusSchema
>;

export const AttendanceActionSchema = z.object({
  action: z.enum(["check_in", "check_out", "manual", "verify", "correct"]),
  recordId: z.string().uuid().optional(),
  employeeId: z.string().uuid().optional(),
  attendanceDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  status: z
    .enum(["present", "absent", "late", "half_day", "on_leave", "holiday"])
    .optional(),
  verificationStatus: AttendanceVerificationStatusSchema.optional(),
  checkInAt: z.string().optional(),
  checkOutAt: z.string().optional(),
  notes: z.string().max(300).optional(),
  correctionReason: z.string().max(500).optional(),
});
export type AttendanceAction = z.infer<typeof AttendanceActionSchema>;

export const CreateLeaveRequestSchema = z.object({
  leaveTypeId: z.string().uuid(),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  reason: z.string().max(500).optional(),
  employeeId: z.string().uuid().optional(),
});
export type CreateLeaveRequest = z.infer<typeof CreateLeaveRequestSchema>;

export const UpsertLeaveTypeSchema = z.object({
  id: z.string().uuid().optional(),
  code: z.string().min(2).max(32),
  name: z.string().min(2).max(100),
  nameAr: z.string().max(100).optional(),
  isPaid: z.boolean().default(true),
  annualAllowanceDays: z.number().min(0).max(365),
  isActive: z.boolean().default(true),
});

export const UpsertHolidaySchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(2).max(120),
  nameAr: z.string().max(120).optional(),
  holidayDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  calendarSystem: z.enum(["gregorian", "hijri"]).default("gregorian"),
  hijriDateLabel: z.string().max(64).optional(),
});

export const UpsertLeaveBalanceSchema = z.object({
  employeeId: z.string().uuid(),
  leaveTypeId: z.string().uuid(),
  year: z.number().int().min(2020).max(2100),
  entitledDays: z.number().min(0).max(365),
});

export const ReviewLeaveRequestSchema = z.object({
  requestId: z.string().uuid(),
  decision: z.enum(["approved", "rejected", "cancelled"]),
  reviewNotes: z.string().max(500).optional(),
});
export type ReviewLeaveRequest = z.infer<typeof ReviewLeaveRequestSchema>;

/**
 * Calculates inclusive calendar days between two YYYY-MM-DD dates,
 * excluding specified ISO holiday dates.
 */
export function calculateLeaveDays(
  startDate: string,
  endDate: string,
  holidayDates: string[] = []
): number {
  const start = new Date(`${startDate}T00:00:00Z`);
  const end = new Date(`${endDate}T00:00:00Z`);
  if (Number.isNaN(start.getTime()) || Number.isNaN(end.getTime()) || end < start) {
    return 0;
  }
  const holidays = new Set(holidayDates);
  let days = 0;
  for (
    let cur = new Date(start);
    cur <= end;
    cur.setUTCDate(cur.getUTCDate() + 1)
  ) {
    const iso = cur.toISOString().slice(0, 10);
    if (!holidays.has(iso)) {
      days += 1;
    }
  }
  return days;
}

/**
 * Phase 2: Exact Decimal / Minor-Unit Payroll Arithmetic (No JS floats)
 */
export function toMinorUnits(
  amount: string | number,
  currencyCode: string = "OMR"
): number {
  const decimals = getCurrencyDecimals(currencyCode);
  const str = String(amount).trim();
  const match = /^(-?)(\d+)(?:\.(\d+))?$/.exec(str);
  if (!match) {
    throw new Error(`Invalid monetary amount: ${str}`);
  }
  const sign = match[1] === "-" ? -1 : 1;
  const whole = Number(match[2]);
  const fracRaw = (match[3] ?? "").padEnd(decimals, "0").slice(0, decimals);
  const frac = fracRaw.length > 0 ? Number(fracRaw) : 0;
  return sign * (whole * 10 ** decimals + frac);
}

export function minorUnitsToDecimalString(
  minorUnits: number,
  currencyCode: string = "OMR"
): string {
  const decimals = getCurrencyDecimals(currencyCode);
  const factor = 10 ** decimals;
  const sign = minorUnits < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(minorUnits));
  const whole = Math.floor(abs / factor);
  const frac = String(abs % factor).padStart(decimals, "0");
  return `${sign}${whole}.${frac}`;
}

export function computePayrollTotals(params: {
  currency: string;
  basicSalary: string | number;
  earnings: Array<{ name: string; amount: string | number }>;
  deductions: Array<{ name: string; amount: string | number }>;
}) {
  const basicMinor = toMinorUnits(params.basicSalary, params.currency);
  const earningsMinor = params.earnings.reduce(
    (sum, item) => sum + toMinorUnits(item.amount, params.currency),
    0
  );
  const deductionsMinor = params.deductions.reduce(
    (sum, item) => sum + toMinorUnits(item.amount, params.currency),
    0
  );
  const totalEarningsMinor = basicMinor + earningsMinor;
  const netMinor = Math.max(0, totalEarningsMinor - deductionsMinor);

  return {
    basicSalary: minorUnitsToDecimalString(basicMinor, params.currency),
    totalEarnings: minorUnitsToDecimalString(
      totalEarningsMinor,
      params.currency
    ),
    totalDeductions: minorUnitsToDecimalString(
      deductionsMinor,
      params.currency
    ),
    netSalary: minorUnitsToDecimalString(netMinor, params.currency),
  };
}

/**
 * Phase 2: Document, Payroll & Notification Zod Schemas
 */
export const CreateDocumentSchema = z.object({
  employeeId: z.string().uuid(),
  categoryId: z.string().uuid(),
  title: z.string().trim().max(150).optional(),
  documentNumber: z.string().max(64).optional(),
  storagePath: z.string().min(3).max(300),
  mimeType: z
    .enum(["application/pdf", "image/jpeg", "image/png"])
    .default("application/pdf"),
  fileSizeBytes: z
    .number()
    .int()
    .positive()
    .max(10 * 1024 * 1024)
    .default(1024),
  issueDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  expiryDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
});
export type CreateDocument = z.infer<typeof CreateDocumentSchema>;

export type PayrollStatus = "draft" | "calculated" | "approved" | "paid";

export function canTransitionPayrollPeriod(
  current: PayrollStatus,
  next: PayrollStatus
): boolean {
  if ((current === "draft" || current === "calculated") && next === "approved") {
    return true;
  }
  if (current === "approved" && next === "paid") return true;
  return false;
}

export const CreateSalaryStructureSchema = z.object({
  employeeId: z.string().uuid(),
  currency: z.string().length(3).default("OMR"),
  basicSalary: z.union([z.string(), z.number()]),
  effectiveFrom: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  components: z
    .array(
      z.object({
        name: z.string().min(1).max(100),
        nameAr: z.string().max(100).optional(),
        componentType: z.enum(["earning", "deduction"]),
        amount: z.union([z.string(), z.number()]),
      })
    )
    .default([]),
});
export type CreateSalaryStructure = z.infer<typeof CreateSalaryStructureSchema>;

export const CreatePayrollPeriodSchema = z.object({
  periodCode: z.string().min(3).max(32),
  startDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  endDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  currency: z.string().length(3).default("OMR"),
  employeeIds: z.array(z.string().uuid()).optional(),
});
export type CreatePayrollPeriod = z.infer<typeof CreatePayrollPeriodSchema>;

export const UpsertCatalogComponentSchema = z.object({
  id: z.string().uuid().optional(),
  name: z.string().min(2).max(100),
  nameAr: z.string().max(100).optional(),
  componentType: z.enum(["earning", "deduction"]),
  calculationMethod: z.enum(["fixed", "variable"]).default("fixed"),
  defaultAmount: z.union([z.string(), z.number()]).default("0.000"),
  isActive: z.boolean().default(true),
});
export type UpsertCatalogComponent = z.infer<
  typeof UpsertCatalogComponentSchema
>;

export const UpdatePayrollSettingsSchema = z.object({
  frequency: z.enum(["monthly"]).default("monthly"),
  currency: z.string().length(3).default("OMR"),
  paymentDay: z.number().int().min(1).max(31).default(28),
  workingDaysPerMonth: z.number().int().min(1).max(31).default(22),
  workingHoursPerDay: z.number().min(1).max(24).default(8),
  cutoffDay: z.number().int().min(1).max(31).default(25),
  overtimeMultiplier: z.number().min(1).max(5).default(1.25),
  unpaidLeaveDeductionPolicy: z
    .enum(["prorated_daily", "none", "manual_adjustment"])
    .default("prorated_daily"),
  requireApprovalBeforeLock: z.boolean().default(true),
  requireSecondReviewer: z.boolean().default(false),
  autoPublishPayslips: z.boolean().default(false),
});
export type UpdatePayrollSettings = z.infer<typeof UpdatePayrollSettingsSchema>;

export const CreatePayrollAdjustmentSchema = z.object({
  payrollPeriodId: z.string().uuid(),
  employeeId: z.string().uuid(),
  componentName: z.string().min(2).max(100),
  adjustmentType: z.enum(["earning", "deduction"]),
  category: z
    .enum([
      "bonus",
      "incentive",
      "commission",
      "overtime",
      "reimbursement",
      "loan_repayment",
      "salary_advance",
      "unpaid_leave",
      "other",
    ])
    .default("other"),
  amount: z.union([z.string(), z.number()]),
  description: z.string().min(3).max(400),
});

export const ReviewPayrollAdjustmentSchema = z.object({
  adjustmentId: z.string().uuid(),
  decision: z.enum(["approved", "rejected"]),
});

export const RecordPayrollPaymentSchema = z.object({
  payrollPeriodId: z.string().uuid(),
  payrollRecordId: z.string().uuid(),
  employeeId: z.string().uuid(),
  paymentMethod: z.enum(["bank_transfer", "cash", "other"]).default("bank_transfer"),
  paymentDate: z
    .string()
    .regex(/^\d{4}-\d{2}-\d{2}$/)
    .optional(),
  transactionReference: z.string().max(120).optional(),
  status: z.enum([
    "awaiting_payment",
    "processing",
    "paid",
    "failed",
    "on_hold",
  ]),
  notes: z.string().max(400).optional(),
});

export function computeProratedMinorUnits(
  amountMinor: number,
  totalPeriodDays: number,
  eligibleDays: number
): number {
  if (totalPeriodDays <= 0 || eligibleDays >= totalPeriodDays) return amountMinor;
  if (eligibleDays <= 0) return 0;
  return Math.round((amountMinor * eligibleDays) / totalPeriodDays);
}

export const PayrollDecisionSchema = z.object({
  periodId: z.string().uuid(),
  status: z.enum(["approved", "paid"]),
});
export type PayrollDecision = z.infer<typeof PayrollDecisionSchema>;

export const MarkNotificationReadSchema = z.object({
  notificationId: z.string().uuid(),
});
export type MarkNotificationRead = z.infer<typeof MarkNotificationReadSchema>;

export const AssignRoleSchema = z.object({
  userId: z.string().uuid(),
  roleName: ClientRoleSchema.exclude(["support_observer"]),
});
export type AssignRole = z.infer<typeof AssignRoleSchema>;

/**
 * Offboarding Export Manifest Schema (Refinement #3)
 */
export const ExportManifestEntrySchema = z.object({
  path: z.string().min(1),
  recordCount: z.number().int().nonnegative().optional(),
  sizeBytes: z.number().int().nonnegative(),
  sha256: z.string().regex(/^[a-f0-9]{64}$/),
});

export const OffboardingManifestSchema = z.object({
  exportId: z.string().uuid(),
  companyCode: z.string().min(1),
  generatedAt: z.string().datetime(),
  archiveChecksumSha256: z.string().regex(/^[a-f0-9]{64}$/),
  files: z.array(ExportManifestEntrySchema),
});
export type OffboardingManifest = z.infer<typeof OffboardingManifestSchema>;

/**
 * Installation-Specific Rollback Schema (Refinement #4)
 */
export const InstallationRollbackRequestSchema = z.object({
  targetVersion: z.string().regex(/^\d+\.\d+\.\d+$/),
  reason: z.string().min(5).max(500),
});
export type InstallationRollbackRequest = z.infer<
  typeof InstallationRollbackRequestSchema
>;

/**
 * Strict Allowlisted Telemetry Event Schema (Zero HR PII)
 */
export const TelemetryEventSchema = z
  .object({
    appVersion: z.string().min(1).max(32),
    serviceName: z.string().min(1).max(64),
    errorCode: z.string().min(1).max(64),
    severity: z.enum(["info", "warning", "error", "critical"]),
    sanitizedMessage: z.string().min(1).max(500),
    deploymentId: z.string().max(64).optional(),
    occurredAt: z.string().datetime(),
  })
  .strict();
export type TelemetryEvent = z.infer<typeof TelemetryEventSchema>;

export const TelemetryBatchSchema = z
  .object({
    events: z.array(TelemetryEventSchema).min(1).max(50),
  })
  .strict();
export type TelemetryBatch = z.infer<typeof TelemetryBatchSchema>;

/**
 * Centralized Currency Catalog & Exact Minor-Unit Currency Helpers
 */
export interface CurrencyConfig {
  code: string;
  name: string;
  symbol: string;
  decimalPlaces: number;
  prefixSymbol?: boolean;
}

export const SUPPORTED_CURRENCIES: CurrencyConfig[] = [
  { code: "OMR", name: "Omani Rial", symbol: "OMR", decimalPlaces: 3 },
  { code: "INR", name: "Indian Rupee", symbol: "₹", decimalPlaces: 2, prefixSymbol: true },
  { code: "USD", name: "US Dollar", symbol: "$", decimalPlaces: 2, prefixSymbol: true },
  { code: "AED", name: "UAE Dirham", symbol: "AED", decimalPlaces: 2 },
  { code: "SAR", name: "Saudi Riyal", symbol: "SAR", decimalPlaces: 2 },
  { code: "QAR", name: "Qatari Riyal", symbol: "QAR", decimalPlaces: 2 },
  { code: "KWD", name: "Kuwaiti Dinar", symbol: "KWD", decimalPlaces: 3 },
  { code: "BHD", name: "Bahraini Dinar", symbol: "BHD", decimalPlaces: 3 },
  { code: "EUR", name: "Euro", symbol: "€", decimalPlaces: 2, prefixSymbol: true },
  { code: "GBP", name: "British Pound", symbol: "£", decimalPlaces: 2, prefixSymbol: true },
];

export function getCurrencyConfig(currencyCode: string = "OMR"): CurrencyConfig {
  const upper = currencyCode.trim().toUpperCase();
  return (
    SUPPORTED_CURRENCIES.find((c) => c.code === upper) ?? {
      code: upper || "OMR",
      name: upper || "OMR",
      symbol: upper || "OMR",
      decimalPlaces: getCurrencyDecimals(upper || "OMR"),
    }
  );
}

export function formatCurrencyAmount(
  amount: string | number | null | undefined,
  currencyCode: string = "OMR"
): string {
  const cfg = getCurrencyConfig(currencyCode);
  let formatted = (0).toFixed(cfg.decimalPlaces);
  if (amount !== null && amount !== undefined && String(amount).trim() !== "") {
    try {
      const minor = toMinorUnits(amount, cfg.code);
      formatted = minorUnitsToDecimalString(minor, cfg.code);
    } catch {
      const n = Number(amount);
      formatted = Number.isFinite(n)
        ? n.toFixed(cfg.decimalPlaces)
        : (0).toFixed(cfg.decimalPlaces);
    }
  }
  return cfg.prefixSymbol ? `${cfg.symbol}${formatted}` : `${cfg.code} ${formatted}`;
}

export function getCurrencyDecimals(currencyCode: string): number {
  const threeDecimalCurrencies = new Set(["OMR", "BHD", "KWD", "JOD", "IQD"]);
  return threeDecimalCurrencies.has(currencyCode.toUpperCase()) ? 3 : 2;
}

export function formatMinorUnits(
  minorUnits: number,
  currencyCode: string = "OMR"
): string {
  const decimals = getCurrencyDecimals(currencyCode);
  const factor = 10 ** decimals;
  const sign = minorUnits < 0 ? "-" : "";
  const abs = Math.abs(Math.trunc(minorUnits));
  const whole = Math.floor(abs / factor);
  const frac = String(abs % factor).padStart(decimals, "0");
  return `${sign}${whole}.${frac} ${currencyCode.toUpperCase()}`;
}

/**
 * ==============================================================================
 * HR360 V2.0 — Multi-Tenancy, Provisioning, Onboarding, Email & Import Contracts
 * ==============================================================================
 */
export const DeploymentModelSchema = z.enum([
  "central_saas",
  "dedicated_enterprise",
]);
export type DeploymentModel = z.infer<typeof DeploymentModelSchema>;

export function resolveDeploymentMode(raw?: string | null): DeploymentModel {
  return raw === "dedicated_enterprise" ? "dedicated_enterprise" : "central_saas";
}

export const TenantStatusSchema = z.enum([
  "provisioning",
  "pending_hr_activation",
  "setup_in_progress",
  "active",
  "suspended",
  "expired",
  "offboarding",
  "archived",
]);
export type TenantStatus = z.infer<typeof TenantStatusSchema>;

export const MembershipStatusSchema = z.enum([
  "active",
  "invited",
  "suspended",
  "revoked",
  "expired",
]);
export type MembershipStatus = z.infer<typeof MembershipStatusSchema>;

export const InvitationStatusSchema = z.enum([
  "not_invited",
  "pending",
  "queued",
  "sending",
  "accepted_by_provider",
  "delivered",
  "bounced",
  "failed",
  "expired",
  "activated",
  "revoked",
]);
export type InvitationStatus = z.infer<typeof InvitationStatusSchema>;

export const EmailTemplateIdSchema = z.enum([
  "hr_manager_invitation",
  "employee_invitation",
  "invitation_reminder",
  "password_reset",
  "account_activated",
  "account_disabled",
  "leave_submitted",
  "leave_approved",
  "leave_rejected",
  "attendance_correction",
  "payslip_available",
  "document_expiry",
  "policy_acknowledgement",
  "company_announcement",
  "subscription_notification",
]);
export type EmailTemplateId = z.infer<typeof EmailTemplateIdSchema>;

export const EmailJobStatusSchema = z.enum([
  "queued",
  "sending",
  "accepted_by_provider",
  "delivered",
  "bounced",
  "failed",
]);
export type EmailJobStatus = z.infer<typeof EmailJobStatusSchema>;

export const ProvisionTenantSchema = z.object({
  companyCode: z
    .string()
    .min(2)
    .max(32)
    .regex(/^[A-Z0-9_-]+$/i, "Alphanumeric, dash or underscore only"),
  companyName: z.string().min(2).max(160),
  companyNameAr: z.string().max(160).optional(),
  deploymentModel: DeploymentModelSchema.default("central_saas"),
  subscriptionPlan: z.string().min(2).max(60).default("standard"),
  country: z.string().min(2).max(60).default("OM"),
  hrManagerName: z.string().min(2).max(160),
  hrManagerEmail: z.string().email(),
  defaultCurrency: z.string().min(3).max(3).default("OMR"),
  defaultLanguage: z.enum(["en", "ar"]).default("en"),
});
export type ProvisionTenantInput = z.infer<typeof ProvisionTenantSchema>;

export const BulkInviteRequestSchema = z.object({
  employeeIds: z.array(z.string().uuid()).min(1).max(200),
  resend: z.boolean().default(false),
});

export const ImportEmployeeRowSchema = z.object({
  employeeCode: z.string().min(1).max(40),
  fullName: z.string().min(2).max(160),
  fullNameAr: z.string().max(160).optional(),
  personalEmail: z.string().email().optional().or(z.literal("")),
  workEmail: z.string().email().optional().or(z.literal("")),
  phone: z.string().min(4).max(32),
  hireDate: z.string().regex(/^\d{4}-\d{2}-\d{2}$/),
  employmentType: z
    .enum(["full_time", "part_time", "contract", "temporary"])
    .default("full_time"),
  employmentStatus: z
    .enum(["active", "probation", "on_leave", "suspended", "terminated"])
    .default("active"),
  departmentName: z.string().max(120).optional(),
  designationTitle: z.string().max(120).optional(),
  reportingManagerCode: z.string().max(40).optional(),
  basicSalary: z.union([z.number().min(0), z.string()]).optional(),
  notes: z.string().max(1000).optional(),
});
export type ImportEmployeeRow = z.infer<typeof ImportEmployeeRowSchema>;

export const SetupWizardSaveSchema = z.object({
  currentStep: z.number().int().min(1).max(6),
  markComplete: z.boolean().default(false),
  stepData: z.record(z.unknown()),
});

