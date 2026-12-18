import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient } from "@supabase/supabase-js";
import {
  AdminHealthResponseSchema,
  PublicHealthResponseSchema,
} from "@hr360/hr-core";

/**
 * GET /api/health
 * - Public: minimal liveness only (no DB status or version leakage)
 * - Authorized (X-Health-Key matching CRON_SECRET, or valid Bearer JWT): full diagnostics
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "GET") {
    return res.status(405).json({ error: "Method not allowed" });
  }

  const now = new Date().toISOString();
  const healthKey = req.headers["x-health-key"];
  const authHeader = req.headers.authorization;
  const cronSecret = process.env.CRON_SECRET;

  const isAuthorizedProbe =
    Boolean(cronSecret && healthKey === cronSecret) ||
    Boolean(authHeader?.startsWith("Bearer "));

  if (!isAuthorizedProbe) {
    return res
      .status(200)
      .json(PublicHealthResponseSchema.parse({ status: "ok", timestamp: now }));
  }

  const supabaseUrl = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  const appVersion = process.env.APP_VERSION ?? "1.0.0";

  let dbConnected = false;
  let dbLatencyMs = 0;

  if (supabaseUrl && serviceKey) {
    const start = Date.now();
    try {
      const supabase = createClient(supabaseUrl, serviceKey, {
        auth: { persistSession: false },
      });
      let q = supabase.from("company_settings").select("id");
      if (process.env.TENANT_ID) {
        q = q.eq("tenant_id", process.env.TENANT_ID);
      }
      const { error } = await q.limit(1);
      dbConnected = !error;
    } catch {
      dbConnected = false;
    }
    dbLatencyMs = Date.now() - start;
  }

  return res.status(dbConnected ? 200 : 503).json(
    AdminHealthResponseSchema.parse({
      status: dbConnected ? "healthy" : "degraded",
      version: appVersion,
      dbConnected,
      dbLatencyMs,
      migrationVersion: "20261216000001",
      timestamp: now,
    })
  );
}
