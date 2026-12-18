import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  calculateLeaveDays,
  CreateLeaveRequestSchema,
  ReviewLeaveRequestSchema,
  UpsertHolidaySchema,
  UpsertLeaveBalanceSchema,
  UpsertLeaveTypeSchema,
} from "@hr360/hr-core";
import {
  ApiError,
  assertHasAnyRole,
  authenticateRequest,
  getServiceSupabase,
  handleApiError,
} from "../_lib/auth";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const supabase = getServiceSupabase();
    const auth = await authenticateRequest(req, supabase);
    assertHasAnyRole(auth, [
      "hr_manager",
      "line_manager",
      "employee",
    ]);

    const isHrAdmin = auth.roles.includes("hr_manager");
    const isHrManager = auth.roles.includes("hr_manager");
    const isHr = isHrAdmin || isHrManager;

    if (req.method === "GET") {
      let reqQuery = supabase
        .from("leave_requests")
        .select(
          "id, employee_id, leave_type_id, start_date, end_date, total_days, reason, status, review_notes, reviewed_by, reviewed_at, created_by_user_id, entry_type, created_at, employees!leave_requests_employee_id_fkey(id, full_name, full_name_ar, employee_code), leave_types(name, name_ar)"
        )
        .order("created_at", { ascending: false })
        .limit(200);

      let balQuery = supabase
        .from("leave_balances")
        .select(
          "*, leave_types(name, name_ar), employees(id, full_name, employee_code)"
        );

      if (auth.tenantId) {
        reqQuery = reqQuery.eq("tenant_id", auth.tenantId);
        balQuery = balQuery.eq("tenant_id", auth.tenantId);
      }

      if (!isHr) {
        if (!auth.employeeId) {
          return res.status(200).json({
            requests: [],
            balances: [],
            leaveTypes: [],
            holidays: [],
            employees: [],
          });
        }
        let reportsQ = supabase
          .from("employees")
          .select("id")
          .eq("manager_id", auth.employeeId);
        if (auth.tenantId) reportsQ = reportsQ.eq("tenant_id", auth.tenantId);
        const { data: reports } = await reportsQ;
        const allowedIds = [
          auth.employeeId,
          ...(reports ?? []).map((r) => (r as { id: string }).id),
        ];
        reqQuery = reqQuery.in("employee_id", allowedIds);
        balQuery = balQuery.eq("employee_id", auth.employeeId);
      }

      let typesQ = isHrAdmin
        ? supabase.from("leave_types").select("*").order("name")
        : supabase
            .from("leave_types")
            .select("*")
            .eq("is_active", true)
            .order("name");
      let holidaysQ = supabase.from("holidays").select("*").order("holiday_date");
      let empQ = supabase
        .from("employees")
        .select("id, full_name, employee_code, employment_status")
        .order("full_name");
      if (auth.tenantId) {
        typesQ = typesQ.eq("tenant_id", auth.tenantId);
        holidaysQ = holidaysQ.eq("tenant_id", auth.tenantId);
        empQ = empQ.eq("tenant_id", auth.tenantId);
      }

      const [requestsRes, balancesRes, typesRes, holidaysRes, employeesRes] =
        await Promise.all([
          reqQuery,
          balQuery,
          typesQ,
          holidaysQ,
          isHr ? empQ : Promise.resolve({ data: [] }),
        ]);

      return res.status(200).json({
        myEmployeeId: auth.employeeId ?? null,
        requests: requestsRes.data ?? [],
        balances: balancesRes.data ?? [],
        leaveTypes: typesRes.data ?? [],
        holidays: holidaysRes.data ?? [],
        employees: employeesRes.data ?? [],
      });
    }

    if (req.method === "POST") {
      const action =
        (req.body as { action?: string })?.action ?? "request";

      if (action === "upsert_leave_type") {
        assertHasAnyRole(auth, ["hr_manager"]);
        const parsed = UpsertLeaveTypeSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({
            error: "Please provide a valid leave type code, name, and annual allowance.",
          });
        }
        const payload = {
          ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
          code: parsed.data.code.toUpperCase(),
          name: parsed.data.name,
          name_ar: parsed.data.nameAr ?? null,
          is_paid: parsed.data.isPaid,
          annual_allowance_days: parsed.data.annualAllowanceDays,
          is_active: parsed.data.isActive,
        };
        const { data, error } = parsed.data.id
          ? await (auth.tenantId
              ? supabase
                  .from("leave_types")
                  .update(payload)
                  .eq("id", parsed.data.id)
                  .eq("tenant_id", auth.tenantId)
              : supabase.from("leave_types").update(payload).eq("id", parsed.data.id))
              .select("*")
              .single()
          : await supabase
              .from("leave_types")
              .insert(payload)
              .select("*")
              .single();
        if (error) return res.status(400).json({ error: error.message });
        await supabase.from("audit_logs").insert({
          ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
          actor_user_id: auth.userId,
          action: "leave_type.upserted",
          resource_type: "leave_types",
          resource_id: data.id,
        });
        return res.status(200).json({ leaveType: data });
      }

      if (action === "upsert_holiday") {
        assertHasAnyRole(auth, ["hr_manager"]);
        const parsed = UpsertHolidaySchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({
            error: "Please enter a valid holiday name and date.",
          });
        }
        const payload = {
          ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
          name: parsed.data.name,
          name_ar: parsed.data.nameAr ?? null,
          holiday_date: parsed.data.holidayDate,
          calendar_system: parsed.data.calendarSystem,
          hijri_date_label: parsed.data.hijriDateLabel ?? null,
        };
        const { data, error } = parsed.data.id
          ? await (auth.tenantId
              ? supabase
                  .from("holidays")
                  .update(payload)
                  .eq("id", parsed.data.id)
                  .eq("tenant_id", auth.tenantId)
              : supabase.from("holidays").update(payload).eq("id", parsed.data.id))
              .select("*")
              .single()
          : await supabase.from("holidays").insert(payload).select("*").single();
        if (error) return res.status(400).json({ error: error.message });
        await supabase.from("audit_logs").insert({
          ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
          actor_user_id: auth.userId,
          action: "holiday.upserted",
          resource_type: "holidays",
          resource_id: data.id,
        });
        return res.status(200).json({ holiday: data });
      }

      if (action === "upsert_balance") {
        assertHasAnyRole(auth, ["hr_manager"]);
        const parsed = UpsertLeaveBalanceSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({
            error: "Please select an employee, leave type, year, and entitled days.",
          });
        }
        const { data, error } = await supabase
          .from("leave_balances")
          .upsert(
            {
              ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
              employee_id: parsed.data.employeeId,
              leave_type_id: parsed.data.leaveTypeId,
              year: parsed.data.year,
              entitled_days: parsed.data.entitledDays,
            },
            { onConflict: "employee_id,leave_type_id,year" }
          )
          .select("*")
          .single();
        if (error) return res.status(400).json({ error: error.message });
        await supabase.from("audit_logs").insert({
          ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
          actor_user_id: auth.userId,
          action: "leave_balance.updated",
          resource_type: "leave_balances",
          resource_id: data.id,
        });
        return res.status(200).json({ balance: data });
      }

      const parsed = CreateLeaveRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: "Please select a leave type and valid start and end dates.",
        });
      }

      let targetEmployeeId = auth.employeeId;
      let status: "pending" | "approved" = "pending";
      let entryType: "request" | "direct_record" | "hr_entry" = "request";
      let reviewedBy: string | null = null;
      let reviewedAt: string | null = null;
      let auditAction = "leave_request.submitted";

      if (action === "record_my_leave") {
        assertHasAnyRole(auth, ["hr_manager"]);
        if (!auth.employeeId) {
          throw new ApiError(400, "No linked employee profile for user");
        }
        targetEmployeeId = auth.employeeId;
        status = "approved";
        entryType = "direct_record";
        reviewedBy = auth.employeeId;
        reviewedAt = new Date().toISOString();
        auditAction = "leave_request.direct_recorded";
      } else if (action === "record_for_employee") {
        assertHasAnyRole(auth, ["hr_manager"]);
        if (!parsed.data.employeeId) {
          throw new ApiError(400, "Please select an employee for this leave entry.");
        }
        if (auth.tenantId) {
          const { data: empCheck } = await supabase
            .from("employees")
            .select("id")
            .eq("id", parsed.data.employeeId)
            .eq("tenant_id", auth.tenantId)
            .maybeSingle();
          if (!empCheck) {
            throw new ApiError(403, "Selected employee does not belong to this workspace.");
          }
        }
        targetEmployeeId = parsed.data.employeeId;
        status = "approved";
        entryType = "hr_entry";
        reviewedBy = auth.employeeId ?? null;
        reviewedAt = new Date().toISOString();
        auditAction = "leave_request.hr_recorded";
      } else {
        if (!auth.employeeId) {
          throw new ApiError(400, "No linked employee profile for user");
        }
      }

      let holidaysQuery = supabase
        .from("holidays")
        .select("holiday_date")
        .gte("holiday_date", parsed.data.startDate)
        .lte("holiday_date", parsed.data.endDate);
      if (auth.tenantId) holidaysQuery = holidaysQuery.eq("tenant_id", auth.tenantId);
      const { data: holidays } = await holidaysQuery;

      const holidayDates = (holidays ?? []).map(
        (h) => (h as { holiday_date: string }).holiday_date
      );
      const totalDays = calculateLeaveDays(
        parsed.data.startDate,
        parsed.data.endDate,
        holidayDates
      );

      if (totalDays <= 0) {
        throw new ApiError(
          400,
          "Leave date range must include at least 1 non-holiday working day."
        );
      }

      const { data, error } = await supabase
        .from("leave_requests")
        .insert({
          ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
          employee_id: targetEmployeeId,
          leave_type_id: parsed.data.leaveTypeId,
          start_date: parsed.data.startDate,
          end_date: parsed.data.endDate,
          total_days: totalDays,
          reason: parsed.data.reason ?? null,
          status,
          entry_type: entryType,
          created_by_user_id: auth.userId,
          reviewed_by: reviewedBy,
          reviewed_at: reviewedAt,
        })
        .select("*")
        .single();

      if (error) return res.status(400).json({ error: error.message });

      await supabase.from("audit_logs").insert({
        ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
        actor_user_id: auth.userId,
        action: auditAction,
        resource_type: "leave_requests",
        resource_id: data.id,
      });

      return res.status(201).json({ request: data });
    }

    if (req.method === "PATCH") {
      const parsed = ReviewLeaveRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: "Please provide a valid leave request decision.",
        });
      }

      let targetReqQ = supabase
        .from("leave_requests")
        .select("id, employee_id, status, employees!leave_requests_employee_id_fkey(manager_id)")
        .eq("id", parsed.data.requestId);
      if (auth.tenantId) targetReqQ = targetReqQ.eq("tenant_id", auth.tenantId);
      const { data: targetReq } = await targetReqQ.single();

      if (!targetReq) {
        throw new ApiError(404, "Leave request not found");
      }

      if (parsed.data.decision === "cancelled") {
        if (!isHr && targetReq.employee_id !== auth.employeeId) {
          throw new ApiError(403, "You can only cancel your own leave requests.");
        }
        if (targetReq.status !== "pending") {
          throw new ApiError(400, "Only pending leave requests can be cancelled.");
        }
      } else {
        assertHasAnyRole(auth, ["hr_manager", "line_manager"]);

        if (targetReq.employee_id === auth.employeeId) {
          throw new ApiError(
            403,
            "You cannot approve or reject your own pending leave request."
          );
        }

        if (
          parsed.data.decision === "rejected" &&
          (!parsed.data.reviewNotes || parsed.data.reviewNotes.trim().length < 2)
        ) {
          throw new ApiError(
            400,
            "Please provide a reason when rejecting a leave request."
          );
        }

        if (!isHr) {
          const empObj = (
            targetReq as unknown as {
              employees: { manager_id: string | null } | null;
            } | null
          )?.employees;
          if (empObj?.manager_id !== auth.employeeId) {
            throw new ApiError(
              403,
              "Line managers can only approve or reject direct reports' leave requests."
            );
          }
        }
      }

      let updLeaveQ = supabase
        .from("leave_requests")
        .update({
          status: parsed.data.decision,
          reviewed_by: auth.employeeId ?? null,
          reviewed_at: new Date().toISOString(),
          review_notes: parsed.data.reviewNotes ?? null,
        })
        .eq("id", parsed.data.requestId);
      if (auth.tenantId) updLeaveQ = updLeaveQ.eq("tenant_id", auth.tenantId);
      const { data, error } = await updLeaveQ.select("*").single();

      if (error) return res.status(400).json({ error: error.message });

      await supabase.from("audit_logs").insert({
        ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
        actor_user_id: auth.userId,
        action: `leave_request.${parsed.data.decision}`,
        resource_type: "leave_requests",
        resource_id: parsed.data.requestId,
      });

      return res.status(200).json({ request: data });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    return handleApiError(res, err);
  }
}
