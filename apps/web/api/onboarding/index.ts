import type { VercelRequest, VercelResponse } from "@vercel/node";
import { SetupWizardSaveSchema } from "@hr360/hr-core";
import {
  assertActiveTenant,
  assertHasAnyRole,
  authenticateRequest,
  getServiceSupabase,
  handleApiError,
} from "../_lib/auth";

export default async function handler(req: VercelRequest, res: VercelResponse) {
  try {
    const supabase = getServiceSupabase();
    const auth = await authenticateRequest(req, supabase);
    assertHasAnyRole(auth, ["hr_manager"]);

    if (req.method === "GET") {
      if (!auth.tenantId) {
        return res.status(200).json({
          tenant: null,
          setupCompleted: true,
          v2MigrationPending: true,
          progress: { current_step: 1, completed: true, step_data: {} },
          companySettings: null,
          departments: [],
          designations: [],
          leaveTypes: [],
          documentCategories: [],
        });
      }
      const tenantId = assertActiveTenant(auth);
      const [tenantRes, progressRes, settingsRes, deptRes, desigRes, leaveRes, docCatRes] =
        await Promise.all([
          supabase
            .from("tenants")
            .select("id, company_code, company_name, company_name_ar, setup_completed, workspace_status")
            .eq("id", tenantId)
            .maybeSingle(),
          supabase
            .from("setup_wizard_progress")
            .select("*")
            .eq("tenant_id", tenantId)
            .maybeSingle(),
          supabase
            .from("company_settings")
            .select("*")
            .eq("tenant_id", tenantId)
            .limit(1)
            .maybeSingle(),
          supabase
            .from("departments")
            .select("id, name, name_ar")
            .eq("tenant_id", tenantId)
            .order("name"),
          supabase
            .from("designations")
            .select("id, title, title_ar")
            .eq("tenant_id", tenantId)
            .order("title"),
          supabase
            .from("leave_types")
            .select("id, code, name, annual_allowance_days, is_paid")
            .eq("tenant_id", tenantId)
            .order("name"),
          supabase
            .from("document_categories")
            .select("id, code, name")
            .eq("tenant_id", tenantId)
            .order("name"),
        ]);

      return res.status(200).json({
        tenant: tenantRes.data ?? null,
        setupCompleted: Boolean(
          (tenantRes.data as { setup_completed?: boolean } | null)?.setup_completed ??
            (progressRes.data as { completed?: boolean } | null)?.completed
        ),
        progress: progressRes.data ?? {
          current_step: 1,
          completed: false,
          step_data: {},
        },
        companySettings: settingsRes.data ?? null,
        departments: deptRes.data ?? [],
        designations: desigRes.data ?? [],
        leaveTypes: leaveRes.data ?? [],
        documentCategories: docCatRes.data ?? [],
      });
    }

    if (req.method === "POST") {
      const tenantId = assertActiveTenant(auth);
      const parsed = SetupWizardSaveSchema.safeParse(req.body);
      if (!parsed.success) {
        return res
          .status(400)
          .json({ error: "Invalid wizard payload", details: parsed.error.flatten() });
      }

      const { currentStep, markComplete, stepData } = parsed.data;
      const nowIso = new Date().toISOString();

      await supabase.from("setup_wizard_progress").upsert({
        tenant_id: tenantId,
        current_step: currentStep,
        completed: markComplete,
        step_data: stepData,
        updated_by: auth.userId,
        updated_at: nowIso,
      });

      // Step 1: Persist Company Information
      const company = stepData.company as
        | {
            companyName?: string;
            companyNameAr?: string;
            country?: string;
            contactEmail?: string;
            contactPhone?: string;
            defaultCurrency?: string;
            defaultLanguage?: "en" | "ar";
            timezone?: string;
          }
        | undefined;
      if (company?.companyName) {
        await supabase
          .from("company_settings")
          .update({
            company_name: company.companyName,
            company_name_ar: company.companyNameAr ?? null,
            default_currency: company.defaultCurrency ?? "OMR",
            default_language: company.defaultLanguage ?? "en",
            timezone: company.timezone ?? "Asia/Muscat",
            updated_at: nowIso,
          })
          .eq("tenant_id", tenantId);

        await supabase
          .from("tenants")
          .update({
            company_name: company.companyName,
            company_name_ar: company.companyNameAr ?? null,
            country: company.country ?? "OM",
            workspace_status: markComplete ? "active" : "setup_in_progress",
            setup_completed: markComplete,
            setup_completed_at: markComplete ? nowIso : null,
            activated_at: markComplete ? nowIso : undefined,
            updated_at: nowIso,
          })
          .eq("id", tenantId);
      } else {
        await supabase
          .from("tenants")
          .update({
            workspace_status: markComplete ? "active" : "setup_in_progress",
            setup_completed: markComplete,
            setup_completed_at: markComplete ? nowIso : null,
            activated_at: markComplete ? nowIso : undefined,
            updated_at: nowIso,
          })
          .eq("id", tenantId);
      }

      // Step 2: Persist HR Manager Profile if linked employee exists
      const profile = stepData.hrProfile as
        | { fullName?: string; phone?: string; workEmail?: string }
        | undefined;
      if (auth.employeeId && profile?.fullName) {
        await supabase
          .from("employees")
          .update({
            full_name: profile.fullName,
            phone: profile.phone ?? undefined,
            work_email: profile.workEmail ?? undefined,
            updated_at: nowIso,
          })
          .eq("id", auth.employeeId)
          .eq("tenant_id", tenantId);
      }

      // Step 3: Add new departments/designations if provided
      const org = stepData.org as
        | { newDepartment?: string; newDesignation?: string }
        | undefined;
      if (org?.newDepartment?.trim()) {
        await supabase.from("departments").insert({
          tenant_id: tenantId,
          name: org.newDepartment.trim(),
        });
      }
      if (org?.newDesignation?.trim()) {
        await supabase.from("designations").insert({
          tenant_id: tenantId,
          title: org.newDesignation.trim(),
        });
      }

      if (markComplete) {
        await supabase.from("audit_logs").insert({
          tenant_id: tenantId,
          actor_user_id: auth.userId,
          action: "tenant.onboarding_completed",
          resource_type: "tenants",
          resource_id: tenantId,
          metadata: { completedAt: nowIso },
        });
      }

      return res.status(200).json({ saved: true, completed: markComplete });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    return handleApiError(res, err);
  }
}
