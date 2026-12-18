import { createHash, createHmac, timingSafeEqual } from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import {
  resolveDeploymentMode,
  type ClientRole,
  type DeploymentModel,
  type TenantStatus,
} from "@hr360/hr-core";

export interface AuthContext {
  userId: string;
  email: string | null;
  roles: ClientRole[];
  employeeId: string | null;
  tenantId: string | null;
  tenantStatus: TenantStatus;
  deploymentModel: DeploymentModel;
  setupCompleted: boolean;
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

const ACTIVE_TENANT_STATUSES = new Set<TenantStatus>([
  "pending_hr_activation",
  "setup_in_progress",
  "active",
]);

export function assertActiveTenant(auth: AuthContext): string {
  if (!auth.tenantId) {
    throw new ApiError(403, "No active company workspace membership found");
  }
  if (!ACTIVE_TENANT_STATUSES.has(auth.tenantStatus)) {
    throw new ApiError(
      403,
      `Workspace is currently ${auth.tenantStatus.replace(/_/g, " ")}`
    );
  }
  return auth.tenantId;
}

export function assertSameTenant(
  auth: AuthContext,
  resourceTenantId: string | null | undefined
): void {
  const tenantId = assertActiveTenant(auth);
  if (!resourceTenantId || resourceTenantId !== tenantId) {
    throw new ApiError(403, "Cross-tenant access denied");
  }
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
  const deploymentModel = resolveDeploymentMode(process.env.DEPLOYMENT_MODE);

  // 1. Resolve trusted tenant membership (never trust client-supplied tenantId)
  let tenantId: string | null = process.env.TENANT_ID ?? null;
  let tenantStatus: TenantStatus = "active";
  let setupCompleted = true;
  const roles: ClientRole[] = [];

  const { data: membershipRows, error: membershipErr } = await supabase
    .from("tenant_memberships")
    .select(
      "tenant_id, role_name, membership_status, expires_at, tenants(id, workspace_status, deployment_model, setup_completed)"
    )
    .eq("user_id", userId)
    .eq("membership_status", "active");

  if (!membershipErr && membershipRows && membershipRows.length > 0) {
    for (const row of membershipRows) {
      const m = row as unknown as {
        tenant_id: string;
        role_name: ClientRole;
        expires_at: string | null;
        tenants:
          | {
              id: string;
              workspace_status: TenantStatus;
              deployment_model: DeploymentModel;
              setup_completed: boolean;
            }
          | Array<{
              id: string;
              workspace_status: TenantStatus;
              deployment_model: DeploymentModel;
              setup_completed: boolean;
            }>
          | null;
      };
      if (m.expires_at && m.expires_at <= nowIso) continue;
      if (!tenantId) tenantId = m.tenant_id;
      if (m.tenant_id === tenantId) {
        const tenantObj = Array.isArray(m.tenants) ? m.tenants[0] : m.tenants;
        if (tenantObj) {
          tenantStatus = tenantObj.workspace_status;
          setupCompleted = Boolean(tenantObj.setup_completed);
        }
        if (m.role_name && !roles.includes(m.role_name)) {
          roles.push(m.role_name);
        }
      }
    }
  }

  // 2. Also check user_roles (V1.0 compatibility & multi-role support within same tenant)
  const roleQuery = supabase
    .from("user_roles")
    .select("expires_at, roles(name)")
    .eq("user_id", userId);
  const { data: roleRows, error: roleError } = await roleQuery;

  if (roleError && roles.length === 0) {
    throw new ApiError(500, "Failed to load user roles");
  }

  for (const row of roleRows ?? []) {
    const typedRow = row as unknown as {
      expires_at: string | null;
      roles: { name: ClientRole } | { name: ClientRole }[] | null;
    };
    if (typedRow.expires_at && typedRow.expires_at <= nowIso) continue;
    const roleObj = Array.isArray(typedRow.roles)
      ? typedRow.roles[0]
      : typedRow.roles;
    if (roleObj?.name && !roles.includes(roleObj.name)) {
      roles.push(roleObj.name);
    }
  }

  // 3. Fallback tenant resolution from employees / company_settings if V2 migration hasn't been applied yet
  let empQuery = supabase
    .from("employees")
    .select("id, tenant_id")
    .eq("user_id", userId);
  if (tenantId) {
    empQuery = empQuery.eq("tenant_id", tenantId);
  }
  const { data: emp } = await empQuery.maybeSingle();
  const empRow = emp as { id?: string; tenant_id?: string | null } | null;
  if (!tenantId && empRow?.tenant_id) {
    tenantId = empRow.tenant_id;
  }

  const auth: AuthContext = {
    userId,
    email: userResult.user.email ?? null,
    roles,
    employeeId: empRow?.id ?? null,
    tenantId,
    tenantStatus,
    deploymentModel,
    setupCompleted,
  };

  if (tenantId && !ACTIVE_TENANT_STATUSES.has(tenantStatus)) {
    throw new ApiError(
      403,
      `Workspace is currently ${tenantStatus.replace(/_/g, " ")}`
    );
  }

  return auth;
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
