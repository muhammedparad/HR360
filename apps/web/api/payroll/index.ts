import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  canTransitionPayrollPeriod,
  computePayrollTotals,
  computeProratedMinorUnits,
  CreatePayrollAdjustmentSchema,
  CreatePayrollPeriodSchema,
  CreateSalaryStructureSchema,
  minorUnitsToDecimalString,
  PayrollDecisionSchema,
  RecordPayrollPaymentSchema,
  ReviewPayrollAdjustmentSchema,
  toMinorUnits,
  UpdatePayrollSettingsSchema,
  UpsertCatalogComponentSchema,
  type PayrollStatus,
} from "@hr360/hr-core";
import {
  assertHasAnyRole,
  authenticateRequest,
  getServiceSupabase,
  handleApiError,
} from "../_lib/auth";

function inclusiveDays(startIso: string, endIso: string): number {
  const s = new Date(`${startIso}T00:00:00Z`);
  const e = new Date(`${endIso}T00:00:00Z`);
  if (Number.isNaN(s.getTime()) || Number.isNaN(e.getTime()) || e < s) return 0;
  return Math.floor((e.getTime() - s.getTime()) / 86400000) + 1;
}

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const supabase = getServiceSupabase();
    const auth = await authenticateRequest(req, supabase);
    assertHasAnyRole(auth, ["hr_manager", "line_manager", "employee"]);

    const isHr = auth.roles.includes("hr_manager");
    const scopeTenant = <T,>(q: T): T =>
      auth.tenantId
        ? (q as unknown as { eq: (col: string, val: string) => T }).eq(
            "tenant_id",
            auth.tenantId
          )
        : q;
    const tenantPatch: { tenant_id?: string } = auth.tenantId
      ? { tenant_id: auth.tenantId }
      : {};

    if (req.method === "GET") {
      let recQuery = scopeTenant(
        supabase
          .from("payroll_records")
          .select(
            "id, payroll_period_id, employee_id, currency, basic_salary, total_earnings, total_deductions, net_salary, breakdown, created_at, employees(full_name, full_name_ar, employee_code, departments(name)), payroll_periods(period_code, start_date, end_date, payment_date, status, approved_at, version)"
          )
      ).order("created_at", { ascending: false });

      let payQuery = scopeTenant(
        supabase
          .from("payroll_payments")
          .select(
            "*, employees(full_name, employee_code), payroll_periods(period_code)"
          )
      ).order("created_at", { ascending: false });

      if (!isHr) {
        if (!auth.employeeId) {
          return res.status(200).json({
            periods: [],
            records: [],
            structures: [],
            catalog: [],
            adjustments: [],
            payments: [],
            payrollSettings: null,
          });
        }
        recQuery = recQuery.eq("employee_id", auth.employeeId);
        payQuery = payQuery.eq("employee_id", auth.employeeId);
      }

      const [
        periodsRes,
        recordsRes,
        structuresRes,
        catalogRes,
        adjustmentsRes,
        paymentsRes,
        settingsRes,
      ] = await Promise.all([
        scopeTenant(supabase.from("payroll_periods").select("*")).order(
          "start_date",
          { ascending: false }
        ),
        recQuery,
        isHr
          ? scopeTenant(
              supabase
                .from("salary_structures")
                .select(
                  "*, salary_components(*), employees(id, full_name, employee_code, department_id)"
                )
            )
              .order("effective_from", { ascending: false })
              .order("created_at", { ascending: false })
          : Promise.resolve({ data: [] }),
        isHr
          ? scopeTenant(supabase.from("payroll_component_catalog").select("*"))
              .order("component_type")
              .order("name")
          : Promise.resolve({ data: [] }),
        isHr
          ? scopeTenant(
              supabase
                .from("payroll_adjustments")
                .select(
                  "*, employees(full_name, employee_code), payroll_periods(period_code)"
                )
            ).order("created_at", { ascending: false })
          : Promise.resolve({ data: [] }),
        payQuery,
        isHr
          ? scopeTenant(
              supabase
                .from("company_settings")
                .select("default_currency, payroll_settings")
            )
              .limit(1)
              .maybeSingle()
          : Promise.resolve({ data: null }),
      ]);

      const records = isHr
        ? recordsRes.data ?? []
        : (recordsRes.data ?? []).filter((r) => {
            const period = (
              r as unknown as {
                payroll_periods: { status: string } | null;
              }
            ).payroll_periods;
            return period?.status === "approved" || period?.status === "paid";
          });

      const visiblePeriods = isHr
        ? periodsRes.data ?? []
        : (periodsRes.data ?? []).filter(
            (p: { status?: string }) =>
              p.status === "approved" || p.status === "paid"
          );

      return res.status(200).json({
        periods: visiblePeriods,
        records,
        structures: structuresRes.data ?? [],
        catalog: catalogRes.data ?? [],
        adjustments: adjustmentsRes.data ?? [],
        payments: paymentsRes.data ?? [],
        payrollSettings: isHr
          ? (() => {
              const sData = settingsRes.data as {
                default_currency?: string;
                payroll_settings?: Record<string, unknown>;
              } | null;
              const companyCur = sData?.default_currency?.trim() || "OMR";
              return {
                frequency: "monthly",
                paymentDay: 28,
                workingDaysPerMonth: 22,
                workingHoursPerDay: 8,
                cutoffDay: 25,
                overtimeMultiplier: 1.25,
                unpaidLeaveDeductionPolicy: "prorated_daily",
                requireApprovalBeforeLock: true,
                requireSecondReviewer: false,
                autoPublishPayslips: false,
                ...(sData?.payroll_settings ?? {}),
                currency:
                  (sData?.payroll_settings?.currency as string | undefined) ||
                  companyCur,
              };
            })()
          : null,
      });
    }

    if (req.method === "POST") {
      assertHasAnyRole(auth, ["hr_manager"]);
      const action = (req.body as { action?: string })?.action;

      if (action === "set_structure") {
        const parsedStruct = CreateSalaryStructureSchema.safeParse(req.body);
        if (!parsedStruct.success) {
          return res.status(400).json({
            error:
              "Please select an employee, enter a valid basic salary, and choose an effective date.",
          });
        }
        const s = parsedStruct.data;
        if (auth.tenantId) {
          const { data: empCheck } = await supabase
            .from("employees")
            .select("id")
            .eq("id", s.employeeId)
            .eq("tenant_id", auth.tenantId)
            .maybeSingle();
          if (!empCheck) {
            return res.status(403).json({ error: "Selected employee is outside this workspace." });
          }
        }
        await scopeTenant(
          supabase
            .from("salary_structures")
            .update({
              is_active: false,
              status: "historical",
              effective_to: s.effectiveFrom,
            })
            .eq("employee_id", s.employeeId)
            .eq("is_active", true)
        );

        const { data: struct, error } = await supabase
          .from("salary_structures")
          .insert({
            ...tenantPatch,
            employee_id: s.employeeId,
            currency: s.currency,
            basic_salary: s.basicSalary,
            effective_from: s.effectiveFrom,
            status: "active",
            is_active: true,
          })
          .select("*")
          .single();

        if (error || !struct) {
          return res
            .status(400)
            .json({ error: error?.message ?? "Failed to save salary structure." });
        }

        if (s.components.length > 0) {
          await supabase.from("salary_components").insert(
            s.components.map((c) => ({
              ...tenantPatch,
              salary_structure_id: struct.id,
              name: c.name,
              name_ar: c.nameAr ?? null,
              component_type: c.componentType,
              amount: c.amount,
            }))
          );
        }

        await supabase.from("audit_logs").insert({
          ...tenantPatch,
          actor_user_id: auth.userId,
          action: "salary_structure.created",
          resource_type: "salary_structures",
          resource_id: struct.id,
        });

        return res.status(201).json({ structure: struct });
      }

      if (action === "upsert_catalog") {
        const parsedCat = UpsertCatalogComponentSchema.safeParse(req.body);
        if (!parsedCat.success) {
          return res.status(400).json({
            error: "Please enter a valid component name (at least 2 characters).",
          });
        }
        const c = parsedCat.data;
        const payload = {
          ...tenantPatch,
          name: c.name,
          name_ar: c.nameAr ?? null,
          component_type: c.componentType,
          calculation_method: c.calculationMethod,
          default_amount: String(c.defaultAmount),
          is_active: c.isActive,
        };
        const { data, error } = c.id
          ? await scopeTenant(
              supabase.from("payroll_component_catalog").update(payload).eq("id", c.id)
            )
              .select("*")
              .single()
          : await supabase
              .from("payroll_component_catalog")
              .insert(payload)
              .select("*")
              .single();

        if (error) return res.status(400).json({ error: error.message });
        return res.status(200).json({ component: data });
      }

      if (action === "update_settings") {
        const parsedSet = UpdatePayrollSettingsSchema.safeParse(req.body);
        if (!parsedSet.success) {
          return res
            .status(400)
            .json({ error: "Please verify your payroll settings values." });
        }
        const { data: existing, error: fetchErr } = await scopeTenant(
          supabase.from("company_settings").select("id")
        )
          .limit(1)
          .single();

        if (fetchErr || !existing) {
          return res.status(404).json({
            error: "Company settings record could not be found.",
          });
        }

        const { error } = await supabase
          .from("company_settings")
          .update({
            payroll_settings: parsedSet.data,
            updated_by: auth.userId,
            updated_at: new Date().toISOString(),
          })
          .eq("id", existing.id);

        if (error) return res.status(400).json({ error: error.message });

        await supabase.from("audit_logs").insert({
          ...tenantPatch,
          actor_user_id: auth.userId,
          action: "payroll_settings.updated",
          resource_type: "company_settings",
          resource_id: existing.id,
        });
        return res.status(200).json({ payrollSettings: parsedSet.data });
      }

      if (action === "create_adjustment") {
        const parsedAdj = CreatePayrollAdjustmentSchema.safeParse(req.body);
        if (!parsedAdj.success) {
          return res.status(400).json({
            error: "Please select an employee, period, component, valid amount, and description.",
          });
        }
        const a = parsedAdj.data;
        if (auth.tenantId) {
          const { data: empCheck } = await supabase
            .from("employees")
            .select("id")
            .eq("id", a.employeeId)
            .eq("tenant_id", auth.tenantId)
            .maybeSingle();
          if (!empCheck) {
            return res.status(403).json({ error: "Selected employee is outside this workspace." });
          }
        }
        const { data: periodRow } = await scopeTenant(
          supabase
            .from("payroll_periods")
            .select("id, status, currency")
            .eq("id", a.payrollPeriodId)
        ).single();
        if (!periodRow) {
          return res.status(404).json({ error: "Selected payroll period not found." });
        }
        if (periodRow.status === "approved" || periodRow.status === "paid") {
          return res.status(400).json({
            error: "Approved or paid payroll periods are locked against new draft adjustments.",
          });
        }

        const isSelfAdjustment =
          Boolean(auth.employeeId) && a.employeeId === auth.employeeId;
        const initialStatus = isSelfAdjustment ? "pending" : "approved";

        const { data: adj, error } = await supabase
          .from("payroll_adjustments")
          .insert({
            ...tenantPatch,
            payroll_period_id: a.payrollPeriodId,
            employee_id: a.employeeId,
            component_name: a.componentName.trim(),
            adjustment_type: a.adjustmentType,
            category: a.category,
            amount: String(a.amount),
            description: a.description.trim(),
            status: initialStatus,
            created_by: auth.userId,
            approved_by: initialStatus === "approved" ? auth.userId : null,
            approved_at:
              initialStatus === "approved" ? new Date().toISOString() : null,
          })
          .select("*")
          .single();

        if (error) {
          if (error.code === "23505") {
            return res.status(409).json({
              error: "A duplicate adjustment for this employee, component, and period already exists.",
            });
          }
          return res.status(400).json({ error: error.message });
        }

        await supabase.from("audit_logs").insert({
          ...tenantPatch,
          actor_user_id: auth.userId,
          action: "payroll_adjustment.created",
          resource_type: "payroll_adjustments",
          resource_id: adj.id,
        });

        return res.status(201).json({
          adjustment: adj,
          requiresIndependentReview: isSelfAdjustment,
        });
      }

      if (action === "review_adjustment") {
        const parsedRev = ReviewPayrollAdjustmentSchema.safeParse(req.body);
        if (!parsedRev.success) {
          return res.status(400).json({ error: "Invalid adjustment review request." });
        }
        const { data: current } = await scopeTenant(
          supabase
            .from("payroll_adjustments")
            .select("*")
            .eq("id", parsedRev.data.adjustmentId)
        ).single();
        if (!current) {
          return res.status(404).json({ error: "Adjustment not found." });
        }
        if (auth.employeeId && current.employee_id === auth.employeeId) {
          return res.status(403).json({
            error: "You cannot approve or reject your own salary adjustment.",
          });
        }

        const { data: updated, error } = await supabase
          .from("payroll_adjustments")
          .update({
            status: parsedRev.data.decision,
            approved_by: auth.userId,
            approved_at: new Date().toISOString(),
          })
          .eq("id", current.id)
          .select("*")
          .single();

        if (error) return res.status(400).json({ error: error.message });
        await supabase.from("audit_logs").insert({
          ...tenantPatch,
          actor_user_id: auth.userId,
          action: `payroll_adjustment.${parsedRev.data.decision}`,
          resource_type: "payroll_adjustments",
          resource_id: current.id,
        });
        return res.status(200).json({ adjustment: updated });
      }

      if (action === "check_readiness") {
        const { startDate, endDate, employeeIds } = req.body as {
          startDate?: string;
          endDate?: string;
          employeeIds?: string[];
        };
        if (!startDate || !endDate) {
          return res.status(400).json({ error: "Start and end dates are required." });
        }

        let empQuery = scopeTenant(
          supabase
            .from("employees")
            .select("id, full_name, employee_code, employment_status, hire_date, termination_date")
            .in("employment_status", ["active", "probation", "on_leave"])
        );
        if (Array.isArray(employeeIds) && employeeIds.length > 0) {
          empQuery = empQuery.in("id", employeeIds);
        }

        const [{ data: emps }, { data: structs }, { data: att }, { data: leaves }] =
          await Promise.all([
            empQuery,
            scopeTenant(
              supabase
                .from("salary_structures")
                .select("id, employee_id, effective_from, is_active")
                .lte("effective_from", endDate)
            ).order("effective_from", { ascending: false }),
            scopeTenant(
              supabase
                .from("attendance_records")
                .select("employee_id, verification_status")
                .gte("attendance_date", startDate)
                .lte("attendance_date", endDate)
            ),
            scopeTenant(
              supabase
                .from("leave_requests")
                .select("employee_id, status")
                .lte("start_date", endDate)
                .gte("end_date", startDate)
            ),
          ]);

        const empList = emps ?? [];
        const structEmpIds = new Set(
          (structs ?? []).map((s) => (s as { employee_id: string }).employee_id)
        );
        const missingSalaries = empList
          .filter((e) => !structEmpIds.has((e as { id: string }).id))
          .map((e) => `${(e as { employee_code: string }).employee_code} (${(e as { full_name: string }).full_name})`);

        const pendingAttendance = (att ?? []).filter(
          (a) =>
            (a as { verification_status?: string }).verification_status !== "verified"
        ).length;

        const pendingLeaves = (leaves ?? []).filter(
          (l) => (l as { status: string }).status === "pending"
        ).length;

        return res.status(200).json({
          readiness: {
            eligibleCount: empList.length,
            missingSalaryCount: missingSalaries.length,
            missingSalaries,
            pendingAttendanceCount: pendingAttendance,
            pendingLeaveCount: pendingLeaves,
            blockingIssues:
              missingSalaries.length === empList.length && empList.length > 0
                ? ["None of the selected employees have an active salary structure."]
                : [],
            warnings: [
              ...(missingSalaries.length > 0
                ? [`${missingSalaries.length} employee(s) have no salary structure and will be skipped.`]
                : []),
              ...(pendingAttendance > 0
                ? [`${pendingAttendance} attendance record(s) are pending verification or require correction.`]
                : []),
              ...(pendingLeaves > 0
                ? [`${pendingLeaves} leave request(s) in this period are still pending approval.`]
                : []),
            ],
          },
        });
      }

      if (action === "record_payment") {
        const parsedPay = RecordPayrollPaymentSchema.safeParse(req.body);
        if (!parsedPay.success) {
          return res.status(400).json({
            error: "Please provide valid payment status, method, and record details.",
          });
        }
        const p = parsedPay.data;
        const { data: rec } = await scopeTenant(
          supabase
            .from("payroll_records")
            .select("id, net_salary, currency, payroll_periods(status)")
            .eq("id", p.payrollRecordId)
        ).single();
        if (!rec) {
          return res.status(404).json({ error: "Payroll record not found." });
        }
        const periodStatus = (
          rec as unknown as { payroll_periods: { status: string } | null }
        ).payroll_periods?.status;
        if (periodStatus !== "approved" && periodStatus !== "paid") {
          return res.status(400).json({
            error: "Payments can only be recorded for approved payroll runs.",
          });
        }

        const { data: existingPay } = await supabase
          .from("payroll_payments")
          .select("id, status")
          .eq("payroll_record_id", p.payrollRecordId)
          .maybeSingle();

        if (existingPay?.status === "paid" && p.status === "paid") {
          return res.status(409).json({
            error: "Payment for this employee in this period has already been marked Paid.",
          });
        }

        const payload = {
          ...tenantPatch,
          payroll_period_id: p.payrollPeriodId,
          payroll_record_id: p.payrollRecordId,
          employee_id: p.employeeId,
          currency: rec.currency,
          net_amount: rec.net_salary,
          payment_method: p.paymentMethod,
          payment_date: p.paymentDate ?? null,
          transaction_reference: p.transactionReference ?? null,
          status: p.status,
          notes: p.notes ?? null,
          recorded_by: auth.userId,
          updated_at: new Date().toISOString(),
        };

        const { data: savedPay, error } = existingPay
          ? await supabase
              .from("payroll_payments")
              .update(payload)
              .eq("id", existingPay.id)
              .select("*")
              .single()
          : await supabase
              .from("payroll_payments")
              .insert(payload)
              .select("*")
              .single();

        if (error) return res.status(400).json({ error: error.message });

        await supabase.from("audit_logs").insert({
          ...tenantPatch,
          actor_user_id: auth.userId,
          action: `payroll_payment.${p.status}`,
          resource_type: "payroll_payments",
          resource_id: savedPay.id,
        });
        return res.status(200).json({ payment: savedPay });
      }

      if (action === "bulk_payments") {
        const { payrollPeriodId, rows } = req.body as {
          payrollPeriodId?: string;
          rows?: Array<{
            employeeCode: string;
            status: "awaiting_payment" | "processing" | "paid" | "failed" | "on_hold";
            paymentMethod?: "bank_transfer" | "cash" | "other";
            paymentDate?: string;
            transactionReference?: string;
            notes?: string;
          }>;
        };
        if (!payrollPeriodId || !Array.isArray(rows) || rows.length === 0) {
          return res.status(400).json({
            error: "Please select a payroll period and upload at least one payment row.",
          });
        }

        const { data: periodRow } = await scopeTenant(
          supabase
            .from("payroll_periods")
            .select("id, status")
            .eq("id", payrollPeriodId)
        ).single();
        if (!periodRow || (periodRow.status !== "approved" && periodRow.status !== "paid")) {
          return res.status(400).json({
            error: "Bulk payment reconciliation is only allowed for approved payroll periods.",
          });
        }

        const { data: existingPays } = await supabase
          .from("payroll_payments")
          .select("id, employee_id, status, employees(employee_code)")
          .eq("payroll_period_id", payrollPeriodId);

        const byCode = new Map<
          string,
          { id: string; status: string }
        >();
        for (const ep of existingPays ?? []) {
          const code = (
            ep as unknown as { employees: { employee_code: string } | null }
          ).employees?.employee_code
            ?.trim()
            .toUpperCase();
          if (code) {
            byCode.set(code, {
              id: (ep as { id: string }).id,
              status: (ep as { status: string }).status,
            });
          }
        }

        const allowedStatuses = new Set([
          "awaiting_payment",
          "processing",
          "paid",
          "failed",
          "on_hold",
        ]);
        let updatedCount = 0;
        let skippedCount = 0;
        const errors: string[] = [];

        for (const r of rows) {
          const code = (r.employeeCode ?? "").trim().toUpperCase();
          const match = byCode.get(code);
          if (!match) {
            skippedCount += 1;
            errors.push(`Unmatched employee code: ${r.employeeCode || "(blank)"}`);
            continue;
          }
          if (!allowedStatuses.has(r.status)) {
            skippedCount += 1;
            errors.push(`Invalid status "${r.status}" for ${code}`);
            continue;
          }
          if (match.status === "paid" && r.status === "paid") {
            skippedCount += 1;
            errors.push(`${code} is already Paid (skipped duplicate)`);
            continue;
          }
          const { error: updErr } = await supabase
            .from("payroll_payments")
            .update({
              status: r.status,
              payment_method: r.paymentMethod ?? "bank_transfer",
              payment_date: r.paymentDate || null,
              transaction_reference: r.transactionReference || null,
              notes: r.notes || null,
              recorded_by: auth.userId,
              updated_at: new Date().toISOString(),
            })
            .eq("id", match.id);
          if (updErr) {
            skippedCount += 1;
            errors.push(`${code}: ${updErr.message}`);
          } else {
            updatedCount += 1;
          }
        }

        await supabase.from("audit_logs").insert({
          ...tenantPatch,
          actor_user_id: auth.userId,
          action: "payroll_payments.bulk_reconciled",
          resource_type: "payroll_periods",
          resource_id: payrollPeriodId,
          metadata: { updatedCount, skippedCount },
        });

        return res.status(200).json({ updatedCount, skippedCount, errors });
      }

      // Generate Payroll Run
      const parsed = CreatePayrollPeriodSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error:
            "Please select a valid payroll month, year, and date range before generating payroll.",
        });
      }

      if (parsed.data.endDate < parsed.data.startDate) {
        return res.status(400).json({
          error: "Period end date cannot be earlier than the start date.",
        });
      }

      const { data: existingPeriod } = await scopeTenant(
        supabase
          .from("payroll_periods")
          .select("id")
          .eq("period_code", parsed.data.periodCode)
      ).maybeSingle();

      if (existingPeriod) {
        return res.status(409).json({
          error: `A payroll run for ${parsed.data.periodCode} already exists. Duplicate payroll periods are not allowed.`,
        });
      }

      const { data: settingsRow } = await scopeTenant(
        supabase
          .from("company_settings")
          .select("default_currency, payroll_settings")
      )
        .limit(1)
        .maybeSingle();

      const pSettings = (settingsRow?.payroll_settings ?? {}) as {
        paymentDay?: number;
        unpaidLeaveDeductionPolicy?: string;
        workingDaysPerMonth?: number;
      };
      const periodCurrency =
        parsed.data.currency ||
        (settingsRow?.default_currency as string | undefined)?.trim() ||
        "OMR";

      const { data: period, error: pErr } = await supabase
        .from("payroll_periods")
        .insert({
          ...tenantPatch,
          period_code: parsed.data.periodCode,
          start_date: parsed.data.startDate,
          end_date: parsed.data.endDate,
          currency: periodCurrency,
          status: "draft",
        })
        .select("*")
        .single();

      if (pErr || !period) {
        return res
          .status(400)
          .json({ error: pErr?.message ?? "Could not create payroll period." });
      }

      let empQuery = scopeTenant(
        supabase
          .from("employees")
          .select("id, hire_date, termination_date, employment_status")
          .in("employment_status", ["active", "probation", "on_leave"])
      );
      if (parsed.data.employeeIds && parsed.data.employeeIds.length > 0) {
        empQuery = empQuery.in("id", parsed.data.employeeIds);
      }
      const [{ data: employees }, { data: structures }, { data: approvedLeaves }] =
        await Promise.all([
          empQuery,
          scopeTenant(
            supabase
              .from("salary_structures")
              .select("*, salary_components(*)")
              .lte("effective_from", parsed.data.endDate)
          ).order("effective_from", { ascending: false }),
          scopeTenant(
            supabase
              .from("leave_requests")
              .select("employee_id, total_days, leave_types(is_paid)")
              .eq("status", "approved")
              .lte("start_date", parsed.data.endDate)
              .gte("end_date", parsed.data.startDate)
          ),
        ]);

      const totalPeriodDays = inclusiveDays(
        parsed.data.startDate,
        parsed.data.endDate
      );

      let grossSumMinor = 0;
      let dedSumMinor = 0;
      let netSumMinor = 0;
      const recordsToInsert: Array<Record<string, unknown>> = [];

      for (const emp of employees ?? []) {
        const eRow = emp as {
          id: string;
          hire_date: string;
          termination_date: string | null;
        };
        const s = (structures ?? []).find(
          (st) => (st as { employee_id: string }).employee_id === eRow.id
        ) as
          | {
              id: string;
              currency: string;
              basic_salary: number | string;
              effective_from: string;
              salary_components?: Array<{
                name: string;
                component_type: "earning" | "deduction";
                amount: number | string;
              }>;
            }
          | undefined;

        if (!s) continue;

        const effStart =
          eRow.hire_date > parsed.data.startDate
            ? eRow.hire_date
            : parsed.data.startDate;
        const effEnd =
          eRow.termination_date && eRow.termination_date < parsed.data.endDate
            ? eRow.termination_date
            : parsed.data.endDate;
        const eligibleDays = inclusiveDays(effStart, effEnd);
        if (eligibleDays <= 0) continue;

        const comps = s.salary_components ?? [];
        const rawBasicMinor = toMinorUnits(s.basic_salary, s.currency);
        const proratedBasicMinor = computeProratedMinorUnits(
          rawBasicMinor,
          totalPeriodDays,
          eligibleDays
        );
        const basicSalaryStr = minorUnitsToDecimalString(
          proratedBasicMinor,
          s.currency
        );

        const earnings = comps
          .filter((c) => c.component_type === "earning")
          .map((c) => ({ name: c.name, amount: c.amount }));
        const deductions = comps
          .filter((c) => c.component_type === "deduction")
          .map((c) => ({ name: c.name, amount: c.amount }));

        // Unpaid leave deduction if company policy is prorated_daily
        const unpaidLeaveDays = (approvedLeaves ?? [])
          .filter(
            (l) =>
              (l as { employee_id: string }).employee_id === eRow.id &&
              (l as unknown as { leave_types: { is_paid: boolean } | null })
                .leave_types?.is_paid === false
          )
          .reduce((acc, l) => acc + Number((l as { total_days: number }).total_days), 0);

        if (
          unpaidLeaveDays > 0 &&
          pSettings.unpaidLeaveDeductionPolicy === "prorated_daily"
        ) {
          const workingDays = pSettings.workingDaysPerMonth ?? 22;
          const unpaidMinor = Math.round(
            (rawBasicMinor * unpaidLeaveDays) / Math.max(1, workingDays)
          );
          if (unpaidMinor > 0) {
            deductions.push({
              name: `Unpaid Leave (${unpaidLeaveDays}d)`,
              amount: minorUnitsToDecimalString(unpaidMinor, s.currency),
            });
          }
        }

        const totals = computePayrollTotals({
          currency: s.currency,
          basicSalary: basicSalaryStr,
          earnings,
          deductions,
        });

        grossSumMinor += toMinorUnits(totals.totalEarnings, s.currency);
        dedSumMinor += toMinorUnits(totals.totalDeductions, s.currency);
        netSumMinor += toMinorUnits(totals.netSalary, s.currency);

        recordsToInsert.push({
          ...tenantPatch,
          payroll_period_id: period.id,
          employee_id: eRow.id,
          currency: s.currency,
          basic_salary: totals.basicSalary,
          total_earnings: totals.totalEarnings,
          total_deductions: totals.totalDeductions,
          net_salary: totals.netSalary,
          breakdown: {
            earnings,
            deductions,
            proratedDays: eligibleDays,
            totalPeriodDays,
            unpaidLeaveDays,
            salaryStructureId: s.id,
          },
        });
      }

      if (recordsToInsert.length === 0) {
        await supabase.from("payroll_periods").delete().eq("id", period.id);
        return res.status(400).json({
          error:
            "None of the selected employees have an effective salary structure. Set up employee salaries first.",
        });
      }

      const { error: recErr } = await supabase
        .from("payroll_records")
        .insert(recordsToInsert);
      if (recErr) {
        return res.status(400).json({ error: recErr.message });
      }

      const { data: updatedPeriod } = await supabase
        .from("payroll_periods")
        .update({
          status: "calculated",
          total_employees: recordsToInsert.length,
          gross_total: minorUnitsToDecimalString(grossSumMinor, periodCurrency),
          deductions_total: minorUnitsToDecimalString(dedSumMinor, periodCurrency),
          net_total: minorUnitsToDecimalString(netSumMinor, periodCurrency),
        })
        .eq("id", period.id)
        .select("*")
        .single();

      await supabase.from("audit_logs").insert({
        ...tenantPatch,
        actor_user_id: auth.userId,
        action: "payroll_period.generated",
        resource_type: "payroll_periods",
        resource_id: period.id,
        metadata: { employeeCount: recordsToInsert.length },
      });

      return res.status(201).json({
        period: updatedPeriod ?? period,
        generatedCount: recordsToInsert.length,
      });
    }

    if (req.method === "PATCH") {
      assertHasAnyRole(auth, ["hr_manager"]);
      const parsed = PayrollDecisionSchema.safeParse(req.body);
      if (!parsed.success) {
        return res
          .status(400)
          .json({ error: "Invalid payroll approval request." });
      }

      const { data: period } = await scopeTenant(
        supabase
          .from("payroll_periods")
          .select("*")
          .eq("id", parsed.data.periodId)
      ).single();
      if (!period) {
        return res.status(404).json({ error: "Payroll period not found." });
      }

      if (
        !canTransitionPayrollPeriod(
          period.status as PayrollStatus,
          parsed.data.status
        )
      ) {
        return res.status(400).json({
          error: `Payroll run is currently "${period.status}" and cannot transition directly to "${parsed.data.status}".`,
        });
      }

      const nowIso = new Date().toISOString();
      const updateFields: Record<string, unknown> = {
        status: parsed.data.status,
      };
      if (parsed.data.status === "approved") {
        // Apply approved period adjustments into records before locking snapshot
        const [{ data: recs }, { data: adjs }] = await Promise.all([
          supabase
            .from("payroll_records")
            .select("*")
            .eq("payroll_period_id", period.id),
          supabase
            .from("payroll_adjustments")
            .select("*")
            .eq("payroll_period_id", period.id)
            .eq("status", "approved"),
        ]);

        for (const r of recs ?? []) {
          const rec = r as {
            id: string;
            employee_id: string;
            currency: string;
            basic_salary: number | string;
            net_salary: number | string;
            breakdown: {
              earnings?: Array<{ name: string; amount: string | number }>;
              deductions?: Array<{ name: string; amount: string | number }>;
              [k: string]: unknown;
            } | null;
          };
          const empAdjs = (adjs ?? []).filter(
            (a) => (a as { employee_id: string }).employee_id === rec.employee_id
          ) as Array<{
            component_name: string;
            adjustment_type: "earning" | "deduction";
            amount: number | string;
          }>;

          if (empAdjs.length > 0) {
            const earnings = [
              ...(rec.breakdown?.earnings ?? []),
              ...empAdjs
                .filter((a) => a.adjustment_type === "earning")
                .map((a) => ({ name: a.component_name, amount: a.amount })),
            ];
            const deductions = [
              ...(rec.breakdown?.deductions ?? []),
              ...empAdjs
                .filter((a) => a.adjustment_type === "deduction")
                .map((a) => ({ name: a.component_name, amount: a.amount })),
            ];
            const totals = computePayrollTotals({
              currency: rec.currency,
              basicSalary: rec.basic_salary,
              earnings,
              deductions,
            });
            await supabase
              .from("payroll_records")
              .update({
                total_earnings: totals.totalEarnings,
                total_deductions: totals.totalDeductions,
                net_salary: totals.netSalary,
                breakdown: { ...(rec.breakdown ?? {}), earnings, deductions },
              })
              .eq("id", rec.id);
          }
        }

        // Seed awaiting_payment rows in payroll_payments (without marking Paid)
        const { data: finalRecs } = await supabase
          .from("payroll_records")
          .select("id, employee_id, currency, net_salary")
          .eq("payroll_period_id", period.id);

        if (finalRecs && finalRecs.length > 0) {
          await supabase.from("payroll_payments").upsert(
            finalRecs.map((fr) => ({
              ...tenantPatch,
              payroll_period_id: period.id,
              payroll_record_id: (fr as { id: string }).id,
              employee_id: (fr as { employee_id: string }).employee_id,
              currency: (fr as { currency: string }).currency,
              net_amount: (fr as { net_salary: number }).net_salary,
              status: "awaiting_payment",
              recorded_by: auth.userId,
            })),
            { onConflict: "payroll_record_id", ignoreDuplicates: true }
          );
        }

        updateFields.approved_by = auth.userId;
        updateFields.approved_at = nowIso;
        updateFields.locked_at = nowIso;
        updateFields.version = ((period as { version?: number }).version ?? 1);
      }

      const { data: updated, error } = await supabase
        .from("payroll_periods")
        .update(updateFields)
        .eq("id", period.id)
        .select("*")
        .single();

      if (error) return res.status(400).json({ error: error.message });

      await supabase.from("audit_logs").insert({
        ...tenantPatch,
        actor_user_id: auth.userId,
        action: `payroll_period.${parsed.data.status}`,
        resource_type: "payroll_periods",
        resource_id: period.id,
      });

      return res.status(200).json({ period: updated });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    return handleApiError(res, err);
  }
}
