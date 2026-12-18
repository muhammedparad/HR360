import { randomBytes, randomUUID } from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { GrantSupportAccessRequestSchema } from "@hr360/hr-core";
import {
  ApiError,
  assertHasAnyRole,
  authenticateRequest,
  getServiceSupabase,
  handleApiError,
  sha256Hex,
} from "../_lib/auth";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const supabase = getServiceSupabase();
    const auth = await authenticateRequest(req, supabase);
    assertHasAnyRole(auth, ["hr_manager"]);

    const parsed = GrantSupportAccessRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: "Validation failed", details: parsed.error.flatten() });
    }

    const grantId = randomUUID();
    const shortId = grantId.slice(0, 8);
    const loginEmail = `support+${shortId}@support.local`;
    const oneTimeToken = randomBytes(24).toString("hex");
    const expiresAt = new Date(
      Date.now() + parsed.data.durationHours * 3600 * 1000
    ).toISOString();

    const { data: createdUser, error: userErr } =
      await supabase.auth.admin.createUser({
        email: loginEmail,
        password: randomBytes(24).toString("hex"),
        email_confirm: true,
        user_metadata: {
          supportGrantId: grantId,
          operatorEmail: parsed.data.operatorEmail,
          expiresAt,
        },
      });

    if (userErr || !createdUser.user) {
      throw new ApiError(
        500,
        userErr?.message ?? "Failed to create ephemeral support account"
      );
    }

    const supportUserId = createdUser.user.id;
    const { data: roleRow } = await supabase
      .from("roles")
      .select("id")
      .eq("name", "support_observer")
      .single();

    if (roleRow) {
      await supabase.from("user_roles").insert({
        user_id: supportUserId,
        role_id: roleRow.id,
        granted_by: auth.userId,
        expires_at: expiresAt,
      });
    }
    if (auth.tenantId) {
      await supabase.from("tenant_memberships").insert({
        tenant_id: auth.tenantId,
        user_id: supportUserId,
        role_name: "support_observer",
        membership_status: "active",
        granted_by: auth.userId,
        expires_at: expiresAt,
      });
    }

    const { error: grantErr } = await supabase
      .from("support_access_grants")
      .insert({
        ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
        id: grantId,
        granted_by: auth.userId,
        support_user_id: supportUserId,
        operator_email: parsed.data.operatorEmail,
        verification_token_hash: sha256Hex(oneTimeToken),
        permitted_role: "support_observer",
        reason: parsed.data.reason,
        expires_at: expiresAt,
      });

    if (grantErr) {
      await supabase.auth.admin.deleteUser(supportUserId);
      throw new ApiError(500, grantErr.message);
    }

    await supabase.from("audit_logs").insert({
      ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
      actor_user_id: auth.userId,
      action: "support_access.granted",
      resource_type: "support_access_grants",
      resource_id: grantId,
      metadata: {
        operatorEmail: parsed.data.operatorEmail,
        expiresAt,
      },
    });

    return res.status(201).json({
      grantId,
      supportUserId,
      loginEmail,
      oneTimeToken,
      expiresAt,
    });
  } catch (err) {
    return handleApiError(res, err);
  }
}
