import { randomBytes } from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { ExchangeSupportAccessRequestSchema } from "@hr360/hr-core";
import {
  ApiError,
  getServiceSupabase,
  handleApiError,
  sha256Hex,
  verifyOperatorSignature,
} from "../_lib/auth";

/**
 * POST /api/support-access/exchange
 * Verifies the Digital Petti operator's email, grantId, and single-use token,
 * then issues a time-bound Supabase Auth session for support_user_id.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const parsed = ExchangeSupportAccessRequestSchema.safeParse(req.body);
    if (!parsed.success) {
      return res
        .status(400)
        .json({ error: "Validation failed", details: parsed.error.flatten() });
    }

    const supabase = getServiceSupabase();
    const { data: grant, error } = await supabase
      .from("support_access_grants")
      .select("*")
      .eq("id", parsed.data.grantId)
      .single();

    if (error || !grant) {
      throw new ApiError(401, "Invalid support grant");
    }

    if (grant.revoked_at) {
      throw new ApiError(403, "Support grant has been revoked");
    }
    if (grant.redeemed_at) {
      throw new ApiError(403, "Support token has already been redeemed");
    }
    if (new Date(grant.expires_at).getTime() <= Date.now()) {
      throw new ApiError(403, "Support grant has expired");
    }
    if (
      grant.operator_email?.toLowerCase() !==
      parsed.data.operatorEmail.toLowerCase()
    ) {
      throw new ApiError(403, "Operator email mismatch");
    }
    if (grant.verification_token_hash !== sha256Hex(parsed.data.oneTimeToken)) {
      throw new ApiError(403, "Invalid one-time verification token");
    }

    const signingSecret = process.env.CONTROL_PLANE_SUPPORT_SIGNING_SECRET;
    if (signingSecret) {
      const signatureHex = (req.body as { operatorSignature?: string })
        ?.operatorSignature;
      if (
        !signatureHex ||
        !verifyOperatorSignature({
          grantId: parsed.data.grantId,
          operatorEmail: parsed.data.operatorEmail,
          signatureHex,
          signingSecret,
        })
      ) {
        throw new ApiError(
          403,
          "Operator identity assertion failed cryptographic verification"
        );
      }
    }

    // Mark single-use token redeemed atomically before issuing session
    const { error: redeemErr } = await supabase
      .from("support_access_grants")
      .update({ redeemed_at: new Date().toISOString() })
      .eq("id", grant.id)
      .is("redeemed_at", null);

    if (redeemErr) {
      throw new ApiError(409, "Support grant already redeemed");
    }

    const ephemeralSecret = randomBytes(24).toString("hex");
    const loginEmail = `support+${grant.id.slice(0, 8)}@support.local`;

    await supabase.auth.admin.updateUserById(grant.support_user_id, {
      password: ephemeralSecret,
    });

    const { data: sessionData, error: signInErr } =
      await supabase.auth.signInWithPassword({
        email: loginEmail,
        password: ephemeralSecret,
      });

    if (signInErr || !sessionData.session) {
      throw new ApiError(500, "Failed to establish support session");
    }

    await supabase.from("audit_logs").insert({
      actor_user_id: grant.support_user_id,
      action: "support_access.redeemed",
      resource_type: "support_access_grants",
      resource_id: grant.id,
      metadata: { operatorEmail: parsed.data.operatorEmail },
    });

    return res.status(200).json({
      accessToken: sessionData.session.access_token,
      expiresAt: grant.expires_at,
      role: grant.permitted_role,
    });
  } catch (err) {
    return handleApiError(res, err);
  }
}
