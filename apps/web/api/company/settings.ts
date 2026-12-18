import type { VercelRequest, VercelResponse } from "@vercel/node";
import { CompanySettingsUpdateSchema, getCurrencyConfig } from "@hr360/hr-core";
import {
  assertHasAnyRole,
  authenticateRequest,
  getServiceSupabase,
  handleApiError,
} from "../_lib/auth";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const supabase = getServiceSupabase();
    const auth = await authenticateRequest(req, supabase);

    if (req.method === "GET") {
      let settingsQuery = supabase.from("company_settings").select("*");
      if (auth.tenantId) settingsQuery = settingsQuery.eq("tenant_id", auth.tenantId);
      const { data, error } = await settingsQuery.limit(1).maybeSingle();
      if (error) return res.status(500).json({ error: error.message });

      let historyQuery = supabase
        .from("company_settings_history")
        .select("id, changed_by, change_reason, created_at")
        .order("created_at", { ascending: false })
        .limit(10);
      let payrollCountQuery = supabase
        .from("payroll_records")
        .select("id", { count: "exact", head: true });
      let structCountQuery = supabase
        .from("salary_structures")
        .select("id", { count: "exact", head: true });
      if (auth.tenantId) {
        historyQuery = historyQuery.eq("tenant_id", auth.tenantId);
        payrollCountQuery = payrollCountQuery.eq("tenant_id", auth.tenantId);
        structCountQuery = structCountQuery.eq("tenant_id", auth.tenantId);
      }

      const [{ data: history }, { count: payrollCount }, { count: structCount }] =
        await Promise.all([historyQuery, payrollCountQuery, structCountQuery]);

      return res.status(200).json({
        settings: data,
        history: history ?? [],
        hasFinancialRecords: (payrollCount ?? 0) + (structCount ?? 0) > 0,
      });
    }

    if (req.method === "PATCH") {
      assertHasAnyRole(auth, ["hr_manager"]);
      const parsed = CompanySettingsUpdateSchema.safeParse(req.body);
      if (!parsed.success) {
        return res
          .status(400)
          .json({ error: "Validation failed", details: parsed.error.flatten() });
      }

      const input = parsed.data;
      const currencyCfg = getCurrencyConfig(input.defaultCurrency);
      let existingQuery = supabase
        .from("company_settings")
        .select("id, payroll_settings");
      if (auth.tenantId) existingQuery = existingQuery.eq("tenant_id", auth.tenantId);
      const { data: existing } = await existingQuery.limit(1).maybeSingle();

      if (!existing) {
        return res.status(404).json({ error: "company_settings not initialized" });
      }

      const nextPayrollSettings = {
        ...((existing.payroll_settings as Record<string, unknown> | null) ?? {
          frequency: "monthly",
          requireApprovalBeforeLock: true,
          autoPublishPayslips: false,
        }),
        currency: currencyCfg.code,
      };

      const { data: updated, error: updateError } = await supabase
        .from("company_settings")
        .update({
          company_name: input.companyName,
          company_name_ar: input.companyNameAr ?? null,
          branding: input.branding,
          languages: input.languages,
          default_language: input.defaultLanguage,
          default_currency: currencyCfg.code,
          currency_symbol: currencyCfg.symbol,
          currency_decimal_places: currencyCfg.decimalPlaces,
          payroll_settings: nextPayrollSettings,
          modules: input.modules,
          telemetry_opt_in: input.telemetryOptIn,
          updated_by: auth.userId,
          updated_at: new Date().toISOString(),
        })
        .eq("id", existing.id)
        .select("*")
        .single();

      if (updateError) {
        return res.status(500).json({ error: updateError.message });
      }

      await supabase.from("audit_logs").insert({
        ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
        actor_user_id: auth.userId,
        action: "company_settings.updated",
        resource_type: "company_settings",
        resource_id: existing.id,
        metadata: { reason: input.changeReason },
      });

      return res.status(200).json({ settings: updated });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    return handleApiError(res, err);
  }
}
