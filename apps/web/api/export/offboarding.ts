import { createHash, randomUUID } from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { OffboardingManifestSchema } from "@hr360/hr-core";
import {
  assertHasAnyRole,
  authenticateRequest,
  getServiceSupabase,
  handleApiError,
} from "../_lib/auth";

function hashJson(data: unknown): { content: string; sha256: string; sizeBytes: number } {
  const content = JSON.stringify(data, null, 2);
  const sha256 = createHash("sha256").update(content, "utf8").digest("hex");
  return { content, sha256, sizeBytes: Buffer.byteLength(content, "utf8") };
}

/**
 * POST /api/export/offboarding
 * Produces a complete, verifiable export bundle with SHA-256 checksums
 * for every exported dataset and the overall manifest.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const supabase = getServiceSupabase();
    const auth = await authenticateRequest(req, supabase);
    assertHasAnyRole(auth, ["hr_manager"]);

    const exportId = randomUUID();
    const scopeTenant = <T,>(q: T): T =>
      auth.tenantId
        ? (q as unknown as { eq: (col: string, val: string) => T }).eq(
            "tenant_id",
            auth.tenantId
          )
        : q;
    const [settings, employees, attendance, leaveReq, audit] = await Promise.all([
      scopeTenant(supabase.from("company_settings").select("*")),
      scopeTenant(supabase.from("employees").select("*")),
      scopeTenant(supabase.from("attendance_records").select("*")),
      scopeTenant(supabase.from("leave_requests").select("*")),
      scopeTenant(supabase.from("audit_logs").select("*")),
    ]);

    const datasets = [
      { path: "data/company_settings.json", rows: settings.data ?? [] },
      { path: "data/employees.json", rows: employees.data ?? [] },
      { path: "data/attendance_records.json", rows: attendance.data ?? [] },
      { path: "data/leave_requests.json", rows: leaveReq.data ?? [] },
      { path: "data/audit_logs.json", rows: audit.data ?? [] },
    ];

    const files = datasets.map((d) => {
      const hashed = hashJson(d.rows);
      return {
        path: d.path,
        recordCount: d.rows.length,
        sizeBytes: hashed.sizeBytes,
        sha256: hashed.sha256,
      };
    });

    const companyCode =
      (settings.data?.[0] as { company_code?: string } | undefined)
        ?.company_code ?? "CLIENT";
    const archiveChecksumSha256 = createHash("sha256")
      .update(files.map((f) => `${f.path}:${f.sha256}`).join("\n"), "utf8")
      .digest("hex");

    const manifest = OffboardingManifestSchema.parse({
      exportId,
      companyCode,
      generatedAt: new Date().toISOString(),
      archiveChecksumSha256,
      files,
    });

    await supabase.from("audit_logs").insert({
      ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
      actor_user_id: auth.userId,
      action: "offboarding.exported",
      resource_type: "export",
      resource_id: exportId,
      metadata: { archiveChecksumSha256 },
    });

    return res.status(200).json({
      manifest,
      datasets: Object.fromEntries(datasets.map((d) => [d.path, d.rows])),
    });
  } catch (err) {
    return handleApiError(res, err);
  }
}
