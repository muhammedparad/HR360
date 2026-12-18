import type { VercelRequest, VercelResponse } from "@vercel/node";
import { MarkNotificationReadSchema } from "@hr360/hr-core";
import {
  authenticateRequest,
  getServiceSupabase,
  handleApiError,
} from "../_lib/auth";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const supabase = getServiceSupabase();
    const auth = await authenticateRequest(req, supabase);

    if (req.method === "GET") {
      let query = supabase
        .from("notifications")
        .select("*")
        .eq("user_id", auth.userId)
        .order("created_at", { ascending: false })
        .limit(50);
      if (auth.tenantId) query = query.eq("tenant_id", auth.tenantId);

      const { data, error } = await query;

      if (error) return res.status(500).json({ error: error.message });
      return res.status(200).json({ notifications: data ?? [] });
    }

    if (req.method === "PATCH") {
      const parsed = MarkNotificationReadSchema.safeParse(req.body);
      if (!parsed.success) {
        return res.status(400).json({ error: parsed.error.flatten() });
      }
      let query = supabase
        .from("notifications")
        .update({ is_read: true })
        .eq("id", parsed.data.notificationId)
        .eq("user_id", auth.userId);
      if (auth.tenantId) query = query.eq("tenant_id", auth.tenantId);
      const { data, error } = await query.select("*").single();
      if (error) return res.status(400).json({ error: error.message });
      return res.status(200).json({ notification: data });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    return handleApiError(res, err);
  }
}
