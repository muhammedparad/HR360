import { formatCurrencyAmount, getCurrencyConfig } from "@hr360/hr-core";

export type ReportCategoryId =
  | "employees"
  | "attendance"
  | "leave"
  | "payroll"
  | "documents"
  | "lifecycle"
  | "workforce"
  | "audit"
  | "notifications"
  | "custom";

export interface ReportCategoryDef {
  id: ReportCategoryId;
  title: string;
  titleAr: string;
  subtitle: string;
  subtitleAr: string;
  hrOnly?: boolean;
}

export interface ReportDef {
  id: string;
  categoryId: ReportCategoryId;
  title: string;
  titleAr: string;
  description: string;
  descriptionAr: string;
  hrOnly?: boolean;
  frequent?: boolean;
}

export interface ReportFilters {
  fromDate: string;
  toDate: string;
  departmentId: string;
  employeeId: string;
  status: string;
  expiryDays: number;
  search: string;
  comparePrevious: boolean;
}

export interface SavedReportConfig {
  id: string;
  name: string;
  reportId: string;
  filters: ReportFilters;
  createdAt: string;
  customConfig?: {
    dataset: "employees" | "attendance" | "leave" | "documents" | "payroll" | "audit";
    columns: string[];
    groupBy: "none" | "department" | "status";
  };
}

export interface ReportPayload {
  currency: string;
  currencyDecimalPlaces: number;
  company: {
    name: string;
    nameAr: string | null;
    currency: string;
    currencyDecimalPlaces: number;
  };
  overview: {
    totalEmployees: number;
    activeEmployees: number;
    presentToday: number;
    pendingLeave: number;
    payrollStatus: string;
    payrollPeriodCode: string | null;
    pendingVerifications: number;
    anomalousAttendance: number;
    expiringDocumentsCount: number;
    expiredDocumentsCount: number;
    missingSalaryCount: number;
  };
  insights: Array<{
    id: string;
    severity: "warning" | "error" | "info";
    title: string;
    description: string;
    count: number;
    targetPage: "leave" | "attendance" | "documents" | "payroll" | "employees";
  }>;
  trends: {
    attendanceDaily: Array<{
      date: string;
      verified: number;
      pending: number;
      anomaly: number;
    }>;
    leaveByType: Array<{
      type: string;
      approvedDays: number;
      pendingDays: number;
      count: number;
    }>;
    departmentDistribution: Array<{ name: string; count: number }>;
    payrollByPeriod: Array<{
      periodCode: string;
      status: string;
      currency: string;
      gross: number;
      deductions: number;
      net: number;
    }>;
  };
  headcount: {
    total: number;
    byStatus: Record<string, number>;
    byDepartment: Record<string, number>;
  };
  attendance: {
    totalRecords: number;
    verifiedRecords: number;
    byStatus: Record<string, number>;
    totalWorkedMinutes: number;
    totalOvertimeMinutes: number;
  };
  leave: {
    totalRequests: number;
    byStatus: Record<string, number>;
    approvedLeaveDays: number;
  };
  datasets: {
    departments: Array<{ id: string; name: string; name_ar?: string | null }>;
    designations: Array<{ id: string; title: string; title_ar?: string | null }>;
    employees: Array<Record<string, unknown>>;
    attendance: Array<Record<string, unknown>>;
    leaveRequests: Array<Record<string, unknown>>;
    leaveBalances: Array<Record<string, unknown>>;
    documents: Array<Record<string, unknown>>;
    salaryStructures: Array<Record<string, unknown>>;
    payrollPeriods: Array<Record<string, unknown>>;
    payrollRecords: Array<Record<string, unknown>>;
    payrollPayments: Array<Record<string, unknown>>;
    payrollAdjustments: Array<Record<string, unknown>>;
    auditLogs: Array<Record<string, unknown>>;
    notifications: Array<Record<string, unknown>>;
  };
}

export const REPORT_CATEGORIES: ReportCategoryDef[] = [
  {
    id: "employees",
    title: "Employee Reports",
    titleAr: "تقارير الموظفين",
    subtitle: "Directory, headcount, joiners, exits & changes",
    subtitleAr: "الدليل، التعداد، المنضمون والمغادرون",
  },
  {
    id: "attendance",
    title: "Attendance",
    titleAr: "الحضور والانصراف",
    subtitle: "Daily logs, verification, overtime & anomalies",
    subtitleAr: "الحضور اليومي، التحقق، العمل الإضافي والتنبيهات",
  },
  {
    id: "leave",
    title: "Leave",
    titleAr: "الإجازات",
    subtitle: "Balances, utilisation, calendar & approvals",
    subtitleAr: "الأرصدة، الاستخدام، التقويم والموافقات",
  },
  {
    id: "payroll",
    title: "Payroll",
    titleAr: "الرواتب",
    subtitle: "Monthly runs, salary structures, payslips & payments",
    subtitleAr: "مسير الرواتب، الهياكل، القسائم والمدفوعات",
    hrOnly: true,
  },
  {
    id: "documents",
    title: "Documents",
    titleAr: "المستندات",
    subtitle: "Passport, Resident ID, visa & contract expiry",
    subtitleAr: "تتبع انتهاء الجوازات والإقامات والتأشيرات والعقود",
  },
  {
    id: "lifecycle",
    title: "Employee Lifecycle",
    titleAr: "دورة حياة الموظف",
    subtitle: "Tenure, joiners, exits & work anniversaries",
    subtitleAr: "الأقدمية، المنضمون، المغادرون وذكرى التعيين",
  },
  {
    id: "workforce",
    title: "Workforce Planning",
    titleAr: "تخطيط القوى العاملة",
    subtitle: "Department distribution, ratios & expenditure",
    subtitleAr: "توزيع الأقسام، النسب والتكاليف",
  },
  {
    id: "audit",
    title: "HR Operations & Audit",
    titleAr: "عمليات الموارد البشرية والتدقيق",
    subtitle: "Approvals, corrections, salary & access logs",
    subtitleAr: "سجلات الموافقات والتصحيحات والتغييرات",
    hrOnly: true,
  },
  {
    id: "notifications",
    title: "Notifications & Follow-up",
    titleAr: "الإشعارات والمتابعة",
    subtitle: "Sent alerts, reminders & pending HR actions",
    subtitleAr: "التنبيهات المرسلة والإجراءات المعلقة",
  },
  {
    id: "custom",
    title: "Custom Reports",
    titleAr: "تقارير مخصصة",
    subtitle: "Build, filter, group & save custom reports",
    subtitleAr: "إنشاء وتصفية وحفظ التقارير المخصصة",
  },
];

