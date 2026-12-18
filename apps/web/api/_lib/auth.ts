import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import type { ClientRole } from "@hr360/hr-core";

export interface AuthContext {
  userId: string;
  email: string | null;
  roles: ClientRole[];
  employeeId: string | null;
}

export class ApiError extends Error {
  constructor(
    public readonly statusCode: number,
    message: string,
    public readonly details?: unknown
  ) {
    super(message);
  }
}

export function sha256Hex(value: string): string {
  return createHash("sha256").update(value, "utf8").digest("hex");
}

/**
 * Verifies an HMAC-SHA256 operator identity assertion signed by the Digital Petti
 * Control Plane / support operator key, proving operator identity beyond the one-time token.
 */
export function verifyOperatorSignature(params: {
  grantId: string;
  operatorEmail: string;
  signatureHex: string;
  signingSecret: string;
}): boolean {
  const expected = createHmac("sha256", params.signingSecret)
    .update(`${params.grantId}:${params.operatorEmail.toLowerCase()}`, "utf8")
    .digest("hex");
  const a = Buffer.from(expected, "hex");
  const b = Buffer.from(params.signatureHex, "hex");
  if (a.length !== b.length) return false;
  return timingSafeEqual(a, b);
}

export function getServiceSupabase(): SupabaseClient {
  const url = process.env.SUPABASE_URL;
  const serviceKey = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !serviceKey) {
    throw new ApiError(500, "Server Supabase configuration is missing");
  }
  return createClient(url, serviceKey, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
}

export function extractBearerToken(req: VercelRequest): string | null {
  const header = req.headers.authorization;
  if (!header || !header.startsWith("Bearer ")) return null;
  const token = header.slice("Bearer ".length).trim();
  return token.length > 0 ? token : null;
}

export async function authenticateRequest(
  req: VercelRequest,
  supabase: SupabaseClient = getServiceSupabase()
): Promise<AuthContext> {
  const token = extractBearerToken(req);
  if (!token) {
    throw new ApiError(401, "Missing Bearer authorization token");
  }

  const { data: userResult, error: authError } =
    await supabase.auth.getUser(token);
  if (authError || !userResult.user) {
    throw new ApiError(401, "Invalid or expired session token");
  }

  const userId = userResult.user.id;
  const nowIso = new Date().toISOString();

  const { data: roleRows, error: roleError } = await supabase
    .from("user_roles")
    .select("expires_at, roles(name)")
    .eq("user_id", userId);

  if (roleError) {
    throw new ApiError(500, "Failed to load user roles");
  }

  const roles: ClientRole[] = [];
  for (const row of roleRows ?? []) {
    const typedRow = row as unknown as {
      expires_at: string | null;
      roles: { name: ClientRole } | { name: ClientRole }[] | null;
    };
    if (typedRow.expires_at && typedRow.expires_at <= nowIso) continue;
    const roleObj = Array.isArray(typedRow.roles)
      ? typedRow.roles[0]
      : typedRow.roles;
    if (roleObj?.name) {
      roles.push(roleObj.name);
    }
  }

  const { data: emp } = await supabase
    .from("employees")
    .select("id")
    .eq("user_id", userId)
    .maybeSingle();

  return {
    userId,
    email: userResult.user.email ?? null,
    roles,
    employeeId: (emp as { id: string } | null)?.id ?? null,
  };
}

export function assertHasAnyRole(
  auth: AuthContext,
  allowed: ClientRole[]
): void {
  const ok = auth.roles.some((r) => allowed.includes(r));
  if (!ok) {
    throw new ApiError(403, "Insufficient permissions for this operation");
  }
}

export function handleApiError(res: VercelResponse, err: unknown) {
  if (err instanceof ApiError) {
    return res
      .status(err.statusCode)
      .json({ error: err.message, details: err.details });
  }
  return res.status(500).json({ error: "Internal server error" });
}
