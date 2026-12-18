import type { VercelRequest, VercelResponse } from "@vercel/node";
import { AttendanceActionSchema } from "@hr360/hr-core";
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

    const isHr =
      auth.roles.includes("hr_manager") ||
      auth.roles.includes("hr_manager");

    if (req.method === "GET") {
      let query = supabase
        .from("attendance_records")
        .select(
          "id, employee_id, attendance_date, check_in_at, check_out_at, status, verification_status, verified_by, verified_at, verification_notes, correction_reason, corrected_by, corrected_at, worked_minutes, overtime_minutes, source, notes, employees!attendance_records_employee_id_fkey(id, full_name, full_name_ar, employee_code)"
        )
        .order("attendance_date", { ascending: false })
        .limit(200);

      if (auth.tenantId) {
        query = query.eq("tenant_id", auth.tenantId);
      }

      if (typeof req.query.employeeId === "string" && req.query.employeeId && isHr) {
        query = query.eq("employee_id", req.query.employeeId);
      }
      if (typeof req.query.from === "string" && req.query.from) {
        query = query.gte("attendance_date", req.query.from);
      }
      if (typeof req.query.to === "string" && req.query.to) {
        query = query.lte("attendance_date", req.query.to);
      }
      if (
        typeof req.query.verificationStatus === "string" &&
        req.query.verificationStatus
      ) {
        query = query.eq("verification_status", req.query.verificationStatus);
      }

      if (!isHr) {
        if (!auth.employeeId) {
          return res.status(200).json({ records: [], shifts: [], employees: [] });
        }
        const { data: reports } = await supabase
          .from("employees")
          .select("id")
          .eq("manager_id", auth.employeeId);
        const allowedIds = [
          auth.employeeId,
          ...(reports ?? []).map((r) => (r as { id: string }).id),
        ];
        query = query.in("employee_id", allowedIds);
      }

      let shiftsQ = supabase.from("shifts").select("*").order("name");
      let empQ = supabase
        .from("employees")
        .select("id, full_name, employee_code")
        .order("full_name");
      if (auth.tenantId) {
        shiftsQ = shiftsQ.eq("tenant_id", auth.tenantId);
        empQ = empQ.eq("tenant_id", auth.tenantId);
      }

      const [recordsRes, shiftsRes, employeesRes] = await Promise.all([
        query,
        shiftsQ,
        isHr ? empQ : Promise.resolve({ data: [] }),
      ]);

      return res.status(200).json({
        myEmployeeId: auth.employeeId ?? null,
        records: recordsRes.data ?? [],
        shifts: shiftsRes.data ?? [],
        employees: employeesRes.data ?? [],
      });
    }

    if (req.method === "POST") {
      const parsed = AttendanceActionSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({
          error: "Please provide valid attendance action details.",
        });
      }
      const input = parsed.data;
      const targetEmployeeId =
        isHr && input.employeeId ? input.employeeId : auth.employeeId;

      if (!targetEmployeeId) {
        throw new ApiError(400, "No linked employee profile for user");
      }

      if (auth.tenantId && isHr && input.employeeId) {
        const { data: empCheck } = await supabase
          .from("employees")
          .select("id")
          .eq("id", targetEmployeeId)
          .eq("tenant_id", auth.tenantId)
          .maybeSingle();
        if (!empCheck) {
          throw new ApiError(403, "Selected employee does not belong to this workspace.");
        }
      }

      const nowIso = new Date().toISOString();
      const serverToday = nowIso.slice(0, 10);

      if (input.action === "check_in") {
        const { data: existing } = await supabase
          .from("attendance_records")
          .select("id, check_in_at")
          .eq("employee_id", targetEmployeeId)
          .eq("attendance_date", serverToday)
          .maybeSingle();

        if (existing?.check_in_at) {
          throw new ApiError(409, "You have already checked in today.");
        }

        const { data, error } = await supabase
          .from("attendance_records")
          .upsert(
            {
              ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
              employee_id: targetEmployeeId,
              attendance_date: serverToday,
              check_in_at: nowIso,
              status: "present",
              verification_status: "pending_verification",
              source: "web",
            },
            { onConflict: "employee_id,attendance_date" }
          )
          .select("*")
          .single();

        if (error) return res.status(400).json({ error: error.message });
        return res.status(200).json({ record: data });
      }

      if (input.action === "check_out") {
        const { data: existing } = await supabase
          .from("attendance_records")
          .select("id, check_in_at, check_out_at")
          .eq("employee_id", targetEmployeeId)
          .eq("attendance_date", serverToday)
          .maybeSingle();

        if (!existing || !existing.check_in_at) {
          throw new ApiError(400, "Cannot check out before checking in.");
        }
        if (existing.check_out_at) {
          throw new ApiError(409, "You have already checked out today.");
        }

        const checkInMs = new Date(existing.check_in_at).getTime();
        const workedMinutes = Math.max(
          0,
          Math.round((Date.now() - checkInMs) / 60000)
        );

        const { data, error } = await supabase
          .from("attendance_records")
          .update({
            check_out_at: nowIso,
            worked_minutes: workedMinutes,
            verification_status: "pending_verification",
          })
          .eq("id", existing.id)
          .select("*")
          .single();

        if (error) return res.status(400).json({ error: error.message });
        return res.status(200).json({ record: data });
      }

      assertHasAnyRole(auth, ["hr_manager"]);
      const attendanceDate = input.attendanceDate ?? serverToday;
      const { data, error } = await supabase
        .from("attendance_records")
        .upsert(
          {
            ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
            employee_id: targetEmployeeId,
            attendance_date: attendanceDate,
            status: input.status ?? "present",
            verification_status: "verified",
            verified_by: auth.employeeId ?? null,
            verified_at: nowIso,
            source: "manual_hr",
            notes: input.notes ?? null,
          },
          { onConflict: "employee_id,attendance_date" }
        )
        .select("*")
        .single();
      if (error) return res.status(400).json({ error: error.message });

      await supabase.from("audit_logs").insert({
        ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
        actor_user_id: auth.userId,
        action: "attendance.manual_entry",
        resource_type: "attendance_records",
        resource_id: data.id,
      });

      return res.status(200).json({ record: data });
    }

    if (req.method === "PATCH") {
      assertHasAnyRole(auth, ["hr_manager"]);
      const parsed = AttendanceActionSchema.safeParse(req.body);
      if (!parsed.success || !parsed.data.recordId) {
        return res.status(400).json({
          error: "Please select a valid attendance record.",
        });
      }
      const input = parsed.data;
      const nowIso = new Date().toISOString();

      if (input.action === "verify") {
        const nextVerification = input.verificationStatus ?? "verified";
        if (
          (nextVerification === "rejected" ||
            nextVerification === "correction_required") &&
          (!input.notes || input.notes.trim().length < 2)
        ) {
          throw new ApiError(
            400,
            "Please provide notes explaining why this record is flagged or rejected."
          );
        }

        let verifyQ = supabase
          .from("attendance_records")
          .update({
            verification_status: nextVerification,
            verified_by: auth.employeeId ?? null,
            verified_at: nowIso,
            verification_notes: input.notes ?? null,
          })
          .eq("id", input.recordId);
        if (auth.tenantId) verifyQ = verifyQ.eq("tenant_id", auth.tenantId);
        const { data, error } = await verifyQ.select("*").single();

        if (error) return res.status(400).json({ error: error.message });

        await supabase.from("audit_logs").insert({
          ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
          actor_user_id: auth.userId,
          action: `attendance.verification_${nextVerification}`,
          resource_type: "attendance_records",
          resource_id: data.id,
        });

        return res.status(200).json({ record: data });
      }

      if (input.action === "correct") {
        if (!input.correctionReason || input.correctionReason.trim().length < 3) {
          throw new ApiError(
            400,
            "A mandatory correction reason (at least 3 characters) is required."
          );
        }

        let currQ = supabase
          .from("attendance_records")
          .select("*")
          .eq("id", input.recordId);
        if (auth.tenantId) currQ = currQ.eq("tenant_id", auth.tenantId);
        const { data: current } = await currQ.single();

        if (!current) {
          throw new ApiError(404, "Attendance record not found");
        }

        const nextCheckIn = input.checkInAt ?? current.check_in_at;
        const nextCheckOut = input.checkOutAt ?? current.check_out_at;
        let workedMinutes = current.worked_minutes ?? 0;
        if (nextCheckIn && nextCheckOut) {
          workedMinutes = Math.max(
            0,
            Math.round(
              (new Date(nextCheckOut).getTime() -
                new Date(nextCheckIn).getTime()) /
                60000
            )
          );
        }

        const { data, error } = await supabase
          .from("attendance_records")
          .update({
            check_in_at: nextCheckIn,
            check_out_at: nextCheckOut,
            status: input.status ?? current.status,
            worked_minutes: workedMinutes,
            verification_status: "verified",
            verified_by: auth.employeeId ?? null,
            verified_at: nowIso,
            correction_reason: input.correctionReason.trim(),
            corrected_by: auth.userId,
            corrected_at: nowIso,
            notes: input.notes ?? current.notes,
          })
          .eq("id", input.recordId)
          .select("*")
          .single();

        if (error) return res.status(400).json({ error: error.message });

        await supabase.from("audit_logs").insert({
          ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
          actor_user_id: auth.userId,
          action: "attendance.corrected",
          resource_type: "attendance_records",
          resource_id: data.id,
        });

        return res.status(200).json({ record: data });
      }

      throw new ApiError(400, "Unsupported attendance PATCH action");
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    return handleApiError(res, err);
  }
}
