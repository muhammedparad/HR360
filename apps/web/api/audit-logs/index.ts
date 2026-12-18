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
    assertHasAnyRole(auth, ["hr_manager", "support_observer"]);

    let query = supabase
      .from("audit_logs")
      .select("id, actor_user_id, action, resource_type, resource_id, metadata, created_at")
      .order("created_at", { ascending: false })
      .limit(100);
    if (auth.tenantId) query = query.eq("tenant_id", auth.tenantId);

    const { data, error } = await query;

    if (error) return res.status(500).json({ error: error.message });
    return res.status(200).json({ logs: data ?? [] });
  } catch (err) {
    return handleApiError(res, err);
  }
}
