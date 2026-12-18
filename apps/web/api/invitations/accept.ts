import type { VercelRequest, VercelResponse } from "@vercel/node";
import { getServiceSupabase, handleApiError, sha256Hex } from "../_lib/auth";

/**
 * POST /api/invitations/accept
 * Validates a single-use invitation token, sets the user's password in Supabase Auth,
 * links tenant_memberships + employees, and marks the invitation activated.
 */
export default async function handler(req: VercelRequest, res: VercelResponse) {
  if (req.method !== "POST") {
    return res.status(405).json({ error: "Method not allowed" });
  }
  try {
    const body = (req.body ?? {}) as { token?: unknown; password?: unknown };
    const token = typeof body.token === "string" ? body.token.trim() : "";
    const password = typeof body.password === "string" ? body.password : "";
    if (token.length < 16 || token.length > 256 || password.length < 8 || password.length > 128) {
      return res.status(400).json({
        error: "Please provide a valid invitation token and a password of at least 8 characters.",
      });
    }

    const supabase = getServiceSupabase();
    const tokenHash = sha256Hex(token);

    const { data: inv, error: invErr } = await supabase
      .from("invitations")
      .select("id, tenant_id, employee_id, email, full_name, role_name, status, expires_at, revoked_at")
      .eq("token_hash", tokenHash)
      .maybeSingle();

    if (invErr || !inv) {
      return res.status(404).json({ error: "Invalid or unknown invitation link." });
    }

    const row = inv as {
      id: string;
      tenant_id: string;
      employee_id: string | null;
      email: string;
      full_name: string;
      role_name: "hr_manager" | "line_manager" | "employee";
      status: string;
      expires_at: string;
      revoked_at: string | null;
    };

    if (row.revoked_at || row.status === "revoked") {
      return res.status(403).json({ error: "This invitation has been revoked." });
    }
    if (row.status === "activated") {
      return res.status(409).json({ error: "This invitation has already been activated. Please sign in." });
    }
    if (new Date(row.expires_at).getTime() <= Date.now()) {
      await supabase
        .from("invitations")
        .update({ status: "expired", updated_at: new Date().toISOString() })
        .eq("id", row.id);
      return res.status(403).json({ error: "This invitation link has expired. Ask your HR Manager to resend it." });
    }

    let userId: string | null = null;
    if (row.employee_id) {
      const { data: emp } = await supabase
        .from("employees")
        .select("user_id")
        .eq("id", row.employee_id)
        .eq("tenant_id", row.tenant_id)
        .maybeSingle();
      userId = (emp as { user_id?: string | null } | null)?.user_id ?? null;
    }

    if (userId) {
      const { error: updErr } = await supabase.auth.admin.updateUserById(userId, {
        password,
        email_confirm: true,
      });
      if (updErr) {
        return res.status(400).json({ error: updErr.message });
      }
    } else {
      const { data: created, error: createErr } = await supabase.auth.admin.createUser({
        email: row.email,
        password,
        email_confirm: true,
        user_metadata: { full_name: row.full_name },
      });
      if (createErr || !created.user) {
        return res.status(400).json({
          error: createErr?.message ?? "Could not activate account for this email.",
        });
      }
      userId = created.user.id;
    }

    const nowIso = new Date().toISOString();

    await supabase.from("tenant_memberships").upsert(
      {
        user_id: userId,
        tenant_id: row.tenant_id,
        role_name: row.role_name,
        membership_status: "active",
      },
      { onConflict: "user_id,tenant_id" }
    );

    const { data: roleRow } = await supabase
      .from("roles")
      .select("id")
      .eq("name", row.role_name)
      .maybeSingle();

    if (roleRow) {
      await supabase.from("user_roles").upsert(
        {
          tenant_id: row.tenant_id,
          user_id: userId,
          role_id: (roleRow as { id: string }).id,
        },
        { onConflict: "user_id,role_id" }
      );
    }

    if (row.employee_id) {
      await supabase
        .from("employees")
        .update({
          user_id: userId,
          account_status: "active",
          updated_at: nowIso,
        })
        .eq("id", row.employee_id)
        .eq("tenant_id", row.tenant_id);
    }

    await supabase
      .from("invitations")
      .update({
        status: "activated",
        accepted_at: nowIso,
        updated_at: nowIso,
      })
      .eq("id", row.id);

    await supabase.from("audit_logs").insert({
      tenant_id: row.tenant_id,
      actor_user_id: userId,
      action: "invitation.accepted",
      resource_type: "invitations",
      resource_id: row.id,
      metadata: { roleName: row.role_name },
    });

    return res.status(200).json({ activated: true, email: row.email });
  } catch (err) {
    return handleApiError(res, err);
  }
}
