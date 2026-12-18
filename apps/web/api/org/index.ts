import type { VercelRequest, VercelResponse } from "@vercel/node";
import {
  CreateBranchSchema,
  CreateDepartmentSchema,
  CreateDesignationSchema,
} from "@hr360/hr-core";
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
    assertHasAnyRole(auth, [
      "hr_manager",
      "line_manager",
      "employee",
    ]);

    if (req.method === "GET") {
      let branchesQ = supabase.from("branches").select("*").order("name");
      let deptsQ = supabase.from("departments").select("*").order("name");
      let desigQ = supabase.from("designations").select("*").order("title");
      if (auth.tenantId) {
        branchesQ = branchesQ.eq("tenant_id", auth.tenantId);
        deptsQ = deptsQ.eq("tenant_id", auth.tenantId);
        desigQ = desigQ.eq("tenant_id", auth.tenantId);
      }
      const [branches, departments, designations] = await Promise.all([
        branchesQ,
        deptsQ,
        desigQ,
      ]);
      return res.status(200).json({
        branches: branches.data ?? [],
        departments: departments.data ?? [],
        designations: designations.data ?? [],
      });
    }

    if (req.method === "POST") {
      assertHasAnyRole(auth, ["hr_manager"]);
      const kind = (req.body as { kind?: string })?.kind;

      if (kind === "branch") {
        const parsed = CreateBranchSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: parsed.error.flatten() });
        }
        const { data, error } = await supabase
          .from("branches")
          .insert({
            ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
            name: parsed.data.name,
            name_ar: parsed.data.nameAr ?? null,
            code: parsed.data.code ?? null,
            timezone: parsed.data.timezone,
          })
          .select("*")
          .single();
        if (error) return res.status(400).json({ error: error.message });
        return res.status(201).json({ item: data });
      }

      if (kind === "department") {
        const parsed = CreateDepartmentSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: parsed.error.flatten() });
        }
        const { data, error } = await supabase
          .from("departments")
          .insert({
            ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
            name: parsed.data.name,
            name_ar: parsed.data.nameAr ?? null,
            parent_id: parsed.data.parentId ?? null,
          })
          .select("*")
          .single();
        if (error) return res.status(400).json({ error: error.message });
        return res.status(201).json({ item: data });
      }

      if (kind === "designation") {
        const parsed = CreateDesignationSchema.safeParse(req.body);
        if (!parsed.success) {
          return res.status(400).json({ error: parsed.error.flatten() });
        }
        const { data, error } = await supabase
          .from("designations")
          .insert({
            ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
            title: parsed.data.title,
            title_ar: parsed.data.titleAr ?? null,
            level: parsed.data.level ?? null,
          })
          .select("*")
          .single();
        if (error) return res.status(400).json({ error: error.message });
        return res.status(201).json({ item: data });
      }

      return res
        .status(400)
        .json({ error: "Invalid org kind (branch | department | designation)" });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    return handleApiError(res, err);
  }
}
