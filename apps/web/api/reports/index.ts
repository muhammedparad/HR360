import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  assertHasAnyRole,
  authenticateRequest,
  getServiceSupabase,
  handleApiError,
} from "../_lib/auth";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const supabase = getServiceSupabase();
    const auth = await authenticateRequest(req, supabase);
    assertHasAnyRole(auth, ["hr_manager", "line_manager"]);

    const isHrManager = auth.roles.includes("hr_manager");
    const todayIso = new Date().toISOString().slice(0, 10);
    const scopeTenant = <T,>(q: T): T =>
      auth.tenantId
        ? (q as unknown as { eq: (col: string, val: string) => T }).eq(
            "tenant_id",
            auth.tenantId
          )
        : q;

    const [
      settingsRes,
      empRes,
      deptRes,
      desigRes,
      attRes,
      leaveRes,
      balanceRes,
      docRes,
      auditRes,
      notifRes,
      salaryRes,
      periodRes,
      payrollRecRes,
      paymentRes,
      adjRes,
    ] = await Promise.all([
      scopeTenant(
        supabase
          .from("company_settings")
          .select("company_name, company_name_ar, default_currency, currency_decimal_places")
      )
        .limit(1)
        .maybeSingle(),
      scopeTenant(
        supabase
          .from("employees")
          .select(
            "id, employee_code, full_name, full_name_ar, work_email, phone, employment_status, employment_type, hire_date, termination_date, department_id, designation_id, branch_id, manager_id, account_status, created_at"
          )
      ).order("full_name"),
      scopeTenant(supabase.from("departments").select("id, name, name_ar")).order("name"),
      scopeTenant(supabase.from("designations").select("id, title, title_ar")).order("title"),
      scopeTenant(
        supabase
          .from("attendance_records")
          .select(
            "id, employee_id, attendance_date, check_in_at, check_out_at, status, verification_status, worked_minutes, overtime_minutes, correction_reason, verification_notes"
          )
      )
        .order("attendance_date", { ascending: false })
        .limit(500),
      scopeTenant(
        supabase
          .from("leave_requests")
          .select(
            "id, employee_id, leave_type_id, start_date, end_date, total_days, status, reason, review_notes, reviewed_at, created_at, leave_types(name, name_ar, is_paid)"
          )
      )
        .order("created_at", { ascending: false })
        .limit(500),
      scopeTenant(
        supabase
          .from("leave_balances")
          .select(
            "id, employee_id, leave_type_id, year, entitled_days, used_days, pending_days, leave_types(name, name_ar)"
          )
      ),
      scopeTenant(
        supabase
          .from("employee_documents")
          .select("*, document_categories(name)")
      )
        .order("created_at", { ascending: false })
        .limit(500),
      scopeTenant(
        supabase
          .from("audit_logs")
          .select("id, actor_user_id, action, resource_type, resource_id, metadata, created_at")
      )
        .order("created_at", { ascending: false })
        .limit(200),
      scopeTenant(supabase.from("notifications").select("*"))
        .order("created_at", { ascending: false })
        .limit(100),
      isHrManager
        ? scopeTenant(supabase.from("salary_structures").select("*")).order("effective_from", {
            ascending: false,
          })
        : Promise.resolve({ data: [] }),
      isHrManager
        ? scopeTenant(supabase.from("payroll_periods").select("*")).order("period_start", {
            ascending: false,
          })
        : Promise.resolve({ data: [] }),
      isHrManager
        ? scopeTenant(supabase.from("payroll_records").select("*"))
            .order("created_at", { ascending: false })
            .limit(500)
        : Promise.resolve({ data: [] }),
      isHrManager
        ? scopeTenant(supabase.from("payroll_payments").select("*"))
            .order("created_at", { ascending: false })
            .limit(300)
        : Promise.resolve({ data: [] }),
      isHrManager
        ? scopeTenant(supabase.from("payroll_adjustments").select("*"))
            .order("created_at", { ascending: false })
            .limit(300)
        : Promise.resolve({ data: [] }),
    ]);

    const settings = (settingsRes.data ?? {}) as {
      company_name?: string;
      company_name_ar?: string | null;
      default_currency?: string;
      currency_decimal_places?: number;
    };
    const currency = settings.default_currency?.trim() || "OMR";
    const currencyDecimalPlaces = settings.currency_decimal_places ?? 3;

    const employees = (empRes.data ?? []) as Array<{
      id: string;
      employee_code: string;
      full_name: string;
      full_name_ar?: string | null;
      work_email?: string | null;
      phone?: string | null;
      employment_status: string;
      employment_type?: string | null;
      hire_date?: string | null;
      termination_date?: string | null;
      department_id: string | null;
      designation_id?: string | null;
      branch_id?: string | null;
      reporting_manager_id?: string | null;
      account_status?: string | null;
      created_at?: string;
    }>;

    const departments = (deptRes.data ?? []) as Array<{
      id: string;
      name: string;
      name_ar?: string | null;
    }>;
    const designations = (desigRes.data ?? []) as Array<{
      id: string;
      title: string;
      title_ar?: string | null;
    }>;
    const deptMap = new Map(departments.map((d) => [d.id, d.name]));
    const desigMap = new Map(designations.map((d) => [d.id, d.title]));
    const empMap = new Map(employees.map((e) => [e.id, e]));

    const byStatus: Record<string, number> = {};
    const byDepartment: Record<string, number> = {};
    let activeEmployees = 0;
    let incompleteProfiles = 0;

    const enrichedEmployees = employees.map((e) => {
      byStatus[e.employment_status] = (byStatus[e.employment_status] ?? 0) + 1;
      if (e.employment_status === "active" || e.employment_status === "probation") {
        activeEmployees += 1;
      }
      if (!e.work_email || !e.phone || !e.department_id) {
        incompleteProfiles += 1;
      }
      const departmentName = e.department_id
        ? (deptMap.get(e.department_id) ?? "Unassigned")
        : "Unassigned";
      const designationTitle = e.designation_id
        ? (desigMap.get(e.designation_id) ?? "Unassigned")
        : "Unassigned";
      byDepartment[departmentName] = (byDepartment[departmentName] ?? 0) + 1;
      return {
        ...e,
        department_name: departmentName,
        designation_title: designationTitle,
      };
    });

    const attendance = (attRes.data ?? []) as Array<{
      id: string;
      employee_id: string;
      attendance_date: string;
      check_in_at: string | null;
      check_out_at: string | null;
      status: string;
      verification_status?: string | null;
      worked_minutes: number;
      overtime_minutes: number;
      correction_reason?: string | null;
      verification_notes?: string | null;
    }>;

    let totalWorkedMinutes = 0;
    let totalOvertimeMinutes = 0;
    let verifiedRecords = 0;
    let pendingVerifications = 0;
    let anomalousAttendance = 0;
    let presentTodayVerified = 0;
    const attendanceByStatus: Record<string, number> = {};
    const dailyMap = new Map<
      string,
      { date: string; verified: number; pending: number; anomaly: number }
    >();

    const enrichedAttendance = attendance.map((a) => {
      const emp = empMap.get(a.employee_id);
      const vStatus = a.verification_status ?? "pending_verification";
      attendanceByStatus[a.status] = (attendanceByStatus[a.status] ?? 0) + 1;
      if (vStatus === "verified") {
        verifiedRecords += 1;
        totalWorkedMinutes += a.worked_minutes ?? 0;
        totalOvertimeMinutes += a.overtime_minutes ?? 0;
        if (a.attendance_date === todayIso) {
          presentTodayVerified += 1;
        }
      } else if (vStatus === "pending_verification") {
        pendingVerifications += 1;
      } else {
        anomalousAttendance += 1;
      }

      const dayBucket = dailyMap.get(a.attendance_date) ?? {
        date: a.attendance_date,
        verified: 0,
        pending: 0,
        anomaly: 0,
      };
      if (vStatus === "verified") dayBucket.verified += 1;
      else if (vStatus === "pending_verification") dayBucket.pending += 1;
      else dayBucket.anomaly += 1;
      dailyMap.set(a.attendance_date, dayBucket);

      return {
        ...a,
        verification_status: vStatus,
        employee_name: emp?.full_name ?? "Employee",
        employee_code: emp?.employee_code ?? "",
        department_name: emp?.department_id
          ? (deptMap.get(emp.department_id) ?? "Unassigned")
          : "Unassigned",
      };
    });

    const leaves = (leaveRes.data ?? []) as Array<{
      id: string;
      employee_id: string;
      leave_type_id: string;
      start_date: string;
      end_date: string;
      total_days: number;
      status: string;
      reason?: string | null;
      review_notes?: string | null;
      reviewed_at?: string | null;
      created_at?: string;
      leave_types?: { name?: string; name_ar?: string | null; is_paid?: boolean } | null;
    }>;

    const leaveByStatus: Record<string, number> = {};
    const leaveByTypeMap = new Map<
      string,
      { type: string; approvedDays: number; pendingDays: number; count: number }
    >();
    let approvedLeaveDays = 0;

    const enrichedLeaves = leaves.map((l) => {
      const emp = empMap.get(l.employee_id);
      const typeName = l.leave_types?.name ?? "Leave";
      leaveByStatus[l.status] = (leaveByStatus[l.status] ?? 0) + 1;
      const days = Number(l.total_days ?? 0);
      if (l.status === "approved") {
        approvedLeaveDays += days;
      }
      const typeBucket = leaveByTypeMap.get(typeName) ?? {
        type: typeName,
        approvedDays: 0,
        pendingDays: 0,
        count: 0,
      };
      typeBucket.count += 1;
      if (l.status === "approved") typeBucket.approvedDays += days;
      if (l.status === "pending") typeBucket.pendingDays += days;
      leaveByTypeMap.set(typeName, typeBucket);

      return {
        ...l,
        leave_type_name: typeName,
        is_paid: l.leave_types?.is_paid ?? true,
        employee_name: emp?.full_name ?? "Employee",
        employee_code: emp?.employee_code ?? "",
        department_name: emp?.department_id
          ? (deptMap.get(emp.department_id) ?? "Unassigned")
          : "Unassigned",
      };
    });

    const leaveBalances = ((balanceRes.data ?? []) as Array<{
      id: string;
      employee_id: string;
      leave_type_id: string;
      year: number;
      entitled_days: number;
      used_days: number;
      pending_days: number;
      leave_types?: { name?: string; name_ar?: string | null } | null;
    }>).map((b) => {
      const emp = empMap.get(b.employee_id);
      const entitled = Number(b.entitled_days ?? 0);
      const used = Number(b.used_days ?? 0);
      const pending = Number(b.pending_days ?? 0);
      return {
        ...b,
        leave_type_name: b.leave_types?.name ?? "Leave",
        remaining_days: Math.max(0, entitled - used - pending),
        employee_name: emp?.full_name ?? "Employee",
        employee_code: emp?.employee_code ?? "",
        department_name: emp?.department_id
          ? (deptMap.get(emp.department_id) ?? "Unassigned")
          : "Unassigned",
      };
    });

    const documents = ((docRes.data ?? []) as Array<Record<string, unknown>>).map((d) => {
      const emp = empMap.get(String(d.employee_id ?? ""));
      const cat = d.document_categories as { name?: string } | null;
      const expiryDate = typeof d.expiry_date === "string" ? d.expiry_date : null;
      let daysUntilExpiry: number | null = null;
      if (expiryDate) {
        const diffMs = new Date(`${expiryDate}T00:00:00`).getTime() - new Date(`${todayIso}T00:00:00`).getTime();
        daysUntilExpiry = Math.ceil(diffMs / 86_400_000);
      }
      return {
        ...d,
        category_name: cat?.name ?? String(d.category ?? "Document"),
        employee_name: emp?.full_name ?? "Employee",
        employee_code: emp?.employee_code ?? "",
        department_name: emp?.department_id
          ? (deptMap.get(emp.department_id) ?? "Unassigned")
          : "Unassigned",
        days_until_expiry: daysUntilExpiry,
      };
    });

    const expiring30Count = documents.filter(
      (d) => d.days_until_expiry !== null && d.days_until_expiry >= 0 && d.days_until_expiry <= 30
    ).length;
    const expiredDocsCount = documents.filter(
      (d) => d.days_until_expiry !== null && d.days_until_expiry < 0
    ).length;

    const salaryStructures = isHrManager
      ? ((salaryRes.data ?? []) as Array<Record<string, unknown>>).map((s) => {
          const emp = empMap.get(String(s.employee_id ?? ""));
          return {
            ...s,
            employee_name: emp?.full_name ?? "Employee",
            employee_code: emp?.employee_code ?? "",
            department_name: emp?.department_id
              ? (deptMap.get(emp.department_id) ?? "Unassigned")
              : "Unassigned",
          };
        })
      : [];

    const activeSalaryEmpIds = new Set(
      salaryStructures
        .filter((s) => Boolean((s as { is_active?: boolean }).is_active))
        .map((s) => String((s as { employee_id?: string }).employee_id ?? ""))
    );
    const missingSalaryCount = isHrManager
      ? employees.filter(
          (e) =>
            (e.employment_status === "active" || e.employment_status === "probation") &&
            !activeSalaryEmpIds.has(e.id)
        ).length
      : 0;

    const payrollPeriods = isHrManager
      ? ((periodRes.data ?? []) as Array<Record<string, unknown>>)
      : [];
    const latestPeriod = payrollPeriods[0] as
      | { period_code?: string; status?: string }
      | undefined;

    const payrollRecords = isHrManager
      ? ((payrollRecRes.data ?? []) as Array<Record<string, unknown>>).map((r) => {
          const emp = empMap.get(String(r.employee_id ?? ""));
          return {
            ...r,
            employee_name: emp?.full_name ?? "Employee",
            employee_code: emp?.employee_code ?? "",
            department_name: emp?.department_id
              ? (deptMap.get(emp.department_id) ?? "Unassigned")
              : "Unassigned",
          };
        })
      : [];

    const payrollPayments = isHrManager
      ? ((paymentRes.data ?? []) as Array<Record<string, unknown>>).map((p) => {
          const emp = empMap.get(String(p.employee_id ?? ""));
          return {
            ...p,
            employee_name: emp?.full_name ?? "Employee",
            employee_code: emp?.employee_code ?? "",
          };
        })
      : [];

    const payrollAdjustments = isHrManager
      ? ((adjRes.data ?? []) as Array<Record<string, unknown>>).map((a) => {
          const emp = empMap.get(String(a.employee_id ?? ""));
          return {
            ...a,
            employee_name: emp?.full_name ?? "Employee",
            employee_code: emp?.employee_code ?? "",
          };
        })
      : [];

    const pendingLeaveCount = leaveByStatus.pending ?? 0;

    const insights: Array<{
      id: string;
      severity: "warning" | "error" | "info";
      title: string;
      description: string;
      count: number;
      targetPage: "leave" | "attendance" | "documents" | "payroll" | "employees";
    }> = [];

    if (pendingLeaveCount > 0) {
      insights.push({
        id: "pending-leave",
        severity: "warning",
        title: `${pendingLeaveCount} leave request(s) awaiting approval`,
        description: "Review pending requests so employees and managers have clear schedules.",
        count: pendingLeaveCount,
        targetPage: "leave",
      });
    }
    if (pendingVerifications > 0) {
      insights.push({
        id: "pending-attendance",
        severity: "warning",
        title: `${pendingVerifications} attendance record(s) awaiting verification`,
        description: "Unverified check-ins are excluded from final attendance and payroll totals.",
        count: pendingVerifications,
        targetPage: "attendance",
      });
    }
    if (expiring30Count > 0 || expiredDocsCount > 0) {
      insights.push({
        id: "expiring-docs",
        severity: expiredDocsCount > 0 ? "error" : "warning",
        title: `${expiring30Count + expiredDocsCount} document(s) expired or expiring within 30 days`,
        description: `${expiredDocsCount} already expired and ${expiring30Count} expiring soon.`,
        count: expiring30Count + expiredDocsCount,
        targetPage: "documents",
      });
    }
    if (isHrManager && missingSalaryCount > 0) {
      insights.push({
        id: "missing-salary",
        severity: "warning",
        title: `${missingSalaryCount} active employee(s) missing salary structures`,
        description: "Assign active salary structures before running monthly payroll.",
        count: missingSalaryCount,
        targetPage: "payroll",
      });
    }
    if (incompleteProfiles > 0) {
      insights.push({
        id: "incomplete-profiles",
        severity: "info",
        title: `${incompleteProfiles} employee profile(s) missing email, phone, or department`,
        description: "Complete employee directory details for accurate departmental reporting.",
        count: incompleteProfiles,
        targetPage: "employees",
      });
    }

    return res.status(200).json({
      currency,
      currencyDecimalPlaces,
      company: {
        name: settings.company_name ?? "HR360",
        nameAr: settings.company_name_ar ?? null,
        currency,
        currencyDecimalPlaces,
      },
      overview: {
        totalEmployees: employees.length,
        activeEmployees,
        presentToday: presentTodayVerified,
        pendingLeave: pendingLeaveCount,
        payrollStatus: latestPeriod?.status ?? "none",
        payrollPeriodCode: latestPeriod?.period_code ?? null,
        pendingVerifications,
        anomalousAttendance,
        expiringDocumentsCount: expiring30Count,
        expiredDocumentsCount: expiredDocsCount,
        missingSalaryCount,
      },
      insights,
      trends: {
        attendanceDaily: Array.from(dailyMap.values())
          .sort((a, b) => a.date.localeCompare(b.date))
          .slice(-14),
        leaveByType: Array.from(leaveByTypeMap.values()),
        departmentDistribution: Object.entries(byDepartment).map(([name, count]) => ({
          name,
          count,
        })),
        payrollByPeriod: payrollPeriods.slice(0, 6).map((p) => ({
          periodCode: String((p as { period_code?: string }).period_code ?? ""),
          status: String((p as { status?: string }).status ?? "draft"),
          currency: String((p as { currency?: string }).currency ?? currency),
          gross: Number((p as { total_gross?: number }).total_gross ?? 0),
          deductions: Number((p as { total_deductions?: number }).total_deductions ?? 0),
          net: Number((p as { total_net?: number }).total_net ?? 0),
        })),
      },
      headcount: {
        total: employees.length,
        byStatus,
        byDepartment,
      },
      attendance: {
        totalRecords: attendance.length,
        verifiedRecords,
        byStatus: attendanceByStatus,
        totalWorkedMinutes,
        totalOvertimeMinutes,
      },
      leave: {
        totalRequests: leaves.length,
        byStatus: leaveByStatus,
        approvedLeaveDays,
      },
      datasets: {
        departments,
        designations,
        employees: enrichedEmployees,
        attendance: enrichedAttendance,
        leaveRequests: enrichedLeaves,
        leaveBalances,
        documents,
        salaryStructures,
        payrollPeriods,
        payrollRecords,
        payrollPayments,
        payrollAdjustments,
        auditLogs: auditRes.data ?? [],
        notifications: notifRes.data ?? [],
      },
    });
  } catch (err) {
    return handleApiError(res, err);
  }
}
