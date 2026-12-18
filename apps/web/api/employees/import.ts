import { randomUUID } from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { ImportEmployeeRowSchema } from "@hr360/hr-core";
import {
  assertActiveTenant,
  assertHasAnyRole,
  authenticateRequest,
  getServiceSupabase,
  handleApiError,
} from "../_lib/auth";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const supabase = getServiceSupabase();
    const auth = await authenticateRequest(req, supabase);
    assertHasAnyRole(auth, ["hr_manager"]);

    if (req.method === "GET") {
      if (!auth.tenantId) {
        return res.status(200).json({ jobs: [], v2MigrationPending: true });
      }
      const tenantId = assertActiveTenant(auth);
      const { data: jobs, error } = await supabase
        .from("import_jobs")
        .select("*")
        .eq("tenant_id", tenantId)
        .order("created_at", { ascending: false })
        .limit(20);

      if (error) {
        return res.status(500).json({ error: error.message });
      }
      return res.status(200).json({ jobs: jobs ?? [] });
    }

    if (req.method === "POST") {
      const tenantId = assertActiveTenant(auth);
      const body = (req.body ?? {}) as {
        fileName?: string;
        idempotencyKey?: string;
        rows?: unknown[];
      };

      const rows = Array.isArray(body.rows) ? body.rows : [];
      if (rows.length === 0 || rows.length > 500) {
        return res.status(400).json({
          error: "Provide between 1 and 500 employee rows to import.",
        });
      }

      const idempotencyKey =
        body.idempotencyKey?.trim() || `${tenantId}:import:${randomUUID()}`;

      const { data: existingJob } = await supabase
        .from("import_jobs")
        .select("*")
        .eq("idempotency_key", idempotencyKey)
        .eq("tenant_id", tenantId)
        .maybeSingle();

      if (existingJob) {
        return res.status(200).json({ job: existingJob, deduplicated: true });
      }

      const [empRes, deptRes, desigRes] = await Promise.all([
        supabase
          .from("employees")
          .select("id, employee_code, work_email")
          .eq("tenant_id", tenantId),
        supabase
          .from("departments")
          .select("id, name")
          .eq("tenant_id", tenantId),
        supabase
          .from("designations")
          .select("id, title")
          .eq("tenant_id", tenantId),
      ]);

      const existingCodes = new Set(
        (empRes.data ?? []).map((e) =>
          String((e as { employee_code: string }).employee_code).toUpperCase()
        )
      );
      const existingEmails = new Set(
        (empRes.data ?? [])
          .map((e) => (e as { work_email?: string | null }).work_email?.toLowerCase())
          .filter(Boolean) as string[]
      );
      const codeToId = new Map(
        (empRes.data ?? []).map((e) => [
          String((e as { employee_code: string }).employee_code).toUpperCase(),
          (e as { id: string }).id,
        ])
      );
      const deptMap = new Map(
        (deptRes.data ?? []).map((d) => [
          String((d as { name: string }).name).trim().toLowerCase(),
          (d as { id: string }).id,
        ])
      );
      const desigMap = new Map(
        (desigRes.data ?? []).map((d) => [
          String((d as { title: string }).title).trim().toLowerCase(),
          (d as { id: string }).id,
        ])
      );

      const { data: jobRow } = await supabase
        .from("import_jobs")
        .insert({
          tenant_id: tenantId,
          created_by: auth.userId,
          file_name: body.fileName ?? "employees.xlsx",
          idempotency_key: idempotencyKey,
          status: "processing",
          total_rows: rows.length,
        })
        .select("*")
        .single();

      const rowErrors: Array<{ row: number; employeeCode?: string; error: string }> = [];
      let importedCount = 0;

      for (let idx = 0; idx < rows.length; idx++) {
        const raw = rows[idx];
        const parsed = ImportEmployeeRowSchema.safeParse(raw);
        if (!parsed.success) {
          rowErrors.push({
            row: idx + 2,
            error: parsed.error.issues.map((i) => `${i.path.join(".")}: ${i.message}`).join("; "),
          });
          continue;
        }
        const r = parsed.data;
        const codeUpper = r.employeeCode.trim().toUpperCase();
        if (existingCodes.has(codeUpper)) {
          rowErrors.push({
            row: idx + 2,
            employeeCode: codeUpper,
            error: `Duplicate Employee ID ${codeUpper}`,
          });
          continue;
        }
        const workEmail = r.workEmail?.trim().toLowerCase() || null;
        if (workEmail && existingEmails.has(workEmail)) {
          rowErrors.push({
            row: idx + 2,
            employeeCode: codeUpper,
            error: `Duplicate work email ${workEmail}`,
          });
          continue;
        }

        const deptId = r.departmentName
          ? deptMap.get(r.departmentName.trim().toLowerCase()) ?? null
          : null;
        const desigId = r.designationTitle
          ? desigMap.get(r.designationTitle.trim().toLowerCase()) ?? null
          : null;
        const mgrId = r.reportingManagerCode
          ? codeToId.get(r.reportingManagerCode.trim().toUpperCase()) ?? null
          : null;

        const { data: inserted, error: insErr } = await supabase
          .from("employees")
          .insert({
            tenant_id: tenantId,
            employee_code: codeUpper,
            full_name: r.fullName.trim(),
            full_name_ar: r.fullNameAr?.trim() || null,
            personal_email: r.personalEmail?.trim() || null,
            work_email: workEmail,
            phone: r.phone.trim(),
            hire_date: r.hireDate,
            employment_type: r.employmentType,
            employment_status: r.employmentStatus,
            department_id: deptId,
            designation_id: desigId,
            manager_id: mgrId,
            notes: r.notes?.trim() || null,
            account_status: "none",
          })
          .select("id")
          .single();

        if (insErr || !inserted) {
          rowErrors.push({
            row: idx + 2,
            employeeCode: codeUpper,
            error: insErr?.message ?? "Failed to insert employee",
          });
          continue;
        }

        existingCodes.add(codeUpper);
        if (workEmail) existingEmails.add(workEmail);
        codeToId.set(codeUpper, (inserted as { id: string }).id);
        importedCount += 1;
      }

      const finalStatus =
        rowErrors.length === 0
          ? "completed"
          : importedCount > 0
            ? "completed_with_errors"
            : "failed";

      const { data: updatedJob } = await supabase
        .from("import_jobs")
        .update({
          status: finalStatus,
          imported_rows: importedCount,
          failed_rows: rowErrors.length,
          errors: rowErrors,
          completed_at: new Date().toISOString(),
        })
        .eq("id", (jobRow as { id: string }).id)
        .select("*")
        .single();

      await supabase.from("audit_logs").insert({
        tenant_id: tenantId,
        actor_user_id: auth.userId,
        action: "employees.excel_imported",
        resource_type: "import_jobs",
        resource_id: (jobRow as { id: string }).id,
        metadata: {
          totalRows: rows.length,
          importedRows: importedCount,
          failedRows: rowErrors.length,
        },
      });

      return res.status(200).json({ job: updatedJob });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    return handleApiError(res, err);
  }
}
