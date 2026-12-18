import { randomBytes } from "node:crypto";
import type { VercelRequest, VercelResponse } from "@vercel/node";
import { CreateEmployeeSchema, UpdateEmployeeSchema } from "@hr360/hr-core";
import {
  ApiError,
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
      let query = supabase
        .from("employees")
        .select(
          "id, employee_code, full_name, full_name_ar, work_email, personal_email, phone, date_of_birth, gender, nationality, emergency_contact_name, emergency_contact_phone, residential_address, branch_id, department_id, designation_id, manager_id, employment_type, employment_status, work_location, account_status, hire_date, preferred_language, skills, qualifications, previous_experience, notes, hr_remarks, user_id"
        )
        .order("full_name");

      if (auth.tenantId) {
        query = query.eq("tenant_id", auth.tenantId);
      }

      if (!isHr) {
        if (auth.employeeId) {
          query = query.or(
            `user_id.eq.${auth.userId},manager_id.eq.${auth.employeeId}`
          );
        } else {
          query = query.eq("user_id", auth.userId);
        }
      }

      const { data, error } = await query;
      if (error) return res.status(500).json({ error: error.message });
      return res.status(200).json({ employees: data ?? [] });
    }

    if (req.method === "POST") {
      assertHasAnyRole(auth, ["hr_manager"]);
      const parsed = CreateEmployeeSchema.safeParse(req.body);
      if (!parsed.success) {
        return res
          .status(400)
          .json({ error: "Validation failed", details: parsed.error.flatten() });
      }
      const input = parsed.data;

      // Only hr_manager can provision accounts (enforced above via assertHasAnyRole)

      let createdUserId: string | null = null;
      const effectiveLoginEmail = input.loginEmail || input.workEmail || "";
      if (input.createPortalAccount) {
        if (!effectiveLoginEmail) {
          throw new ApiError(
            400,
            "Login email is required when creating a portal account"
          );
        }
        const tempPassword = randomBytes(16).toString("hex");
        const { data: userRes, error: userErr } =
          await supabase.auth.admin.createUser({
            email: effectiveLoginEmail,
            password: tempPassword,
            email_confirm: input.accountStatus !== "pending_invitation",
          });
        if (userErr || !userRes.user) {
          throw new ApiError(
            400,
            userErr?.message ?? "Failed to create portal user"
          );
        }
        createdUserId = userRes.user.id;

        const { data: roleRow } = await supabase
          .from("roles")
          .select("id")
          .eq("name", input.roleName)
          .single();

        if (roleRow) {
          await supabase.from("user_roles").insert({
            ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
            user_id: createdUserId,
            role_id: roleRow.id,
            granted_by: auth.userId,
          });
        }
        if (auth.tenantId) {
          await supabase.from("tenant_memberships").insert({
            tenant_id: auth.tenantId,
            user_id: createdUserId,
            role_name: input.roleName,
            membership_status: "active",
            granted_by: auth.userId,
          });
        }
      }

      const { data: emp, error: empErr } = await supabase
        .from("employees")
        .insert({
          ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
          user_id: createdUserId,
          employee_code: input.employeeCode,
          full_name: input.fullName,
          full_name_ar: input.fullNameAr ?? null,
          work_email: input.workEmail || effectiveLoginEmail || null,
          personal_email: input.personalEmail || null,
          phone: input.phone ?? null,
          date_of_birth: input.dateOfBirth || null,
          gender: input.gender || null,
          nationality: input.nationality || null,
          emergency_contact_name: input.emergencyContactName || null,
          emergency_contact_phone: input.emergencyContactPhone || null,
          residential_address: input.residentialAddress || null,
          branch_id: input.branchId ?? null,
          department_id: input.departmentId ?? null,
          designation_id: input.designationId ?? null,
          manager_id: input.managerId ?? null,
          employment_type: input.employmentType ?? "full_time",
          employment_status: input.employmentStatus,
          work_location: input.workLocation || null,
          account_status: input.createPortalAccount
            ? input.accountStatus === "none"
              ? "pending_invitation"
              : input.accountStatus
            : "none",
          hire_date: input.hireDate,
          preferred_language: input.preferredLanguage,
          skills: input.skills || null,
          qualifications: input.qualifications || null,
          previous_experience: input.previousExperience || null,
          notes: input.notes || null,
          hr_remarks: input.hrRemarks || null,
        })
        .select("*")
        .single();

      if (empErr) {
        if (createdUserId) {
          await supabase.auth.admin.deleteUser(createdUserId);
        }
        return res.status(400).json({ error: empErr.message });
      }

      await supabase.from("audit_logs").insert({
        ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
        actor_user_id: auth.userId,
        action: "employee.created",
        resource_type: "employees",
        resource_id: emp.id,
        metadata: { portalAccountCreated: Boolean(createdUserId) },
      });

      return res.status(201).json({ employee: emp });
    }

    if (req.method === "PATCH") {
      const rawBody = req.body as {
        id?: string;
        accountAction?:
          | "enable_portal"
          | "resend_invitation"
          | "disable_portal"
          | "enable_portal_access";
        loginEmail?: string;
        roleName?: string;
        accountStatus?: "active" | "pending_invitation";
      };

      if (rawBody?.accountAction && rawBody?.id) {
        assertHasAnyRole(auth, ["hr_manager"]);
        let targetQ = supabase
          .from("employees")
          .select("id, user_id, work_email, account_status")
          .eq("id", rawBody.id);
        if (auth.tenantId) targetQ = targetQ.eq("tenant_id", auth.tenantId);
        const { data: targetEmp } = await targetQ.single();

        if (!targetEmp) {
          throw new ApiError(404, "Employee not found.");
        }

        if (rawBody.accountAction === "enable_portal") {
          if (targetEmp.user_id) {
            throw new ApiError(409, "This employee already has a portal account.");
          }
          const email = (rawBody.loginEmail || targetEmp.work_email || "").trim();
          if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
            throw new ApiError(400, "A valid login email is required to enable portal access.");
          }
          const tempPassword = randomBytes(16).toString("hex");
          const initialStatus =
            rawBody.accountStatus === "active" ? "active" : "pending_invitation";
          const { data: userRes, error: userErr } =
            await supabase.auth.admin.createUser({
              email,
              password: tempPassword,
              email_confirm: initialStatus === "active",
            });
          if (userErr || !userRes.user) {
            const msg = userErr?.message ?? "Failed to create portal account.";
            throw new ApiError(
              msg.toLowerCase().includes("already") ? 409 : 400,
              msg.toLowerCase().includes("already")
                ? "An authentication account with this email already exists."
                : msg
            );
          }

          if (initialStatus === "pending_invitation") {
            await supabase.auth.admin.generateLink({
              type: "recovery",
              email,
            });
          }

          const roleName = rawBody.roleName || "employee";
          const { data: roleRow } = await supabase
            .from("roles")
            .select("id")
            .eq("name", roleName)
            .single();
          if (roleRow) {
            await supabase.from("user_roles").insert({
              ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
              user_id: userRes.user.id,
              role_id: roleRow.id,
              granted_by: auth.userId,
            });
          }
          if (auth.tenantId) {
            await supabase.from("tenant_memberships").insert({
              tenant_id: auth.tenantId,
              user_id: userRes.user.id,
              role_name: roleName,
              membership_status: "active",
              granted_by: auth.userId,
            });
          }

          const { data: empUpdated, error: updErr } = await supabase
            .from("employees")
            .update({
              user_id: userRes.user.id,
              work_email: targetEmp.work_email || email,
              account_status: initialStatus,
              updated_at: new Date().toISOString(),
            })
            .eq("id", targetEmp.id)
            .select("*")
            .single();
          if (updErr) throw new ApiError(400, updErr.message);

          await supabase.from("audit_logs").insert({
            ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
            actor_user_id: auth.userId,
            action: "employee.portal_enabled",
            resource_type: "employees",
            resource_id: targetEmp.id,
            metadata: { accountStatus: initialStatus, roleName },
          });
          return res.status(200).json({ employee: empUpdated });
        }

        if (rawBody.accountAction === "resend_invitation") {
          if (!targetEmp.user_id) {
            throw new ApiError(400, "Enable the employee portal account first.");
          }
          const email = (rawBody.loginEmail || targetEmp.work_email || "").trim();
          if (!email) {
            throw new ApiError(400, "No login email found for this employee.");
          }
          await supabase.auth.admin.generateLink({
            type: "recovery",
            email,
          });
          const { data: empUpdated } = await supabase
            .from("employees")
            .update({
              account_status: "pending_invitation",
              updated_at: new Date().toISOString(),
            })
            .eq("id", targetEmp.id)
            .select("*")
            .single();
          await supabase.from("audit_logs").insert({
            ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
            actor_user_id: auth.userId,
            action: "employee.invitation_resent",
            resource_type: "employees",
            resource_id: targetEmp.id,
          });
          return res.status(200).json({ employee: empUpdated });
        }

        if (rawBody.accountAction === "disable_portal") {
          if (!targetEmp.user_id) {
            throw new ApiError(400, "Employee has no portal account to disable.");
          }
          await supabase.auth.admin.updateUserById(targetEmp.user_id, {
            ban_duration: "876000h",
          });
          const { data: empUpdated } = await supabase
            .from("employees")
            .update({
              account_status: "disabled",
              updated_at: new Date().toISOString(),
            })
            .eq("id", targetEmp.id)
            .select("*")
            .single();
          await supabase.from("audit_logs").insert({
            ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
            actor_user_id: auth.userId,
            action: "employee.portal_disabled",
            resource_type: "employees",
            resource_id: targetEmp.id,
          });
          return res.status(200).json({ employee: empUpdated });
        }

        if (rawBody.accountAction === "enable_portal_access") {
          if (!targetEmp.user_id) {
            throw new ApiError(400, "Employee has no portal account to re-enable.");
          }
          await supabase.auth.admin.updateUserById(targetEmp.user_id, {
            ban_duration: "none",
          });
          const { data: empUpdated } = await supabase
            .from("employees")
            .update({
              account_status: "active",
              updated_at: new Date().toISOString(),
            })
            .eq("id", targetEmp.id)
            .select("*")
            .single();
          await supabase.from("audit_logs").insert({
            ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
            actor_user_id: auth.userId,
            action: "employee.portal_reenabled",
            resource_type: "employees",
            resource_id: targetEmp.id,
          });
          return res.status(200).json({ employee: empUpdated });
        }
      }

      const parsed = UpdateEmployeeSchema.safeParse(req.body);
      if (!parsed.success) {
        return res
          .status(400)
          .json({ error: "Validation failed", details: parsed.error.flatten() });
      }
      const { id, ...fields } = parsed.data;

      if (!isHr) {
        if (id !== auth.employeeId) {
          throw new ApiError(
            403,
            "Employees can only update their own permitted personal information"
          );
        }
        let selfQ = supabase
          .from("employees")
          .update({
            phone: fields.phone,
            preferred_language: fields.preferredLanguage,
            updated_at: new Date().toISOString(),
          })
          .eq("id", id);
        if (auth.tenantId) selfQ = selfQ.eq("tenant_id", auth.tenantId);
        const { data: selfUpdated, error: selfErr } = await selfQ
          .select("*")
          .single();
        if (selfErr) return res.status(400).json({ error: selfErr.message });
        return res.status(200).json({ employee: selfUpdated });
      }

      let updateQ = supabase
        .from("employees")
        .update({
          full_name: fields.fullName,
          full_name_ar: fields.fullNameAr,
          work_email: fields.workEmail || null,
          personal_email: fields.personalEmail || null,
          phone: fields.phone,
          date_of_birth: fields.dateOfBirth || null,
          gender: fields.gender || null,
          nationality: fields.nationality || null,
          emergency_contact_name: fields.emergencyContactName || null,
          emergency_contact_phone: fields.emergencyContactPhone || null,
          residential_address: fields.residentialAddress || null,
          branch_id: fields.branchId,
          department_id: fields.departmentId,
          designation_id: fields.designationId,
          manager_id: fields.managerId,
          employment_type: fields.employmentType,
          employment_status: fields.employmentStatus,
          work_location: fields.workLocation || null,
          preferred_language: fields.preferredLanguage,
          skills: fields.skills || null,
          qualifications: fields.qualifications || null,
          previous_experience: fields.previousExperience || null,
          notes: fields.notes || null,
          hr_remarks: fields.hrRemarks || null,
          updated_at: new Date().toISOString(),
        })
        .eq("id", id);
      if (auth.tenantId) updateQ = updateQ.eq("tenant_id", auth.tenantId);
      const { data: updated, error } = await updateQ.select("*").single();

      if (error) return res.status(400).json({ error: error.message });

      await supabase.from("audit_logs").insert({
        ...(auth.tenantId ? { tenant_id: auth.tenantId } : {}),
        actor_user_id: auth.userId,
        action: "employee.updated",
        resource_type: "employees",
        resource_id: id,
      });

      return res.status(200).json({ employee: updated });
    }

    return res.status(405).json({ error: "Method not allowed" });
  } catch (err) {
    return handleApiError(res, err);
  }
}
