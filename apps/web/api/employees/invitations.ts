import { randomBytes } from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { BulkInviteRequestSchema } from "@hr360/hr-core";
import {
  assertActiveTenant,
  assertHasAnyRole,
  authenticateRequest,
  getServiceSupabase,
  handleApiError,
  sha256Hex,
} from "../_lib/auth";
import { enqueueAndSendEmail } from "../_lib/email";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const supabase = getServiceSupabase();
    const auth = await authenticateRequest(req, supabase);
    assertHasAnyRole(auth, ["hr_manager"]);

    if (req.method === "GET") {
      if (!auth.tenantId) {
        return res.status(200).json({ employees: [], v2MigrationPending: true });
      }
      const tenantId = assertActiveTenant(auth);
      const [empRes, invRes] = await Promise.all([
        supabase
          .from("employees")
          .select(
            "id, employee_code, full_name, full_name_ar, work_email, personal_email, account_status, user_id, preferred_language"
          )
          .eq("tenant_id", tenantId)
          .order("full_name"),
        supabase
          .from("invitations")
          .select("id, employee_id, email, status, expires_at, last_error, created_at, updated_at")
          .eq("tenant_id", tenantId)
          .order("created_at", { ascending: false }),
      ]);

      const latestByEmp = new Map<string, Record<string, unknown>>();
      for (const inv of invRes.data ?? []) {
        const empId = (inv as { employee_id?: string | null }).employee_id;
        if (empId && !latestByEmp.has(empId)) {
          latestByEmp.set(empId, inv as Record<string, unknown>);
        }
      }

      const items = (empRes.data ?? []).map((e) => {
        const emp = e as {
          id: string;
          employee_code: string;
          full_name: string;
          full_name_ar?: string | null;
          work_email?: string | null;
          personal_email?: string | null;
          account_status?: string | null;
          user_id?: string | null;
          preferred_language?: string | null;
        };
        const latest = latestByEmp.get(emp.id);
        return {
          ...emp,
          targetEmail: emp.work_email || emp.personal_email || null,
          invitationStatus:
            emp.account_status === "active"
              ? "activated"
              : (latest?.status as string | undefined) ?? "not_invited",
          lastInvitationAt: (latest?.created_at as string | undefined) ?? null,
          lastError: (latest?.last_error as string | undefined) ?? null,
        };
      });

      return res.status(200).json({ employees: items });
    }

    if (req.method === "POST") {
      const tenantId = assertActiveTenant(auth);
      const parsed = BulkInviteRequestSchema.safeParse(req.body);
      if (!parsed.success) {
        return res
          .status(400)
          .json({ error: "Invalid invitation payload", details: parsed.error.flatten() });
      }

      const { employeeIds, resend } = parsed.data;
      const { data: selectedEmps, error: empErr } = await supabase
        .from("employees")
        .select("id, tenant_id, full_name, work_email, personal_email, account_status, preferred_language")
        .in("id", employeeIds);

      if (empErr) {
        return res.status(500).json({ error: empErr.message });
      }

      const rows = (selectedEmps ?? []) as Array<{
        id: string;
        tenant_id: string;
        full_name: string;
        work_email: string | null;
        personal_email: string | null;
        account_status: string | null;
        preferred_language: "en" | "ar" | null;
      }>;

      // Cross-tenant security check: reject if any requested employee belongs to another tenant
      if (rows.some((r) => r.tenant_id !== tenantId) || rows.length !== employeeIds.length) {
        return res.status(403).json({
          error: "One or more selected employees are outside your company workspace.",
        });
      }

      const appBaseUrl = process.env.PUBLIC_HR360_URL ?? "https://hr360-ten.vercel.app";
      const results: Array<{ employeeId: string; status: string; error?: string }> = [];

      for (const emp of rows) {
        const targetEmail = emp.work_email || emp.personal_email;
        if (!targetEmail) {
          results.push({ employeeId: emp.id, status: "skipped", error: "Missing email" });
          continue;
        }
        if (emp.account_status === "active") {
          results.push({ employeeId: emp.id, status: "skipped", error: "Already active" });
          continue;
        }

        // Revoke any prior pending invitations for this employee
        await supabase
          .from("invitations")
          .update({ status: "revoked", revoked_at: new Date().toISOString() })
          .eq("tenant_id", tenantId)
          .eq("employee_id", emp.id)
          .in("status", ["pending", "queued", "sending", "failed"]);

        const rawToken = randomBytes(24).toString("hex");
        const tokenHash = sha256Hex(rawToken);
        const expiresAt = new Date(Date.now() + 72 * 3600 * 1000).toISOString();

        const { data: invRow, error: invErr } = await supabase
          .from("invitations")
          .insert({
            tenant_id: tenantId,
            employee_id: emp.id,
            email: targetEmail,
            full_name: emp.full_name,
            role_name: "employee",
            token_hash: tokenHash,
            status: "queued",
            expires_at: expiresAt,
            invited_by: auth.userId,
          })
          .select("id")
          .single();

        if (invErr || !invRow) {
          results.push({
            employeeId: emp.id,
            status: "failed",
            error: invErr?.message ?? "Failed to create invitation",
          });
          continue;
        }

        const invId = (invRow as { id: string }).id;
        // Individual personalized invitation — never shared To/CC/BCC
        const mailResult = await enqueueAndSendEmail(supabase, {
          tenantId,
          recipientEmail: targetEmail,
          recipientName: emp.full_name,
          templateId: resend ? "invitation_reminder" : "employee_invitation",
          locale: emp.preferred_language === "ar" ? "ar" : "en",
          relatedResource: `invitation:${invId}`,
          idempotencyKey: `${tenantId}:inv:${invId}`,
          variables: {
            actionUrl: `${appBaseUrl}/?invite=${rawToken}`,
          },
        });

        await supabase
          .from("invitations")
          .update({
            status: mailResult.status,
            last_error: mailResult.error ?? null,
            updated_at: new Date().toISOString(),
          })
          .eq("id", invId);

        await supabase
          .from("employees")
          .update({ account_status: "pending_invitation" })
          .eq("id", emp.id)
          .eq("tenant_id", tenantId);

        results.push({
          employeeId: emp.id,
          status: mailResult.status,
          error: mailResult.error,
        });
      }

      await supabase.from("audit_logs").insert({
        tenant_id: tenantId,
        actor_user_id: auth.userId,
        action: "employees.bulk_invited",
        resource_type: "invitations",
        metadata: { count: rows.length, sent: results.filter((r) => r.status !== "failed").length },
      });

      return res.status(200).json({ results });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    return handleApiError(res, err);
  }
}