export const REPORT_CATALOG: ReportDef[] = [
  // A. Employee Reports (11)
  { id: "emp-master", categoryId: "employees", title: "Employee Master Report", titleAr: "التقرير الشامل للموظفين", description: "Complete employee directory with status and department", descriptionAr: "الدليل الكامل للموظفين مع الحالة والقسم", frequent: true },
  { id: "emp-active", categoryId: "employees", title: "Active Employees", titleAr: "الموظفون النشطون", description: "Currently active and probation employees", descriptionAr: "الموظفون النشطون وفترة التجربة" },
  { id: "emp-inactive", categoryId: "employees", title: "Inactive Employees", titleAr: "الموظفون غير النشطين", description: "Resigned, terminated, or inactive staff", descriptionAr: "المستقيلون والمنتهية خدماتهم" },
  { id: "emp-joiners", categoryId: "employees", title: "New Joiners", titleAr: "المنضمون الجدد", description: "Employees hired within the selected period", descriptionAr: "الموظفون المعينون خلال الفترة" },
  { id: "emp-exit", categoryId: "employees", title: "Employee Exit Report", titleAr: "تقرير مغادرة الموظفين", description: "Terminated or offboarded employees", descriptionAr: "الموظفون المغادرون" },
  { id: "emp-dept", categoryId: "employees", title: "Department-wise Report", titleAr: "تقرير الأقسام", description: "Employee count per department", descriptionAr: "عدد الموظفين في كل قسم" },
  { id: "emp-desig", categoryId: "employees", title: "Designation Report", titleAr: "تقرير المسميات الوظيفية", description: "Employees grouped by designation", descriptionAr: "الموظفون حسب المسمى الوظيفي" },
  { id: "emp-type", categoryId: "employees", title: "Employment Type Report", titleAr: "تقرير نوع التوظيف", description: "Full-time, part-time, contract breakdown", descriptionAr: "دوام كامل، جزئي، عقود" },
  { id: "emp-export", categoryId: "employees", title: "Employee Directory Export", titleAr: "تصدير دليل الموظفين", description: "Full export-ready employee roster", descriptionAr: "قائمة كاملة جاهزة للتصدير" },
  { id: "emp-profile", categoryId: "employees", title: "Employee Profile Report", titleAr: "تقرير ملفات الموظفين", description: "Detailed contact, manager & account status", descriptionAr: "بيانات الاتصال والمدير وحالة الحساب" },
  { id: "emp-changes", categoryId: "employees", title: "Employee Changes Report", titleAr: "تقرير تغييرات الموظفين", description: "Audit trail of employee profile updates", descriptionAr: "سجل تعديلات ملفات الموظفين" },

  // B. Attendance Reports (14)
  { id: "att-monthly", categoryId: "attendance", title: "Monthly Attendance Summary", titleAr: "ملخص الحضور الشهري", description: "Verified vs pending attendance overview", descriptionAr: "ملخص الحضور المؤكد والمعلق", frequent: true },
  { id: "att-daily", categoryId: "attendance", title: "Daily Attendance", titleAr: "الحضور اليومي", description: "Daily check-ins, check-outs & status", descriptionAr: "سجلات الدخول والخروج اليومية" },
  { id: "att-individual", categoryId: "attendance", title: "Individual Attendance", titleAr: "حضور موظف محدد", description: "Complete employee attendance history", descriptionAr: "سجل الحضور الكامل للموظف" },
  { id: "att-late", categoryId: "attendance", title: "Late Arrival Report", titleAr: "تقرير التأخير", description: "Records flagged as late arrivals", descriptionAr: "حالات التأخر في الحضور" },
  { id: "att-early", categoryId: "attendance", title: "Early Departure Report", titleAr: "تقرير المغادرة المبكرة", description: "Half-day or early check-out records", descriptionAr: "سجلات الخروج المبكر" },
  { id: "att-missing-in", categoryId: "attendance", title: "Missing Check-in Report", titleAr: "تقرير فقدان تسجيل الدخول", description: "Unverified records missing check-in time", descriptionAr: "سجلات تفتقد وقت الدخول" },
  { id: "att-missing-out", categoryId: "attendance", title: "Missing Check-out Report", titleAr: "تقرير فقدان تسجيل الخروج", description: "Incomplete records missing check-out", descriptionAr: "سجلات تفتقد وقت الخروج" },
  { id: "att-overtime", categoryId: "attendance", title: "Overtime Report", titleAr: "تقرير العمل الإضافي", description: "Verified overtime minutes logged", descriptionAr: "ساعات العمل الإضافي المؤكدة" },
  { id: "att-hours", categoryId: "attendance", title: "Working Hours Report", titleAr: "تقرير ساعات العمل", description: "Verified actual working hours", descriptionAr: "ساعات العمل الفعلية المؤكدة" },
  { id: "att-verification", categoryId: "attendance", title: "Attendance Verification", titleAr: "حالة التحقق من الحضور", description: "Pending, verified, and flagged breakdown", descriptionAr: "توزيع السجلات المؤكدة والمعلقة" },
  { id: "att-corrections", categoryId: "attendance", title: "Attendance Corrections", titleAr: "تصحيحات الحضور", description: "Manually corrected records and reasons", descriptionAr: "السجلات المصححة وأسبابها" },
  { id: "att-absence", categoryId: "attendance", title: "Absence Report", titleAr: "تقرير الغياب", description: "Confirmed absence records only", descriptionAr: "حالات الغياب المؤكدة فقط" },
  { id: "att-dept", categoryId: "attendance", title: "Department Attendance", titleAr: "حضور الأقسام", description: "Attendance hours & verification by department", descriptionAr: "ساعات الحضور حسب القسم" },
  { id: "att-exceptions", categoryId: "attendance", title: "Attendance Exceptions", titleAr: "استثناءات الحضور", description: "Anomalies, rejected & incomplete records", descriptionAr: "الحالات الشاذة والمرفوضة" },

  // C. Leave Reports (13)
  { id: "lv-balance", categoryId: "leave", title: "Leave Balance Report", titleAr: "تقرير أرصدة الإجازات", description: "Entitled, used, pending & remaining days", descriptionAr: "المستحق والمستخدم والمعلق والمتبقي", frequent: true },
  { id: "lv-summary", categoryId: "leave", title: "Leave Summary", titleAr: "ملخص الإجازات", description: "Company leave requests by status", descriptionAr: "إحصائيات طلبات الإجازات" },
  { id: "lv-individual", categoryId: "leave", title: "Individual Leave History", titleAr: "سجل إجازات الموظف", description: "Leave history per employee", descriptionAr: "سجل الإجازات لكل موظف" },
  { id: "lv-utilisation", categoryId: "leave", title: "Leave Utilisation", titleAr: "نسبة استخدام الإجازات", description: "Percentage of annual entitlement used", descriptionAr: "نسبة الاستهلاك من الرصيد" },
  { id: "lv-pending", categoryId: "leave", title: "Pending Leave Requests", titleAr: "طلبات الإجازة المعلقة", description: "Requests awaiting approval", descriptionAr: "الطلبات بانتظار الموافقة" },
  { id: "lv-approved", categoryId: "leave", title: "Approved Leave Report", titleAr: "الإجازات المعتمدة", description: "All approved leave requests", descriptionAr: "سجلات الإجازات المعتمدة" },
  { id: "lv-rejected", categoryId: "leave", title: "Rejected Leave Report", titleAr: "الإجازات المرفوضة", description: "Rejected requests with review notes", descriptionAr: "الطلبات المرفوضة والملاحظات" },
  { id: "lv-type", categoryId: "leave", title: "Leave Type Analysis", titleAr: "تحليل أنواع الإجازات", description: "Usage across annual, sick, unpaid, etc.", descriptionAr: "توزيع الإجازات حسب النوع" },
  { id: "lv-dept", categoryId: "leave", title: "Department Leave Analysis", titleAr: "إجازات الأقسام", description: "Approved leave days per department", descriptionAr: "أيام الإجازات لكل قسم" },
  { id: "lv-calendar", categoryId: "leave", title: "Upcoming Leave Calendar", titleAr: "تقويم الإجازات القادمة", description: "Employees scheduled away on upcoming dates", descriptionAr: "الموظفون في إجازة قادمة" },
  { id: "lv-unpaid", categoryId: "leave", title: "Unpaid Leave Report", titleAr: "الإجازات غير المدفوعة", description: "Approved unpaid leave records", descriptionAr: "سجلات الإجازات غير مدفوعة الأجر" },
  { id: "lv-accrual", categoryId: "leave", title: "Leave Liability / Accrual", titleAr: "استحقاقات الإجازات", description: "Remaining leave days across staff", descriptionAr: "الأيام المتبقية المستحقة للموظفين" },
  { id: "lv-adjustments", categoryId: "leave", title: "Leave Adjustments", titleAr: "تعديلات أرصدة الإجازات", description: "Audit log of leave balance adjustments", descriptionAr: "سجل تعديلات الأرصدة" },

  // D. Payroll & Salary Reports (14 - HR Manager only)
  { id: "pay-summary", categoryId: "payroll", title: "Monthly Payroll Summary", titleAr: "ملخص الرواتب الشهري", description: "Gross, deductions & net salary by period", descriptionAr: "الإجمالي والخصومات وصافي الراتب", hrOnly: true, frequent: true },
  { id: "pay-employee", categoryId: "payroll", title: "Employee Salary Report", titleAr: "رواتب الموظفين", description: "Historical payroll snapshot per employee", descriptionAr: "تفاصيل رواتب الموظفين التاريخية", hrOnly: true },
  { id: "pay-structure", categoryId: "payroll", title: "Salary Structure Report", titleAr: "تقرير هياكل الرواتب", description: "Active basic salary & component breakdowns", descriptionAr: "الراتب الأساسي والبدلات النشطة", hrOnly: true },
  { id: "pay-allowance", categoryId: "payroll", title: "Allowance Report", titleAr: "تقرير البدلات", description: "Housing, transport & other allowances", descriptionAr: "بدل السكن والنقل والبدلات الأخرى", hrOnly: true },
  { id: "pay-deduction", categoryId: "payroll", title: "Deduction Report", titleAr: "تقرير الخصومات", description: "All salary deductions by period", descriptionAr: "جميع خصومات الرواتب", hrOnly: true },
  { id: "pay-overtime", categoryId: "payroll", title: "Overtime Payment Report", titleAr: "مدفوعات العمل الإضافي", description: "Overtime adjustments & payouts", descriptionAr: "مبالغ العمل الإضافي", hrOnly: true },
  { id: "pay-bonus", categoryId: "payroll", title: "Bonus & Incentive Report", titleAr: "المكافآت والحوافز", description: "Variable earnings & adjustments", descriptionAr: "المكافآت والعمولات", hrOnly: true },
  { id: "pay-compare", categoryId: "payroll", title: "Payroll Comparison", titleAr: "مقارنة مسيرات الرواتب", description: "Period-over-period payroll expenditure", descriptionAr: "مقارنة التكاليف بين الفترات", hrOnly: true },
  { id: "pay-status", categoryId: "payroll", title: "Payment Status Report", titleAr: "حالة المدفوعات", description: "Paid, pending, failed & on-hold payments", descriptionAr: "حالة تحويل الرواتب", hrOnly: true },
  { id: "pay-outstanding", categoryId: "payroll", title: "Outstanding Salary Report", titleAr: "الرواتب المستحقة غير المدفوعة", description: "Approved payroll awaiting disbursement", descriptionAr: "الرواتب المعتمدة قيد الدفع", hrOnly: true },
  { id: "pay-payslips", categoryId: "payroll", title: "Payslip Register", titleAr: "سجل قسائم الرواتب", description: "Generated payslips for approved periods", descriptionAr: "سجل القسائم المصدرة", hrOnly: true },
  { id: "pay-revision", categoryId: "payroll", title: "Salary Revision Report", titleAr: "تقرير تعديلات الرواتب", description: "Historical effective-dated salary revisions", descriptionAr: "تاريخ تعديلات الرواتب", hrOnly: true },
  { id: "pay-adjustment", categoryId: "payroll", title: "Payroll Adjustment Report", titleAr: "تقرير تسويات الرواتب", description: "One-time bonuses, loans & adjustments", descriptionAr: "التسويات والمكافآت والاستقطاعات", hrOnly: true },
  { id: "pay-settlement", categoryId: "payroll", title: "Final Settlement Report", titleAr: "تقرير التسوية النهائية", description: "Terminated employees payroll snapshots", descriptionAr: "سجلات رواتب المنتهية خدماتهم", hrOnly: true },

  // E. Employee Documents Reports (9)
  { id: "doc-expiring", categoryId: "documents", title: "Documents Expiring Soon", titleAr: "مستندات قريبة الانتهاء", description: "Documents expiring within 7/15/30/60/90 days", descriptionAr: "المستندات التي تنتهي صلاحيتها قريباً", frequent: true },
  { id: "doc-register", categoryId: "documents", title: "Employee Document Register", titleAr: "سجل مستندات الموظفين", description: "All uploaded documents per employee", descriptionAr: "كافة مستندات الموظفين" },
  { id: "doc-expired", categoryId: "documents", title: "Expired Documents", titleAr: "المستندات المنتهية", description: "Documents already past expiry date", descriptionAr: "المستندات منتهية الصلاحية" },
  { id: "doc-missing", categoryId: "documents", title: "Missing Documents", titleAr: "المستندات الناقصة", description: "Active employees without uploaded documents", descriptionAr: "الموظفون بدون مستندات مرفوعة" },
  { id: "doc-passport", categoryId: "documents", title: "Passport Expiry", titleAr: "انتهاء جوازات السفر", description: "Passport expiry tracking", descriptionAr: "متابعة صلاحية جوازات السفر" },
  { id: "doc-resident", categoryId: "documents", title: "Resident ID Expiry", titleAr: "انتهاء بطاقات الإقامة", description: "Resident ID expiry tracking", descriptionAr: "متابعة صلاحية بطاقات الإقامة" },
  { id: "doc-visa", categoryId: "documents", title: "Visa Expiry", titleAr: "انتهاء التأشيرات", description: "Visa expiry tracking", descriptionAr: "متابعة صلاحية التأشيرات" },
  { id: "doc-contract", categoryId: "documents", title: "Contract Expiry", titleAr: "انتهاء العقود", description: "Employment contract expiry tracking", descriptionAr: "متابعة عقود العمل" },
  { id: "doc-status", categoryId: "documents", title: "Document Submission Status", titleAr: "حالة تقديم المستندات", description: "Submitted vs missing document coverage", descriptionAr: "نسبة اكتمال المستندات" },

  // F. Employee Lifecycle (6)
  { id: "life-joiners", categoryId: "lifecycle", title: "New Joiners & Probation", titleAr: "المنضمون وفترة التجربة", description: "Recent hires and probation employees", descriptionAr: "التعيينات الحديثة وفترة التجربة" },
  { id: "life-exits", categoryId: "lifecycle", title: "Resignations & Terminations", titleAr: "الاستقالات وإنهاء الخدمة", description: "Separated employees with exit dates", descriptionAr: "الموظفون المنتهية خدماتهم" },
  { id: "life-tenure", categoryId: "lifecycle", title: "Employee Tenure", titleAr: "مدة الخدمة", description: "Length of service from hire date", descriptionAr: "مدة الخدمة من تاريخ التعيين" },
  { id: "life-anniv", categoryId: "lifecycle", title: "Upcoming Work Anniversaries", titleAr: "ذكرى التعيين القادمة", description: "Employees with upcoming service milestones", descriptionAr: "الموظفون ذوو الذكرى السنوية القادمة" },
  { id: "life-transfers", categoryId: "lifecycle", title: "Department & Role Changes", titleAr: "تنقلات الأقسام والمسميات", description: "Logged employee record modifications", descriptionAr: "تغييرات الأقسام والمسميات" },
  { id: "life-revisions", categoryId: "lifecycle", title: "Salary Revisions Timeline", titleAr: "سجل تعديلات الرواتب", description: "Effective-dated salary changes", descriptionAr: "التسلسل الزمني لتعديلات الرواتب", hrOnly: true },

  // G. Department & Workforce Planning (6)
  { id: "wf-dept-headcount", categoryId: "workforce", title: "Department Headcount", titleAr: "تعداد الأقسام", description: "Active headcount per department", descriptionAr: "عدد الموظفين في كل قسم" },
  { id: "wf-dept-att", categoryId: "workforce", title: "Department Attendance", titleAr: "حضور الأقسام", description: "Verified hours & records per department", descriptionAr: "ساعات الحضور لكل قسم" },
  { id: "wf-dept-leave", categoryId: "workforce", title: "Department Leave Usage", titleAr: "استخدام الإجازات بالأقسام", description: "Approved leave days per department", descriptionAr: "أيام الإجازات المعتمدة لكل قسم" },
  { id: "wf-dept-pay", categoryId: "workforce", title: "Department Payroll Expenditure", titleAr: "تكلفة الرواتب بالأقسام", description: "Net & gross payroll per department", descriptionAr: "تكلفة الرواتب لكل قسم", hrOnly: true },
  { id: "wf-manager-ratio", categoryId: "workforce", title: "Employee-to-Manager Distribution", titleAr: "توزيع الموظفين على المدراء", description: "Direct reports per reporting manager", descriptionAr: "عدد المرؤوسين لكل مدير" },
  { id: "wf-turnover", categoryId: "workforce", title: "Workforce Growth & Turnover", titleAr: "نمو ودوران القوى العاملة", description: "Active vs terminated headcount summary", descriptionAr: "معدل النمو والدوران الوظيفي" },

  // H. HR Operations & Audit (6)
  { id: "aud-actions", categoryId: "audit", title: "HR Actions History", titleAr: "سجل إجراءات الموارد البشرية", description: "Complete chronological HR audit trail", descriptionAr: "السجل الزمني الكامل للإجراءات", hrOnly: true },
  { id: "aud-attendance", categoryId: "audit", title: "Attendance Correction Audit", titleAr: "تدقيق تصحيحات الحضور", description: "Verified and corrected attendance events", descriptionAr: "سجل تعديلات الحضور", hrOnly: true },
  { id: "aud-leave", categoryId: "audit", title: "Leave Approval History", titleAr: "سجل موافقات الإجازات", description: "Leave decisions & balance changes", descriptionAr: "قرارات الموافقة والرفض", hrOnly: true },
  { id: "aud-payroll", categoryId: "audit", title: "Payroll Approvals & Payments", titleAr: "تدقيق اعتماد الرواتب", description: "Payroll generation, approval & payment events", descriptionAr: "اعتماد الرواتب والمدفوعات", hrOnly: true },
  { id: "aud-docs", categoryId: "audit", title: "Document Operations Audit", titleAr: "تدقيق عمليات المستندات", description: "Document uploads and deletions", descriptionAr: "عمليات رفع وحذف المستندات", hrOnly: true },
  { id: "aud-access", categoryId: "audit", title: "Access & Support History", titleAr: "سجل الصلاحيات والدعم", description: "Account activations and support access grants", descriptionAr: "تفعيل الحسابات وصلاحيات الدعم", hrOnly: true },

  // I. Notifications & Follow-up (4)
  { id: "not-sent", categoryId: "notifications", title: "Notifications Sent", titleAr: "الإشعارات المرسلة", description: "All delivered system notifications", descriptionAr: "كافة التنبيهات المرسلة" },
  { id: "not-unread", categoryId: "notifications", title: "Pending / Unread Notifications", titleAr: "الإشعارات غير المقروءة", description: "Notifications awaiting acknowledgement", descriptionAr: "التنبيهات التي لم تُقرأ بعد" },
  { id: "not-reminders", categoryId: "notifications", title: "Document & Leave Alerts", titleAr: "تنبيهات المستندات والإجازات", description: "Expiry and approval notifications", descriptionAr: "تنبيهات انتهاء المستندات والموافقات" },
  { id: "not-outstanding", categoryId: "notifications", title: "Employees with Outstanding Actions", titleAr: "الموظفون ذوو الإجراءات المعلقة", description: "Staff with pending docs, salary, or leave", descriptionAr: "الموظفون ذوو المهام المعلقة" },
];

