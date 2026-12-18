import type { VercelRequest, VercelResponse } from "@vercel/node";
import { RevokeSupportAccessRequestSchema } from "@hr360/hr-core";
import {
  assertHasAnyRole,
  authenticateRequest,
  getServiceSupabase,
  handleApiError,
} from "../_lib/auth";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const supabase = getServiceSupabase();
    const auth = await authenticateRequest(req, supabase);
    assertHasAnyRole(auth, ["hr_manager"]);

    const parsed = RevokeSupportAccessRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: "Validation failed", details: parsed.error.flatten() });
    }

    const revokedAt = new Date().toISOString();
    let revokeQ = supabase
      .from("support_access_grants")
      .update({ revoked_at: revokedAt })
      .eq("id", parsed.data.grantId);
    if (auth.tenantId) revokeQ = revokeQ.eq("tenant_id", auth.tenantId);
    const { data: grant, error } = await revokeQ
      .select("id, support_user_id")
      .single();

    if (error || !grant) {
      return res.status(404).json({ error: "Support grant not found" });
    }

    if (grant.support_user_id) {
      await supabase.auth.admin.updateUserById(grant.support_user_id, {
        ban_duration: "876000h",
      });
      await supabase.auth.admin.deleteUser(grant.support_user_id);
    }

    await supabase.from("audit_logs").insert({
      ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
      actor_user_id: auth.userId,
      action: "support_access.revoked",
      resource_type: "support_access_grants",
      resource_id: grant.id,
    });

    return res.status(200).json({ revoked: true, revokedAt });
  } catch (err) {
    return handleApiError(res, err);
  }
}
