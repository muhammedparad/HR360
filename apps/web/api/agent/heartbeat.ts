import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";
import { sendControlPlaneHeartbeat } from "@hr360/monitoring";

/**
 * POST /api/agent/heartbeat
 * Optional, non-blocking sync to Digital Petti Control Plane.
 * Never blocks or degrades HR360 if Control Plane is offline.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const cronSecret = process.env.CRON_SECRET;
  const authHeader = req.headers.authorization;
  if (!cronSecret || authHeader !== `Bearer ${cronSecret}`) {
    return res.status(401).json({ error: "Unauthorized" });
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  let telemetryOptIn = false;
  let dbConnected = false;
  const start = Date.now();

  if (supabaseUrl && serviceKey) {
    const supabase = createClient(supabaseUrl, serviceKey, {
      auth: { persistSession: false },
    });
    let q = supabase.from("company_settings").select("telemetry_opt_in");
    if (process.env.TENANT_ID) {
      q = q.eq("tenant_id", process.env.TENANT_ID);
    }
    const { data, error } = await q.limit(1).maybeSingle();

    dbConnected = !error;
    telemetryOptIn = Boolean(data?.telemetry_opt_in);
  }

  const result = await sendControlPlaneHeartbeat({
    controlPlaneUrl: process.env.CONTROL_PLANE_URL,
    installationId: process.env.CONTROL_PLANE_INSTALLATION_ID,
    installationToken: process.env.CONTROL_PLANE_INSTALLATION_TOKEN,
    telemetryOptIn,
    payload: {
      appVersion: process.env.APP_VERSION ?? "1.0.0",
      status: dbConnected ? "healthy" : "degraded",
      dbConnected,
      responseTimeMs: Date.now() - start,
    },
  });

  return res.status(200).json(result);
}