export interface BuiltReportResult {
  columns: string[];
  rows: Array<Array<string | number>>;
  totalsRow?: Array<string | number>;
  warnings: string[];
  summaryCards: Array<{ label: string; value: string }>;
  comparisonSummary?: string;
}

function inDateRange(dateStr: unknown, fromDate: string, toDate: string): boolean {
  if (typeof dateStr !== "string" || !dateStr) return !fromDate && !toDate;
  const d = dateStr.slice(0, 10);
  if (fromDate && d < fromDate) return false;
  if (toDate && d > toDate) return false;
  return true;
}

function matchesCommon(
  row: Record<string, unknown>,
  filters: ReportFilters,
  dateField?: string
): boolean {
  if (filters.employeeId && String(row.employee_id ?? row.id ?? "") !== filters.employeeId) {
    return false;
  }
  if (filters.departmentId && String(row.department_id ?? "") !== filters.departmentId) {
    // fallback if row only has department_name
    if (String(row.department_name ?? "") !== filters.departmentId) return false;
  }
  if (dateField && (filters.fromDate || filters.toDate)) {
    if (!inDateRange(row[dateField], filters.fromDate, filters.toDate)) return false;
  }
  if (filters.search.trim()) {
    const q = filters.search.trim().toLowerCase();
    const hay = Object.values(row)
      .map((v) => (v === null || v === undefined ? "" : String(v)))
      .join(" ")
      .toLowerCase();
    if (!hay.includes(q)) return false;
  }
  return true;
}

