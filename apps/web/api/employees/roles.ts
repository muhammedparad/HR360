import type { VercelRequest, VercelResponse } from "@vercel/node";
import { AssignRoleSchema } from "@hr360/hr-core";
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

    const parsed = AssignRoleSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: "Validation failed", details: parsed.error.flatten() });
    }

    const { data: roleRow } = await supabase
      .from("roles")
      .select("id")
      .eq("name", parsed.data.roleName)
      .single();

    if (!roleRow) {
      return res.status(404).json({ error: "Role not found" });
    }

    if (auth.tenantId) {
      const { data: membership } = await supabase
        .from("tenant_memberships")
        .select("id")
        .eq("user_id", parsed.data.userId)
        .eq("tenant_id", auth.tenantId)
        .maybeSingle();

      if (!membership) {
        return res.status(403).json({ error: "User is not a member of this workspace" });
      }
    }

    let delQ = supabase.from("user_roles").delete().eq("user_id", parsed.data.userId);
    if (auth.tenantId) delQ = delQ.eq("tenant_id", auth.tenantId);
    await delQ;

    const { error } = await supabase.from("user_roles").insert({
      ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
      user_id: parsed.data.userId,
      role_id: roleRow.id,
      granted_by: auth.userId,
    });

    if (error) return res.status(400).json({ error: error.message });

    if (auth.tenantId) {
      await supabase
        .from("tenant_memberships")
        .update({ role_name: parsed.data.roleName })
        .eq("user_id", parsed.data.userId)
        .eq("tenant_id", auth.tenantId);
    }

    await supabase.from("audit_logs").insert({
      ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
      actor_user_id: auth.userId,
      action: "user_role.assigned",
      resource_type: "user_roles",
      resource_id: parsed.data.userId,
      metadata: { roleName: parsed.data.roleName },
    });

    return res.status(200).json({ assigned: true, roleName: parsed.data.roleName });
  } catch (err) {
    return handleApiError(res, err);
  }
}
