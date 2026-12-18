import { randomUUID } from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { CreateDocumentSchema } from "@hr360/hr-core";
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

    const isHr =
      auth.roles.includes("hr_manager") ||
      auth.roles.includes("hr_manager");

    if (req.method === "GET") {
      const signedUrlFor =
        typeof req.query.signedUrlFor === "string"
          ? req.query.signedUrlFor
          : null;

      if (signedUrlFor) {
        const { data: doc } = await supabase
          .from("employee_documents")
          .select("id, tenant_id, employee_id, storage_path")
          .eq("id", signedUrlFor)
          .single();

        if (!doc) {
          return res.status(404).json({ error: "Document not found" });
        }
        if (auth.tenantId && doc.tenant_id && doc.tenant_id !== auth.tenantId) {
          return res.status(403).json({ error: "Forbidden" });
        }
        if (!isHr && doc.employee_id !== auth.employeeId) {
          return res.status(403).json({ error: "Forbidden" });
        }

        const { data: signed, error: signErr } = await supabase.storage
          .from("hr-documents")
          .createSignedUrl(doc.storage_path, 120);

        if (signErr || !signed) {
          return res
            .status(500)
            .json({ error: signErr?.message ?? "Failed to sign URL" });
        }
        return res
          .status(200)
          .json({ signedUrl: signed.signedUrl, expiresInSeconds: 120 });
      }

      let docQuery = supabase
        .from("employee_documents")
        .select(
          "id, employee_id, title, document_number, storage_path, issue_date, expiry_date, status, created_at, document_categories(name, name_ar), employees(full_name, employee_code)"
        )
        .order("created_at", { ascending: false });

      if (auth.tenantId) {
        docQuery = docQuery.eq("tenant_id", auth.tenantId);
      }

      if (!isHr) {
        if (!auth.employeeId) {
          return res.status(200).json({ documents: [], categories: [] });
        }
        docQuery = docQuery.eq("employee_id", auth.employeeId);
      }

      let catQuery = supabase.from("document_categories").select("*").order("name");
      if (auth.tenantId) {
        catQuery = catQuery.eq("tenant_id", auth.tenantId);
      }

      const [docsRes, catsRes] = await Promise.all([docQuery, catQuery]);

      return res.status(200).json({
        documents: docsRes.data ?? [],
        categories: catsRes.data ?? [],
      });
    }

    if (req.method === "POST") {
      assertHasAnyRole(auth, ["hr_manager"]);

      if ((req.body as { action?: string })?.action === "create_upload_url") {
        const { employeeId, fileName, mimeType, fileSizeBytes } = req.body as {
          employeeId?: string;
          fileName?: string;
          mimeType?: string;
          fileSizeBytes?: number;
        };
        const allowed = new Set(["application/pdf", "image/jpeg", "image/png"]);
        if (
          !employeeId ||
          !fileName ||
          !mimeType ||
          !allowed.has(mimeType) ||
          !fileSizeBytes ||
          fileSizeBytes > 10 * 1024 * 1024
        ) {
          return res.status(400).json({
            error: "Invalid file: allowed types PDF/JPEG/PNG up to 10 MB",
          });
        }
        if (auth.tenantId) {
          const { data: empCheck } = await supabase
            .from("employees")
            .select("id")
            .eq("id", employeeId)
            .eq("tenant_id", auth.tenantId)
            .maybeSingle();
          if (!empCheck) {
            return res.status(403).json({ error: "Employee is outside this workspace" });
          }
        }
        const safeName = fileName.replace(/[^a-zA-Z0-9._-]/g, "_");
        const storagePath = `${auth.tenantId ? `${auth.tenantId}/` : ""}${employeeId}/${randomUUID()}-${safeName}`;
        const { data: uploadData, error: uploadErr } = await supabase.storage
          .from("hr-documents")
          .createSignedUploadUrl(storagePath);

        if (uploadErr || !uploadData) {
          return res
            .status(500)
            .json({ error: uploadErr?.message ?? "Failed to create upload URL" });
        }
        return res.status(200).json({
          storagePath,
          token: uploadData.token,
          signedUrl: uploadData.signedUrl,
        });
      }

      const parsed = CreateDocumentSchema.safeParse(req.body);
      if (!parsed.success) {
        return res
          .status(400)
          .json({ error: "Validation failed", details: parsed.error.flatten() });
      }
      const input = parsed.data;
      if (auth.tenantId) {
        const { data: empCheck } = await supabase
          .from("employees")
          .select("id")
          .eq("id", input.employeeId)
          .eq("tenant_id", auth.tenantId)
          .maybeSingle();
        if (!empCheck) {
          return res.status(403).json({ error: "Employee is outside this workspace" });
        }
      }
      let resolvedTitle = input.title?.trim() ?? "";
      if (!resolvedTitle) {
        const { data: cat } = await supabase
          .from("document_categories")
          .select("name")
          .eq("id", input.categoryId)
          .maybeSingle();
        resolvedTitle = cat?.name ?? "Employee Document";
      }

      const isExpired =
        input.expiryDate &&
        new Date(input.expiryDate).getTime() < Date.now();

      const { data, error } = await supabase
        .from("employee_documents")
        .insert({
          ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
          employee_id: input.employeeId,
          category_id: input.categoryId,
          title: resolvedTitle,
          document_number: input.documentNumber ?? null,
          storage_path: input.storagePath,
          issue_date: input.issueDate ?? null,
          expiry_date: input.expiryDate ?? null,
          status: isExpired ? "expired" : "active",
          uploaded_by: auth.userId,
        })
        .select("*")
        .single();

      if (error) return res.status(400).json({ error: error.message });

      await supabase.from("audit_logs").insert({
        ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
        actor_user_id: auth.userId,
        action: "document.created",
        resource_type: "employee_documents",
        resource_id: data.id,
      });

      return res.status(201).json({ document: data });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    return handleApiError(res, err);
  }
}