export function buildReportResult(
  reportId: string,
  payload: ReportPayload,
  filters: ReportFilters
): BuiltReportResult {
  const cfg = getCurrencyConfig(payload.currency);
  const fmtMoney = (amt: unknown) =>
    formatCurrencyAmount(Number(amt ?? 0), cfg.code);

  const warnings: string[] = [];
  const { datasets } = payload;

  // EMPLOYEE & LIFECYCLE REPORTS
  if (reportId.startsWith("emp-") || reportId.startsWith("life-")) {
    let emps = datasets.employees.filter((e) => {
      if (filters.employeeId && String(e.id) !== filters.employeeId) return false;
      if (filters.departmentId && String(e.department_id ?? "") !== filters.departmentId) {
        return false;
      }
      if (filters.status && filters.status !== "all" && String(e.employment_status) !== filters.status) {
        return false;
      }
      if (filters.search.trim()) {
        const q = filters.search.trim().toLowerCase();
        const hay = `${e.employee_code ?? ""} ${e.full_name ?? ""} ${e.department_name ?? ""} ${e.designation_title ?? ""}`.toLowerCase();
        if (!hay.includes(q)) return false;
      }
      return true;
    });

    if (reportId === "emp-active" || reportId === "life-joiners") {
      emps = emps.filter((e) => e.employment_status === "active" || e.employment_status === "probation");
    } else if (reportId === "emp-inactive" || reportId === "emp-exit" || reportId === "life-exits") {
      emps = emps.filter((e) => e.employment_status === "terminated" || e.employment_status === "inactive" || Boolean(e.termination_date));
    }
    if (reportId === "emp-joiners" && (filters.fromDate || filters.toDate)) {
      emps = emps.filter((e) => inDateRange(e.hire_date, filters.fromDate, filters.toDate));
    }

    if (reportId === "emp-dept" || reportId === "emp-desig" || reportId === "emp-type") {
      const key =
        reportId === "emp-dept"
          ? "department_name"
          : reportId === "emp-desig"
            ? "designation_title"
            : "employment_type";
      const counts = new Map<string, number>();
      for (const e of emps) {
        const label = String(e[key] ?? "Unspecified");
        counts.set(label, (counts.get(label) ?? 0) + 1);
      }
      const rows = Array.from(counts.entries()).map(([k, v]) => [k, v]);
      return {
        columns: [
          reportId === "emp-dept"
            ? "Department"
            : reportId === "emp-desig"
              ? "Designation"
              : "Employment Type",
          "Employees",
        ],
        rows,
        totalsRow: ["Total", emps.length],
        warnings,
        summaryCards: [
          { label: "Groups", value: String(rows.length) },
          { label: "Total Employees", value: String(emps.length) },
        ],
      };
    }

    const rows = emps.map((e) => [
      String(e.employee_code ?? "—"),
      String(e.full_name ?? "—"),
      String(e.department_name ?? "Unassigned"),
      String(e.designation_title ?? "Unassigned"),
      String(e.employment_type ?? "full_time"),
      String(e.employment_status ?? "active"),
      String(e.hire_date ?? "—"),
      String(e.work_email ?? "—"),
    ]);

    return {
      columns: ["Code", "Full Name", "Department", "Designation", "Type", "Status", "Hire Date", "Work Email"],
      rows,
      totalsRow: ["Total", `${emps.length} employee(s)`, "", "", "", "", "", ""],
      warnings,
      summaryCards: [
        { label: "Matched Employees", value: String(emps.length) },
        { label: "Active", value: String(emps.filter((e) => e.employment_status === "active").length) },
      ],
    };
  }

  // ATTENDANCE REPORTS
  if (reportId.startsWith("att-")) {
    let att = datasets.attendance.filter((a) => {
      if (filters.employeeId && String(a.employee_id) !== filters.employeeId) return false;
      if (filters.departmentId) {
        const emp = datasets.employees.find((e) => e.id === a.employee_id);
        if (String(emp?.department_id ?? "") !== filters.departmentId) return false;
      }
      if (filters.status && filters.status !== "all" && String(a.verification_status) !== filters.status) {
        return false;
      }
      if ((filters.fromDate || filters.toDate) && !inDateRange(a.attendance_date, filters.fromDate, filters.toDate)) {
        return false;
      }
      return true;
    });

    if (reportId === "att-late") att = att.filter((a) => a.status === "late");
    else if (reportId === "att-early") att = att.filter((a) => a.status === "half_day");
    else if (reportId === "att-missing-in") att = att.filter((a) => !a.check_in_at);
    else if (reportId === "att-missing-out") att = att.filter((a) => !a.check_out_at);
    else if (reportId === "att-overtime") att = att.filter((a) => Number(a.overtime_minutes ?? 0) > 0);
    else if (reportId === "att-corrections") att = att.filter((a) => Boolean(a.correction_reason));
    else if (reportId === "att-absence") att = att.filter((a) => a.status === "absent" && a.verification_status === "verified");
    else if (reportId === "att-exceptions") att = att.filter((a) => a.verification_status === "correction_required" || a.verification_status === "rejected" || !a.check_out_at);

    const pendingCount = att.filter((a) => a.verification_status === "pending_verification").length;
    if (pendingCount > 0) {
      warnings.push(
        `${pendingCount} record(s) are Pending Verification and are separated from confirmed totals.`
      );
    }

    const totalMinutes = att
      .filter((a) => a.verification_status === "verified")
      .reduce((acc, a) => acc + Number(a.worked_minutes ?? 0), 0);
    const totalOt = att
      .filter((a) => a.verification_status === "verified")
      .reduce((acc, a) => acc + Number(a.overtime_minutes ?? 0), 0);

    const rows = att.map((a) => [
      String(a.employee_code ?? "—"),
      String(a.employee_name ?? "Employee"),
      String(a.department_name ?? "Unassigned"),
      String(a.attendance_date ?? "—"),
      a.check_in_at ? new Date(String(a.check_in_at)).toLocaleTimeString() : "—",
      a.check_out_at ? new Date(String(a.check_out_at)).toLocaleTimeString() : "—",
      `${Math.round(Number(a.worked_minutes ?? 0))} min`,
      String(a.status ?? "—"),
      String(a.verification_status ?? "pending_verification"),
    ]);

    return {
      columns: ["Code", "Employee", "Department", "Date", "Check In", "Check Out", "Worked", "Status", "Verification"],
      rows,
      totalsRow: ["Total", `${att.length} record(s)`, "", "", "", "", `${totalMinutes} verified min`, "", `OT: ${totalOt} min`],
      warnings,
      summaryCards: [
        { label: "Records", value: String(att.length) },
        { label: "Verified Hours", value: `${(totalMinutes / 60).toFixed(1)}h` },
        { label: "Pending Verification", value: String(pendingCount) },
      ],
    };
  }

  // LEAVE REPORTS
  if (reportId.startsWith("lv-")) {
    if (reportId === "lv-balance" || reportId === "lv-utilisation" || reportId === "lv-accrual") {
      const balances = datasets.leaveBalances.filter((b) => matchesCommon(b, filters));
      const rows = balances.map((b) => {
        const entitled = Number(b.entitled_days ?? 0);
        const used = Number(b.used_days ?? 0);
        const pending = Number(b.pending_days ?? 0);
        const rem = Number(b.remaining_days ?? 0);
        const pct = entitled > 0 ? `${Math.round((used / entitled) * 100)}%` : "0%";
        return [
          String(b.employee_code ?? "—"),
          String(b.employee_name ?? "Employee"),
          String(b.department_name ?? "Unassigned"),
          String(b.leave_type_name ?? "Leave"),
          Number(b.year ?? new Date().getFullYear()),
          entitled,
          used,
          pending,
          rem,
          pct,
        ];
      });
      return {
        columns: ["Code", "Employee", "Department", "Leave Type", "Year", "Entitled", "Used", "Pending", "Remaining", "Utilisation"],
        rows,
        totalsRow: [
          "Total",
          `${balances.length} balance(s)`,
          "",
          "",
          "",
          balances.reduce((s, b) => s + Number(b.entitled_days ?? 0), 0),
          balances.reduce((s, b) => s + Number(b.used_days ?? 0), 0),
          balances.reduce((s, b) => s + Number(b.pending_days ?? 0), 0),
          balances.reduce((s, b) => s + Number(b.remaining_days ?? 0), 0),
          "",
        ],
        warnings,
        summaryCards: [
          { label: "Balance Records", value: String(balances.length) },
          {
            label: "Total Remaining Days",
            value: String(balances.reduce((s, b) => s + Number(b.remaining_days ?? 0), 0)),
          },
        ],
      };
    }

    let reqs = datasets.leaveRequests.filter((l) => {
      if (filters.employeeId && String(l.employee_id) !== filters.employeeId) return false;
      if (filters.status && filters.status !== "all" && String(l.status) !== filters.status) return false;
      if ((filters.fromDate || filters.toDate) && !inDateRange(l.start_date, filters.fromDate, filters.toDate)) return false;
      return true;
    });

    if (reportId === "lv-pending") reqs = reqs.filter((l) => l.status === "pending");
    else if (reportId === "lv-approved") reqs = reqs.filter((l) => l.status === "approved");
    else if (reportId === "lv-rejected") reqs = reqs.filter((l) => l.status === "rejected");
    else if (reportId === "lv-unpaid") reqs = reqs.filter((l) => l.status === "approved" && l.is_paid === false);
    else if (reportId === "lv-calendar") {
      const today = new Date().toISOString().slice(0, 10);
      reqs = reqs.filter((l) => l.status === "approved" && String(l.end_date ?? "") >= today);
    }

    const pendingInList = reqs.filter((l) => l.status === "pending").length;
    if (pendingInList > 0) {
      warnings.push("Pending leave requests are shown separately from approved leave usage.");
    }

    const approvedDays = reqs
      .filter((l) => l.status === "approved")
      .reduce((s, l) => s + Number(l.total_days ?? 0), 0);

    const rows = reqs.map((l) => [
      String(l.employee_code ?? "—"),
      String(l.employee_name ?? "Employee"),
      String(l.department_name ?? "Unassigned"),
      String(l.leave_type_name ?? "Leave"),
      String(l.start_date ?? "—"),
      String(l.end_date ?? "—"),
      Number(l.total_days ?? 0),
      String(l.status ?? "pending"),
      String(l.reason ?? "—"),
    ]);

    return {
      columns: ["Code", "Employee", "Department", "Leave Type", "Start", "End", "Days", "Status", "Reason"],
      rows,
      totalsRow: ["Total", `${reqs.length} request(s)`, "", "", "", "", approvedDays, "Approved days", ""],
      warnings,
      summaryCards: [
        { label: "Requests", value: String(reqs.length) },
        { label: "Approved Days", value: String(approvedDays) },
        { label: "Pending", value: String(pendingInList) },
      ],
    };
  }

  // PAYROLL REPORTS
  if (reportId.startsWith("pay-")) {
    if (reportId === "pay-structure" || reportId === "pay-revision") {
      const structs = datasets.salaryStructures.filter((s) => matchesCommon(s, filters));
      const rows = structs.map((s) => [
        String(s.employee_code ?? "—"),
        String(s.employee_name ?? "Employee"),
        String(s.department_name ?? "Unassigned"),
        fmtMoney(s.basic_salary),
        String(s.currency ?? cfg.code),
        String(s.effective_from ?? "—"),
        s.is_active ? "Active" : "Historical",
      ]);
      return {
        columns: ["Code", "Employee", "Department", "Basic Salary", "Currency", "Effective From", "Status"],
        rows,
        warnings,
        summaryCards: [
          { label: "Salary Structures", value: String(structs.length) },
          { label: "Missing Structures", value: String(payload.overview.missingSalaryCount) },
        ],
      };
    }

    if (reportId === "pay-status" || reportId === "pay-outstanding") {
      let payments = datasets.payrollPayments;
      if (reportId === "pay-outstanding") {
        payments = payments.filter((p) => p.status !== "paid");
      }
      const rows = payments.map((p) => [
        String(p.employee_code ?? "—"),
        String(p.employee_name ?? "Employee"),
        fmtMoney(p.amount),
        String(p.payment_method ?? "bank_transfer"),
        String(p.status ?? "pending"),
        String(p.paid_at ?? "—"),
        String(p.reference ?? "—"),
      ]);
      return {
        columns: ["Code", "Employee", "Amount", "Method", "Status", "Paid At", "Reference"],
        rows,
        warnings,
        summaryCards: [{ label: "Payments", value: String(payments.length) }],
      };
    }

    if (reportId === "pay-adjustment" || reportId === "pay-overtime" || reportId === "pay-bonus") {
      let adjs = datasets.payrollAdjustments;
      if (reportId === "pay-overtime") {
        adjs = adjs.filter((a) => String(a.component_type ?? "").toLowerCase().includes("overtime"));
      } else if (reportId === "pay-bonus") {
        adjs = adjs.filter((a) => String(a.adjustment_type ?? "").toLowerCase() === "earning");
      }
      const rows = adjs.map((a) => [
        String(a.employee_code ?? "—"),
        String(a.employee_name ?? "Employee"),
        String(a.component_name ?? a.component_type ?? "Adjustment"),
        String(a.adjustment_type ?? "earning"),
        fmtMoney(a.amount),
        String(a.status ?? "approved"),
        String(a.description ?? "—"),
      ]);
      return {
        columns: ["Code", "Employee", "Component", "Type", "Amount", "Status", "Description"],
        rows,
        warnings,
        summaryCards: [{ label: "Adjustments", value: String(adjs.length) }],
      };
    }

    if (reportId === "pay-summary" || reportId === "pay-compare") {
      const periods = datasets.payrollPeriods;
      const rows = periods.map((p) => [
        String(p.period_code ?? "—"),
        `${p.period_start ?? ""} → ${p.period_end ?? ""}`,
        String(p.status ?? "draft"),
        String(p.currency ?? cfg.code),
        fmtMoney(p.total_gross),
        fmtMoney(p.total_deductions),
        fmtMoney(p.total_net),
      ]);
      return {
        columns: ["Period", "Date Range", "Status", "Currency", "Gross", "Deductions", "Net"],
        rows,
        warnings: [
          "Payroll reports use historical period snapshots and preserve original period currency.",
        ],
        summaryCards: [
          { label: "Periods", value: String(periods.length) },
          { label: "Latest Status", value: String(payload.overview.payrollStatus).toUpperCase() },
        ],
      };
    }

    const recs = datasets.payrollRecords.filter((r) => matchesCommon(r, filters));
    const totalGross = recs.reduce((s, r) => s + Number(r.gross_salary ?? 0), 0);
    const totalNet = recs.reduce((s, r) => s + Number(r.net_salary ?? 0), 0);
    const rows = recs.map((r) => [
      String(r.employee_code ?? "—"),
      String(r.employee_name ?? "Employee"),
      String(r.department_name ?? "Unassigned"),
      fmtMoney(r.basic_salary),
      fmtMoney(r.total_allowances),
      fmtMoney(r.gross_salary),
      fmtMoney(r.total_deductions),
      fmtMoney(r.net_salary),
      String(r.currency ?? cfg.code),
    ]);
    return {
      columns: ["Code", "Employee", "Department", "Basic", "Allowances", "Gross", "Deductions", "Net Salary", "Currency"],
      rows,
      totalsRow: ["Total", `${recs.length} record(s)`, "", "", "", fmtMoney(totalGross), "", fmtMoney(totalNet), cfg.code],
      warnings: ["Calculated from saved historical payroll snapshots."],
      summaryCards: [
        { label: "Payroll Records", value: String(recs.length) },
        { label: "Total Gross", value: fmtMoney(totalGross) },
        { label: "Total Net", value: fmtMoney(totalNet) },
      ],
    };
  }

  // DOCUMENTS REPORTS
  if (reportId.startsWith("doc-")) {
    let docs = datasets.documents.filter((d) => matchesCommon(d, filters));
    if (reportId === "doc-expired") {
      docs = docs.filter((d) => d.days_until_expiry !== null && Number(d.days_until_expiry) < 0);
    } else if (reportId === "doc-expiring") {
      docs = docs.filter(
        (d) =>
          d.days_until_expiry !== null &&
          Number(d.days_until_expiry) >= 0 &&
          Number(d.days_until_expiry) <= filters.expiryDays
      );
    } else if (reportId === "doc-passport") {
      docs = docs.filter((d) => String(d.category_name ?? "").toLowerCase().includes("passport"));
    } else if (reportId === "doc-resident") {
      docs = docs.filter((d) => String(d.category_name ?? "").toLowerCase().includes("resident"));
    } else if (reportId === "doc-visa") {
      docs = docs.filter((d) => String(d.category_name ?? "").toLowerCase().includes("visa"));
    } else if (reportId === "doc-contract") {
      docs = docs.filter((d) => String(d.category_name ?? "").toLowerCase().includes("contract"));
    } else if (reportId === "doc-missing") {
      const empWithDocs = new Set(datasets.documents.map((d) => String(d.employee_id ?? "")));
      const missing = datasets.employees.filter(
        (e) => e.employment_status === "active" && !empWithDocs.has(String(e.id ?? ""))
      );
      return {
        columns: ["Code", "Employee", "Department", "Status", "Missing Compliance"],
        rows: missing.map((e) => [
          String(e.employee_code ?? "—"),
          String(e.full_name ?? "—"),
          String(e.department_name ?? "Unassigned"),
          String(e.employment_status ?? "active"),
          "No documents uploaded",
        ]),
        warnings,
        summaryCards: [{ label: "Employees Missing Docs", value: String(missing.length) }],
      };
    }

    const rows = docs.map((d) => {
      const days = d.days_until_expiry as number | null;
      const status =
        days === null ? "No Expiry" : days < 0 ? "Expired" : days <= filters.expiryDays ? `Expiring (${days}d)` : "Valid";
      return [
        String(d.employee_code ?? "—"),
        String(d.employee_name ?? "Employee"),
        String(d.category_name ?? "Document"),
        String(d.title ?? "—"),
        String(d.document_number ?? "—"),
        String(d.expiry_date ?? "—"),
        status,
      ];
    });
    return {
      columns: ["Code", "Employee", "Category", "Title", "Doc Number", "Expiry Date", "Status"],
      rows,
      warnings,
      summaryCards: [
        { label: "Documents", value: String(docs.length) },
        { label: "Expiry Window", value: `${filters.expiryDays} days` },
      ],
    };
  }

  // WORKFORCE PLANNING REPORTS
  if (reportId.startsWith("wf-")) {
    const deptRows = payload.trends.departmentDistribution.map((d) => [d.name, d.count]);
    return {
      columns: ["Department", "Headcount"],
      rows: deptRows,
      totalsRow: ["Total", payload.headcount.total],
      warnings,
      summaryCards: [
        { label: "Departments", value: String(deptRows.length) },
        { label: "Total Workforce", value: String(payload.headcount.total) },
      ],
    };
  }

  // AUDIT LOGS REPORTS
  if (reportId.startsWith("aud-")) {
    let logs = datasets.auditLogs;
    if (reportId === "aud-attendance") {
      logs = logs.filter((l) => String(l.resource_type ?? "").includes("attendance"));
    } else if (reportId === "aud-leave") {
      logs = logs.filter((l) => String(l.resource_type ?? "").includes("leave"));
    } else if (reportId === "aud-payroll") {
      logs = logs.filter((l) => String(l.resource_type ?? "").includes("payroll") || String(l.resource_type ?? "").includes("salary"));
    } else if (reportId === "aud-docs") {
      logs = logs.filter((l) => String(l.resource_type ?? "").includes("document"));
    }
    const rows = logs.map((l) => [
      new Date(String(l.created_at ?? "")).toLocaleString(),
      String(l.action ?? "—"),
      String(l.resource_type ?? "—"),
      String(l.resource_id ?? "—"),
      String(l.actor_user_id ?? "—").slice(0, 8),
    ]);
    return {
      columns: ["Timestamp", "Action", "Resource", "Target ID", "Actor"],
      rows,
      warnings,
      summaryCards: [{ label: "Audit Events", value: String(logs.length) }],
    };
  }

  // NOTIFICATIONS REPORTS
  let notifs = datasets.notifications;
  if (reportId === "not-unread") {
    notifs = notifs.filter((n) => !n.is_read);
  }
  return {
    columns: ["Title", "Message", "Category", "Read", "Created At"],
    rows: notifs.map((n) => [
      String(n.title ?? "Notification"),
      String(n.message ?? "—"),
      String(n.category ?? "general"),
      n.is_read ? "Read" : "Unread",
      n.created_at ? new Date(String(n.created_at)).toLocaleString() : "—",
    ]),
    warnings,
    summaryCards: [{ label: "Notifications", value: String(notifs.length) }],
  };
}

