import { timingSafeEqual } from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getServiceSupabase } from "../_lib/auth";

/**
 * POST /api/webhooks/brevo
 * Processes Brevo transactional email delivery events (delivered, hard_bounce, soft_bounce, error).
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const webhookSecret = process.env.BREVO_WEBHOOK_SECRET?.trim();
  const isProd = process.env.NODE_ENV === "production" || process.env.VERCEL_ENV === "production";
  if (isProd && !webhookSecret) {
    return res.status(503).json({ error: "Webhook secret is not configured" });
  }
  if (webhookSecret) {
    const provided = String(req.headers["x-brevo-secret"] ?? "");
    const a = Buffer.from(webhookSecret, "utf8");
    const b = Buffer.from(provided, "utf8");
    if (a.length !== b.length || !timingSafeEqual(a, b)) {
      return res.status(401).json({ error: "Invalid webhook signature" });
    }
  }

  const body = (req.body ?? {}) as {
    event?: string;
    "message-id"?: string;
    messageId?: string;
    reason?: string;
  };
  const messageId = body["message-id"] ?? body.messageId;
  if (!messageId || !body.event) {
    return res.status(400).json({ error: "Missing messageId or event" });
  }

  const eventName = body.event.toLowerCase();
  const nextStatus =
    eventName === "delivered"
      ? "delivered"
      : eventName.includes("bounce") || eventName === "blocked" || eventName === "spam"
        ? "bounced"
        : eventName === "error" || eventName === "invalid_email"
          ? "failed"
          : null;

  if (!nextStatus) {
    return res.status(200).json({ ignored: true });
  }

  const supabase = getServiceSupabase();
  const { data: job } = await supabase
    .from("email_jobs")
    .select("id, related_resource")
    .eq("provider_message_id", messageId)
    .maybeSingle();

  if (job) {
    const jobId = (job as { id: string }).id;
    await supabase
      .from("email_jobs")
      .update({
        status: nextStatus,
        last_error: body.reason ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", jobId);

    const related = (job as { related_resource?: string | null }).related_resource;
    if (related?.startsWith("invitation:")) {
      const invId = related.slice("invitation:".length);
      await supabase
        .from("invitations")
        .update({
          status: nextStatus,
          last_error: body.reason ?? null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", invId)
        .neq("status", "activated");
    }
  }

  return res.status(200).json({ processed: true, status: nextStatus });
}