export function exportReportCsv(
  title: string,
  columns: string[],
  rows: Array<Array<string | number>>,
  totalsRow?: Array<string | number>
) {
  const allRows = [columns, ...rows, ...(totalsRow ? [totalsRow] : [])];
  const csvBody = allRows
    .map((r) => r.map((c) => `"${String(c ?? "").replace(/"/g, '""')}"`).join(","))
    .join("\n");
  // UTF-8 BOM ensures Excel preserves Arabic and special characters cleanly
  const blob = new Blob([`\uFEFF${csvBody}`], { type: "text/csv;charset=utf-8;" });
  const url = URL.createObjectURL(blob);
  const a = document.createElement("a");
  a.href = url;
  a.download = `${title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${new Date().toISOString().slice(0, 10)}.csv`;
  a.click();
  URL.revokeObjectURL(url);
}

export function printReportPdf(
  companyName: string,
  title: string,
  filtersSummary: string,
  columns: string[],
  rows: Array<Array<string | number>>,
  totalsRow?: Array<string | number>,
  summaryCards: Array<{ label: string; value: string }> = []
) {
  const win = window.open("", "_blank", "width=1024,height=768");
  if (!win) return;
  const escapeHtml = (v: string | number) =>
    String(v ?? "")
      .replace(/&/g, "&amp;")
      .replace(/</g, "&lt;")
      .replace(/>/g, "&gt;");

  const summaryHtml = summaryCards
    .map(
      (c) =>
        `<div style="padding:10px 14px;border:1px solid #e2e8f0;border-radius:10px;background:#f8fafc;"><div style="font-size:11px;color:#64748b;">${escapeHtml(c.label)}</div><div style="font-size:18px;font-weight:700;color:#0f172a;margin-top:2px;">${escapeHtml(c.value)}</div></div>`
    )
    .join("");

  const thead = `<tr>${columns.map((c) => `<th>${escapeHtml(c)}</th>`).join("")}</tr>`;
  const tbody = rows
    .map((r) => `<tr>${r.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr>`)
    .join("");
  const tfoot = totalsRow
    ? `<tfoot><tr style="font-weight:700;background:#fff7ed;">${totalsRow.map((c) => `<td>${escapeHtml(c)}</td>`).join("")}</tr></tfoot>`
    : "";

  win.document.write(`<!doctype html>
<html>
<head>
  <meta charset="utf-8" />
  <title>${escapeHtml(companyName)} — ${escapeHtml(title)}</title>
  <style>
    body { font-family: system-ui, -apple-system, sans-serif; color: #0f172a; padding: 28px; }
    h1 { margin: 0; font-size: 22px; }
    .meta { color: #64748b; font-size: 12px; margin-top: 4px; }
    .summary { display: grid; grid-template-columns: repeat(auto-fit, minmax(140px, 1fr)); gap: 10px; margin: 18px 0; }
    table { width: 100%; border-collapse: collapse; font-size: 12px; margin-top: 12px; }
    th, td { border-bottom: 1px solid #e2e8f0; padding: 8px 10px; text-align: left; }
    th { background: #f8fafc; font-size: 11px; text-transform: uppercase; color: #475569; }
    @media print { body { padding: 12px; } }
  </style>
</head>
<body>
  <div style="display:flex;justify-content:space-between;align-items:flex-start;border-bottom:2px solid #f97316;padding-bottom:12px;">
    <div>
      <div style="font-size:12px;font-weight:700;color:#ea580c;text-transform:uppercase;">${escapeHtml(companyName)} · HR360 Reports</div>
      <h1>${escapeHtml(title)}</h1>
      <div class="meta">${escapeHtml(filtersSummary)}</div>
    </div>
    <div class="meta">Generated: ${escapeHtml(new Date().toLocaleString())}</div>
  </div>
  ${summaryCards.length ? `<div class="summary">${summaryHtml}</div>` : ""}
  <table><thead>${thead}</thead><tbody>${tbody}</tbody>${tfoot}</table>
</body>
</html>`);
  win.document.close();
  win.focus();
  setTimeout(() => win.print(), 250);
}
