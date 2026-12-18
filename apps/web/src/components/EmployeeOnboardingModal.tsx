import React, { useEffect, useMemo, useState } from "react";
import { Select } from "./Select";
import { computePayrollTotals, formatCurrencyAmount, getCurrencyConfig } from "@hr360/hr-core";
import { ActionButton, Avatar, StatusPill } from "@hr360/ui";
import { ArrowLeft, ArrowRight, Check, Plus, Trash2, Upload, X } from "lucide-react";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { supabase } from "../lib/supabase";

export interface OrgBranch {
  id: string;
  name: string;
}
export interface OrgDepartment {
  id: string;
  name: string;
}
export interface OrgDesignation {
  id: string;
  title: string;
}
export interface ExistingEmployee {
  id: string;
  employee_code: string;
  full_name: string;
  full_name_ar?: string | null;
  work_email?: string | null;
  personal_email?: string | null;
  phone?: string | null;
  date_of_birth?: string | null;
  gender?: string | null;
  nationality?: string | null;
  emergency_contact_name?: string | null;
  emergency_contact_phone?: string | null;
  residential_address?: string | null;
  branch_id?: string | null;
  department_id?: string | null;
  designation_id?: string | null;
  manager_id?: string | null;
  employment_type?: "full_time" | "part_time" | "contract" | "temporary";
  employment_status: "active" | "probation" | "on_leave" | "suspended" | "terminated";
  work_location?: string | null;
  user_id?: string | null;
  account_status?: "none" | "active" | "pending_invitation" | "disabled";
  hire_date: string;
  preferred_language?: "en" | "ar";
  skills?: string | null;
  qualifications?: string | null;
  previous_experience?: string | null;
  notes?: string | null;
  hr_remarks?: string | null;
}

interface DocCategory {
  id: string;
  name: string;
}

interface PendingDocItem {
  id: string;
  categoryId: string;
  categoryName: string;
  documentNumber: string;
  issueDate: string;
  expiryDate: string;
  file: File;
}

type StepKey =
  | "personal"
  | "employment"
  | "account"
  | "salary"
  | "documents"
  | "additional"
  | "review";

const STEPS: Array<{ key: StepKey; label: string }> = [
  { key: "personal", label: "1. Personal" },
  { key: "employment", label: "2. Employment" },
  { key: "account", label: "3. Account" },
  { key: "salary", label: "4. Salary" },
  { key: "documents", label: "5. Documents" },
  { key: "additional", label: "6. Additional" },
  { key: "review", label: "7. Review" },
];

function nextEmployeeCode(existing: ExistingEmployee[]): string {
  let maxNum = 0;
  for (const emp of existing) {
    const m = /^EMP-(\d+)$/i.exec(emp.employee_code.trim());
    if (m) {
      const n = Number(m[1]);
      if (n > maxNum) maxNum = n;
    }
  }
  return `EMP-${String(maxNum + 1).padStart(3, "0")}`;
}

export function EmployeeOnboardingModal({
  open,
  editingEmployee,
  existingEmployees,
  onClose,
  onSaved,
}: {
  open: boolean;
  editingEmployee: ExistingEmployee | null;
  existingEmployees: ExistingEmployee[];
  onClose: () => void;
  onSaved: () => Promise<void>;
}) {
  const { apiFetch, hasAnyRole } = useAuth();
  const { showToast } = useToast();
  const isHrAdmin = hasAnyRole(["hr_manager"]);
  const isHr = hasAnyRole(["hr_manager"]);

  const [step, setStep] = useState<StepKey>("personal");
  const [saving, setSaving] = useState(false);
  const [accountActing, setAccountActing] = useState(false);
  const [liveUserId, setLiveUserId] = useState<string | null>(null);
  const [liveAccountStatus, setLiveAccountStatus] = useState<
    "none" | "active" | "pending_invitation" | "disabled"
  >("none");
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});

  // Reference data from Company Settings & Documents
  const [branches, setBranches] = useState<OrgBranch[]>([]);
  const [departments, setDepartments] = useState<OrgDepartment[]>([]);
  const [designations, setDesignations] = useState<OrgDesignation[]>([]);
  const [docCategories, setDocCategories] = useState<DocCategory[]>([]);

  // Photo preview (client-side preview)
  const [photoPreview, setPhotoPreview] = useState<string | null>(null);

  // Form state
  const [form, setForm] = useState({
    // 1. Personal
    fullName: "",
    fullNameAr: "",
    dateOfBirth: "",
    gender: "",
    nationality: "",
    personalEmail: "",
    phone: "",
    emergencyContactName: "",
    emergencyContactPhone: "",
    residentialAddress: "",
    // 2. Employment
    employeeCode: "EMP-001",
    hireDate: new Date().toISOString().slice(0, 10),
    employmentType: "full_time" as "full_time" | "part_time" | "contract" | "temporary",
    employmentStatus: "active" as
      | "active"
      | "probation"
      | "on_leave"
      | "suspended"
      | "terminated",
    departmentId: "",
    designationId: "",
    managerId: "",
    branchId: "",
    workEmail: "",
    workLocation: "",
    preferredLanguage: "en" as "en" | "ar",
    // 3. Account
    createPortalAccount: false,
    loginEmail: "",
    roleName: "employee" as "employee" | "line_manager" | "hr_manager",
    accountStatus: "pending_invitation" as "active" | "pending_invitation",
    // 4. Salary
    currency: "OMR",
    basicSalary: "",
    housingAllowance: "",
    transportAllowance: "",
    otherAllowances: "",
    deductions: "",
    effectiveFrom: new Date().toISOString().slice(0, 10),
    // 6. Additional
    skills: "",
    qualifications: "",
    previousExperience: "",
    notes: "",
    hrRemarks: "",
  });

  // 5. Documents queue
  const [pendingDocs, setPendingDocs] = useState<PendingDocItem[]>([]);
  const [docDraft, setDocDraft] = useState({
    categoryId: "",
    documentNumber: "",
    issueDate: "",
    expiryDate: "",
    file: null as File | null,
  });

  useEffect(() => {
    if (!open) return;
    setStep("personal");
    setErrorMsg(null);
    setFieldErrors({});
    setPendingDocs([]);
    setPhotoPreview(null);

    if (editingEmployee) {
      setLiveUserId(editingEmployee.user_id ?? null);
      setLiveAccountStatus(
        editingEmployee.account_status ??
          (editingEmployee.user_id ? "active" : "none")
      );
      setForm((f) => ({
        ...f,
        fullName: editingEmployee.full_name,
        fullNameAr: editingEmployee.full_name_ar ?? "",
        dateOfBirth: editingEmployee.date_of_birth ?? "",
        gender: editingEmployee.gender ?? "",
        nationality: editingEmployee.nationality ?? "",
        personalEmail: editingEmployee.personal_email ?? "",
        phone: editingEmployee.phone ?? "",
        emergencyContactName: editingEmployee.emergency_contact_name ?? "",
        emergencyContactPhone: editingEmployee.emergency_contact_phone ?? "",
        residentialAddress: editingEmployee.residential_address ?? "",
        employeeCode: editingEmployee.employee_code,
        hireDate: editingEmployee.hire_date,
        employmentType: editingEmployee.employment_type ?? "full_time",
        employmentStatus: editingEmployee.employment_status,
        departmentId: editingEmployee.department_id ?? "",
        designationId: editingEmployee.designation_id ?? "",
        managerId: editingEmployee.manager_id ?? "",
        branchId: editingEmployee.branch_id ?? "",
        workEmail: editingEmployee.work_email ?? "",
        workLocation: editingEmployee.work_location ?? "",
        preferredLanguage: editingEmployee.preferred_language ?? "en",
        createPortalAccount: false,
        loginEmail: editingEmployee.work_email ?? "",
        skills: editingEmployee.skills ?? "",
        qualifications: editingEmployee.qualifications ?? "",
        previousExperience: editingEmployee.previous_experience ?? "",
        notes: editingEmployee.notes ?? "",
        hrRemarks: editingEmployee.hr_remarks ?? "",
      }));
    } else {
      setLiveUserId(null);
      setLiveAccountStatus("none");
      setForm({
        fullName: "",
        fullNameAr: "",
        dateOfBirth: "",
        gender: "",
        nationality: "",
        personalEmail: "",
        phone: "",
        emergencyContactName: "",
        emergencyContactPhone: "",
        residentialAddress: "",
        employeeCode: nextEmployeeCode(existingEmployees),
        hireDate: new Date().toISOString().slice(0, 10),
        employmentType: "full_time",
        employmentStatus: "active",
        departmentId: "",
        designationId: "",
        managerId: "",
        branchId: "",
        workEmail: "",
        workLocation: "",
        preferredLanguage: "en",
        createPortalAccount: false,
        loginEmail: "",
        roleName: "employee",
        accountStatus: "pending_invitation",
        currency: "OMR",
        basicSalary: "",
        housingAllowance: "",
        transportAllowance: "",
        otherAllowances: "",
        deductions: "",
        effectiveFrom: new Date().toISOString().slice(0, 10),
        skills: "",
        qualifications: "",
        previousExperience: "",
        notes: "",
        hrRemarks: "",
      });
    }

    void Promise.all([
      apiFetch("/api/org"),
      apiFetch("/api/documents"),
      apiFetch("/api/company/settings"),
    ]).then(async ([orgRes, docRes, settingsRes]) => {
      if (orgRes.ok) {
        const o = (await orgRes.json()) as {
          branches: OrgBranch[];
          departments: OrgDepartment[];
          designations: OrgDesignation[];
        };
        setBranches(o.branches ?? []);
        setDepartments(o.departments ?? []);
        setDesignations(o.designations ?? []);
      }
      if (docRes.ok) {
        const d = (await docRes.json()) as { categories: DocCategory[] };
        setDocCategories(d.categories ?? []);
        if (d.categories?.[0]?.id) {
          setDocDraft((dd) => ({ ...dd, categoryId: d.categories[0]!.id }));
        }
      }
      if (settingsRes.ok) {
        const s = (await settingsRes.json()) as {
          settings?: { default_currency?: string } | null;
        };
        const companyCur = s.settings?.default_currency?.trim();
        if (companyCur) {
          setForm((prev) => ({ ...prev, currency: companyCur }));
        }
      }
    });
  }, [open, editingEmployee]);

  const salaryPreview = useMemo(() => {
    if (!form.basicSalary.trim()) return null;
    try {
      const earnings: Array<{ name: string; amount: string }> = [];
      if (form.housingAllowance.trim()) {
        earnings.push({ name: "Housing Allowance", amount: form.housingAllowance });
      }
      if (form.transportAllowance.trim()) {
        earnings.push({ name: "Transport Allowance", amount: form.transportAllowance });
      }
      if (form.otherAllowances.trim()) {
        earnings.push({ name: "Other Allowances", amount: form.otherAllowances });
      }
      const deductions = form.deductions.trim()
        ? [{ name: "Standard Deductions", amount: form.deductions }]
        : [];
      return computePayrollTotals({
        currency: form.currency || "OMR",
        basicSalary: form.basicSalary,
        earnings,
        deductions,
      });
    } catch {
      return null;
    }
  }, [
    form.currency,
    form.basicSalary,
    form.housingAllowance,
    form.transportAllowance,
    form.otherAllowances,
    form.deductions,
  ]);

  if (!open) return null;

  const stepIndex = STEPS.findIndex((s) => s.key === step);

  function validateStep(current: StepKey): boolean {
    const errs: Record<string, string> = {};
    if (current === "personal") {
      if (form.fullName.trim().length < 2) {
        errs.fullName = "Full name is required (at least 2 characters).";
      }
      if (form.phone.trim().length < 6) {
        errs.phone = "Phone number is required.";
      }
    }
    if (current === "employment") {
      if (form.employeeCode.trim().length < 2) {
        errs.employeeCode = "Employee ID is required.";
      }
      if (!form.hireDate) {
        errs.hireDate = "Joining date is required.";
      }
    }
    if (current === "account" && form.createPortalAccount) {
      const email = (form.loginEmail || form.workEmail).trim();
      if (!email || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) {
        errs.loginEmail = "A valid login email is required when creating an account.";
      }
    }
    setFieldErrors(errs);
    return Object.keys(errs).length === 0;
  }

  function goNext() {
    if (!validateStep(step)) return;
    if (stepIndex < STEPS.length - 1) {
      setStep(STEPS[stepIndex + 1]!.key);
    }
  }

  function goPrev() {
    if (stepIndex > 0) {
      setStep(STEPS[stepIndex - 1]!.key);
    }
  }

  function addDocumentToQueue() {
    if (!docDraft.file || !docDraft.categoryId) return;
    const cat = docCategories.find((c) => c.id === docDraft.categoryId);
    setPendingDocs((prev) => [
      ...prev,
      {
        id: `${Date.now()}-${Math.random().toString(36).slice(2, 6)}`,
        categoryId: docDraft.categoryId,
        categoryName: cat?.name ?? "Document",
        documentNumber: docDraft.documentNumber,
        issueDate: docDraft.issueDate,
        expiryDate: docDraft.expiryDate,
        file: docDraft.file!,
      },
    ]);
    setDocDraft((d) => ({
      ...d,
      documentNumber: "",
      issueDate: "",
      expiryDate: "",
      file: null,
    }));
  }

  async function handleFinalSubmit() {
    if (!validateStep("personal") || !validateStep("employment") || !validateStep("account")) {
      setErrorMsg("Please complete all required fields before saving.");
      return;
    }

    setErrorMsg(null);
    setSaving(true);
    try {
      const payload = {
        ...(editingEmployee ? { id: editingEmployee.id } : {}),
        employeeCode: form.employeeCode.trim(),
        fullName: form.fullName.trim(),
        fullNameAr: form.fullNameAr.trim() || undefined,
        dateOfBirth: form.dateOfBirth || undefined,
        gender: form.gender || undefined,
        nationality: form.nationality.trim() || undefined,
        personalEmail: form.personalEmail.trim() || undefined,
        phone: form.phone.trim(),
        emergencyContactName: form.emergencyContactName.trim() || undefined,
        emergencyContactPhone: form.emergencyContactPhone.trim() || undefined,
        residentialAddress: form.residentialAddress.trim() || undefined,
        branchId: form.branchId || null,
        departmentId: form.departmentId || null,
        designationId: form.designationId || null,
        managerId: form.managerId || null,
        employmentType: form.employmentType,
        employmentStatus: form.employmentStatus,
        workEmail: form.workEmail.trim() || undefined,
        workLocation: form.workLocation.trim() || undefined,
        hireDate: form.hireDate,
        preferredLanguage: form.preferredLanguage,
        createPortalAccount: editingEmployee ? false : form.createPortalAccount,
        loginEmail: (form.loginEmail || form.workEmail).trim() || undefined,
        accountStatus: form.createPortalAccount ? form.accountStatus : "none",
        roleName: form.roleName,
        skills: form.skills.trim() || undefined,
        qualifications: form.qualifications.trim() || undefined,
        previousExperience: form.previousExperience.trim() || undefined,
        notes: form.notes.trim() || undefined,
        hrRemarks: form.hrRemarks.trim() || undefined,
      };

      const res = await apiFetch("/api/employees", {
        method: editingEmployee ? "PATCH" : "POST",
        body: JSON.stringify(payload),
      });

      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        setErrorMsg(err.error ?? "Failed to save employee record.");
        return;
      }

      const saved = (await res.json()) as { employee: { id: string } };
      const employeeId = saved.employee.id;

      // 4. Optional Salary Structure creation (if Basic Salary was entered)
      if (!editingEmployee && isHr && form.basicSalary.trim()) {
        const components: Array<{
          name: string;
          componentType: "earning" | "deduction";
          amount: string;
        }> = [];
        if (form.housingAllowance.trim()) {
          components.push({
            name: "Housing Allowance",
            componentType: "earning",
            amount: form.housingAllowance.trim(),
          });
        }
        if (form.transportAllowance.trim()) {
          components.push({
            name: "Transport Allowance",
            componentType: "earning",
            amount: form.transportAllowance.trim(),
          });
        }
        if (form.otherAllowances.trim()) {
          components.push({
            name: "Other Allowances",
            componentType: "earning",
            amount: form.otherAllowances.trim(),
          });
        }
        if (form.deductions.trim()) {
          components.push({
            name: "Deductions",
            componentType: "deduction",
            amount: form.deductions.trim(),
          });
        }
        await apiFetch("/api/payroll", {
          method: "POST",
          body: JSON.stringify({
            action: "set_structure",
            employeeId,
            currency: form.currency || "OMR",
            basicSalary: form.basicSalary.trim(),
            effectiveFrom: form.effectiveFrom,
            components,
          }),
        });
      }

      // 5. Upload queued documents to private vault
      if (pendingDocs.length > 0 && supabase) {
        for (const doc of pendingDocs) {
          const signRes = await apiFetch("/api/documents", {
            method: "POST",
            body: JSON.stringify({
              action: "create_upload_url",
              employeeId,
              fileName: doc.file.name,
              mimeType: doc.file.type || "application/pdf",
              fileSizeBytes: doc.file.size,
            }),
          });
          if (signRes.ok) {
            const { storagePath, token } = (await signRes.json()) as {
              storagePath: string;
              token: string;
            };
            const { error: upErr } = await supabase.storage
              .from("hr-documents")
              .uploadToSignedUrl(storagePath, token, doc.file);
            if (!upErr) {
              await apiFetch("/api/documents", {
                method: "POST",
                body: JSON.stringify({
                  employeeId,
                  categoryId: doc.categoryId,
                  title: doc.categoryName,
                  documentNumber: doc.documentNumber || undefined,
                  storagePath,
                  mimeType: doc.file.type || "application/pdf",
                  fileSizeBytes: doc.file.size,
                  issueDate: doc.issueDate || undefined,
                  expiryDate: doc.expiryDate || undefined,
                }),
              });
            }
          }
        }
      }

      showToast({
        message: editingEmployee
          ? "Employee profile updated"
          : "Employee registered & onboarded",
        tone: "success",
      });
      await onSaved();
      onClose();
    } finally {
      setSaving(false);
    }
  }

  const deptName = departments.find((d) => d.id === form.departmentId)?.name ?? "Not assigned";
  const desigTitle = designations.find((d) => d.id === form.designationId)?.title ?? "Not assigned";
  const mgrName = existingEmployees.find((e) => e.id === form.managerId)?.full_name ?? "None";

  return (
    <div
      className="hr-modal-backdrop fixed inset-0 z-50 flex items-center justify-center bg-slate-900/50 p-4 backdrop-blur-xs"
      role="dialog"
      aria-modal="true"
      aria-labelledby="onboarding-modal-title"
    >
      <div className="hr-modal-panel flex max-h-[92vh] w-full max-w-4xl flex-col overflow-hidden rounded-2xl bg-white shadow-2xl">
        {/* Header */}
        <div className="flex items-center justify-between border-b border-slate-200 px-6 py-4">
          <div>
            <h2 id="onboarding-modal-title" className="text-xl font-bold text-slate-900">
              {editingEmployee ? "Edit Employee Profile" : "Add New Employee"}
            </h2>
            <p className="text-sm text-slate-500">
              Complete employee registration, account access, salary setup, and documents.
            </p>
          </div>
          <button
            type="button"
            aria-label="Close modal"
            onClick={onClose}
            className="btn-ghost"
            style={{ minHeight: 38, padding: "0 10px" }}
          >
            <X size={18} />
          </button>
        </div>

        {/* Step Tabs */}
        <div className="flex flex-wrap gap-1.5 border-b border-slate-200 bg-slate-50 px-6 py-3">
          {STEPS.map((s) => (
            <button
              key={s.key}
              type="button"
              onClick={() => setStep(s.key)}
              className={step === s.key ? "btn-primary" : "btn-ghost"}
              style={{ minHeight: 36, padding: "0 12px", fontSize: 13 }}
            >
              {s.label}
            </button>
          ))}
        </div>

        {/* Body */}
        <div className="flex-1 overflow-y-auto px-6 py-5">
          {errorMsg ? (
            <div className="mb-4 rounded-xl border border-rose-200 bg-rose-50 p-3 text-sm text-rose-800">
              {errorMsg}
            </div>
          ) : null}

          {step === "personal" ? (
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-slate-900">
                1. Personal Information
              </h3>
              <div className="flex flex-wrap items-center gap-4 rounded-xl bg-slate-50 p-4">
                <Avatar name={form.fullName || "New Employee"} src={photoPreview} />
                <div>
                  <p className="text-sm font-medium text-slate-900">
                    Profile Photo (Optional)
                  </p>
                  <label className="mt-1 inline-flex cursor-pointer items-center gap-2 text-sm font-medium text-orange-600 hover:text-orange-700">
                    <Upload size={14} />
                    <span>Upload Photo</span>
                    <input
                      type="file"
                      accept="image/png,image/jpeg"
                      className="hidden"
                      onChange={(e) => {
                        const file = e.target.files?.[0];
                        if (file) setPhotoPreview(URL.createObjectURL(file));
                      }}
                    />
                  </label>
                </div>
              </div>

              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1 block">Full Name *</label>
                  <input
                    required
                    placeholder="Enter employee's full name"
                    value={form.fullName}
                    onChange={(e) => setForm({ ...form, fullName: e.target.value })}
                    onBlur={() => validateStep("personal")}
                    className="w-full"
                  />
                  {fieldErrors.fullName ? (
                    <p className="hr-field-error">{fieldErrors.fullName}</p>
                  ) : null}
                </div>
                <div>
                  <label className="mb-1 block">Full Name (Arabic)</label>
                  <input
                    dir="rtl"
                    placeholder="الاسم الكامل بالعربية"
                    value={form.fullNameAr}
                    onChange={(e) => setForm({ ...form, fullNameAr: e.target.value })}
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="mb-1 block">Phone Number *</label>
                  <input
                    required
                    placeholder="+968 XXXXXXXX"
                    value={form.phone}
                    onChange={(e) => setForm({ ...form, phone: e.target.value })}
                    onBlur={() => validateStep("personal")}
                    className="w-full"
                  />
                  {fieldErrors.phone ? (
                    <p className="hr-field-error">{fieldErrors.phone}</p>
                  ) : null}
                </div>
                <div>
                  <label className="mb-1 block">Date of Birth</label>
                  <input
                    type="date"
                    value={form.dateOfBirth}
                    onChange={(e) => setForm({ ...form, dateOfBirth: e.target.value })}
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="mb-1 block">Gender</label>
                  <Select
                    value={form.gender}
                    onChange={(e) => setForm({ ...form, gender: e.target.value })}
                    className="w-full"
                  >
                    <option value="">Prefer not to say / Optional</option>
                    <option value="male">Male</option>
                    <option value="female">Female</option>
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block">Nationality</label>
                  <input
                    placeholder="e.g. Omani"
                    value={form.nationality}
                    onChange={(e) => setForm({ ...form, nationality: e.target.value })}
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="mb-1 block">Personal Email</label>
                  <input
                    type="email"
                    placeholder="personal@example.com"
                    value={form.personalEmail}
                    onChange={(e) => setForm({ ...form, personalEmail: e.target.value })}
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="mb-1 block">Emergency Contact Name</label>
                  <input
                    placeholder="Full name"
                    value={form.emergencyContactName}
                    onChange={(e) =>
                      setForm({ ...form, emergencyContactName: e.target.value })
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="mb-1 block">Emergency Contact Number</label>
                  <input
                    placeholder="+968 XXXXXXXX"
                    value={form.emergencyContactPhone}
                    onChange={(e) =>
                      setForm({ ...form, emergencyContactPhone: e.target.value })
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="mb-1 block">Residential Address</label>
                  <input
                    placeholder="City, Street / Area"
                    value={form.residentialAddress}
                    onChange={(e) =>
                      setForm({ ...form, residentialAddress: e.target.value })
                    }
                    className="w-full"
                  />
                </div>
              </div>
            </div>
          ) : null}

          {step === "employment" ? (
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-slate-900">
                2. Employment Information
              </h3>
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1 block">Employee ID *</label>
                  <input
                    required
                    value={form.employeeCode}
                    onChange={(e) => setForm({ ...form, employeeCode: e.target.value })}
                    className="w-full font-mono"
                  />
                  {fieldErrors.employeeCode ? (
                    <p className="hr-field-error">{fieldErrors.employeeCode}</p>
                  ) : null}
                </div>
                <div>
                  <label className="mb-1 block">Joining Date *</label>
                  <input
                    type="date"
                    required
                    value={form.hireDate}
                    onChange={(e) => setForm({ ...form, hireDate: e.target.value })}
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="mb-1 block">Employment Type</label>
                  <Select
                    value={form.employmentType}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        employmentType: e.target.value as
                          | "full_time"
                          | "part_time"
                          | "contract"
                          | "temporary",
                      })
                    }
                    className="w-full"
                  >
                    <option value="full_time">Full-time</option>
                    <option value="part_time">Part-time</option>
                    <option value="contract">Contract</option>
                    <option value="temporary">Temporary</option>
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block">Employment Status</label>
                  <Select
                    value={form.employmentStatus}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        employmentStatus: e.target.value as
                          | "active"
                          | "probation"
                          | "on_leave"
                          | "suspended"
                          | "terminated",
                      })
                    }
                    className="w-full"
                  >
                    <option value="active">Active</option>
                    <option value="probation">Probation</option>
                    <option value="on_leave">On Leave</option>
                    <option value="terminated">Terminated</option>
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block">Department</label>
                  <Select
                    value={form.departmentId}
                    onChange={(e) => setForm({ ...form, departmentId: e.target.value })}
                    className="w-full"
                  >
                    <option value="">Select department</option>
                    {departments.map((d) => (
                      <option key={d.id} value={d.id}>
                        {d.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block">Designation</label>
                  <Select
                    value={form.designationId}
                    onChange={(e) => setForm({ ...form, designationId: e.target.value })}
                    className="w-full"
                  >
                    <option value="">Select designation</option>
                    {designations.map((g) => (
                      <option key={g.id} value={g.id}>
                        {g.title}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block">Reporting Manager</label>
                  <Select
                    value={form.managerId}
                    onChange={(e) => setForm({ ...form, managerId: e.target.value })}
                    className="w-full"
                  >
                    <option value="">None / Direct to HR</option>
                    {existingEmployees
                      .filter((e) => e.id !== editingEmployee?.id)
                      .map((emp) => (
                        <option key={emp.id} value={emp.id}>
                          {emp.employee_code} — {emp.full_name}
                        </option>
                      ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block">Branch / Work Location</label>
                  <Select
                    value={form.branchId}
                    onChange={(e) => setForm({ ...form, branchId: e.target.value })}
                    className="w-full"
                  >
                    <option value="">Select branch</option>
                    {branches.map((b) => (
                      <option key={b.id} value={b.id}>
                        {b.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block">Work Email</label>
                  <input
                    type="email"
                    placeholder="name@company.com"
                    value={form.workEmail}
                    onChange={(e) =>
                      setForm({
                        ...form,
                        workEmail: e.target.value,
                        loginEmail: form.loginEmail || e.target.value,
                      })
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="mb-1 block">Work Location Note (Optional)</label>
                  <input
                    placeholder="e.g. Muscat HQ - Floor 3"
                    value={form.workLocation}
                    onChange={(e) => setForm({ ...form, workLocation: e.target.value })}
                    className="w-full"
                  />
                </div>
              </div>
            </div>
          ) : null}

          {step === "account" ? (
            <div className="space-y-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-lg font-semibold text-slate-900">
                    3. Employee Portal Access
                  </h3>
                  <p className="text-sm text-slate-600">
                    Enabling portal access allows the employee to sign in to their personal HR portal. Passwords are never stored or displayed in plain text — the employee sets their own password via a secure invitation link.
                  </p>
                </div>
                <StatusPill
                  label={
                    liveAccountStatus === "active"
                      ? "Active"
                      : liveAccountStatus === "pending_invitation"
                        ? "Invitation Pending"
                        : liveAccountStatus === "disabled"
                          ? "Disabled"
                          : "Not Created"
                  }
                  tone={
                    liveAccountStatus === "active"
                      ? "healthy"
                      : liveAccountStatus === "pending_invitation"
                        ? "warning"
                        : liveAccountStatus === "disabled"
                          ? "error"
                          : "neutral"
                  }
                />
              </div>

              {editingEmployee && liveUserId ? (
                <div className="space-y-4 rounded-xl border border-slate-200 bg-slate-50 p-4">
                  <div className="grid gap-3 md:grid-cols-2">
                    <div>
                      <p className="text-xs font-medium text-slate-500">Login Email</p>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900">
                        {editingEmployee.work_email || form.loginEmail || "—"}
                      </p>
                    </div>
                    <div>
                      <p className="text-xs font-medium text-slate-500">Portal Status</p>
                      <p className="mt-0.5 text-sm font-semibold text-slate-900">
                        {liveAccountStatus === "active"
                          ? "Active"
                          : liveAccountStatus === "pending_invitation"
                            ? "Invitation Pending"
                            : "Disabled"}
                      </p>
                    </div>
                  </div>
                  <div className="flex flex-wrap gap-2.5">
                    {liveAccountStatus !== "disabled" ? (
                      <ActionButton
                        type="button"
                        variant="ghost"
                        loading={accountActing}
                        loadingText="Sending..."
                        onClick={async () => {
                          setAccountActing(true);
                          try {
                            const r = await apiFetch("/api/employees", {
                              method: "PATCH",
                              body: JSON.stringify({
                                id: editingEmployee.id,
                                accountAction: "resend_invitation",
                                loginEmail: editingEmployee.work_email || form.loginEmail,
                              }),
                            });
                            if (!r.ok) {
                              const err = (await r.json()) as { error?: string };
                              showToast({ message: err.error ?? "Could not resend invitation.", tone: "error" });
                              return;
                            }
                            setLiveAccountStatus("pending_invitation");
                            showToast({ message: "Invitation sent successfully.", tone: "success" });
                            await onSaved();
                          } finally {
                            setAccountActing(false);
                          }
                        }}
                      >
                        Resend Invitation
                      </ActionButton>
                    ) : null}

                    {liveAccountStatus === "disabled" ? (
                      <ActionButton
                        type="button"
                        variant="primary"
                        loading={accountActing}
                        loadingText="Enabling..."
                        onClick={async () => {
                          setAccountActing(true);
                          try {
                            const r = await apiFetch("/api/employees", {
                              method: "PATCH",
                              body: JSON.stringify({
                                id: editingEmployee.id,
                                accountAction: "enable_portal_access",
                              }),
                            });
                            if (!r.ok) {
                              const err = (await r.json()) as { error?: string };
                              showToast({ message: err.error ?? "Failed to re-enable access.", tone: "error" });
                              return;
                            }
                            setLiveAccountStatus("active");
                            showToast({ message: "Portal access re-enabled.", tone: "success" });
                            await onSaved();
                          } finally {
                            setAccountActing(false);
                          }
                        }}
                      >
                        Re-enable Portal Access
                      </ActionButton>
                    ) : (
                      <ActionButton
                        type="button"
                        variant="danger"
                        loading={accountActing}
                        loadingText="Disabling..."
                        onClick={async () => {
                          setAccountActing(true);
                          try {
                            const r = await apiFetch("/api/employees", {
                              method: "PATCH",
                              body: JSON.stringify({
                                id: editingEmployee.id,
                                accountAction: "disable_portal",
                              }),
                            });
                            if (!r.ok) {
                              const err = (await r.json()) as { error?: string };
                              showToast({ message: err.error ?? "Failed to disable access.", tone: "error" });
                              return;
                            }
                            setLiveAccountStatus("disabled");
                            showToast({ message: "Portal access disabled. HR records preserved.", tone: "warning" });
                            await onSaved();
                          } finally {
                            setAccountActing(false);
                          }
                        }}
                      >
                        Disable Portal Access
                      </ActionButton>
                    )}
                  </div>
                </div>
              ) : (
                <div className="grid gap-4 rounded-xl border border-slate-200 bg-slate-50/70 p-4 md:grid-cols-2">
                  <div className="md:col-span-2">
                    <label className="inline-flex cursor-pointer items-center gap-2.5 text-sm font-semibold text-slate-800">
                      <input
                        type="checkbox"
                        checked={form.createPortalAccount}
                        onChange={(e) =>
                          setForm({
                            ...form,
                            createPortalAccount: e.target.checked,
                            loginEmail: form.loginEmail || form.workEmail,
                          })
                        }
                      />
                      Enable Employee Portal Account
                    </label>
                  </div>

                  {form.createPortalAccount ? (
                    <>
                      <div>
                        <label className="mb-1 block">Login Email *</label>
                        <input
                          type="email"
                          required
                          placeholder="employee@company.com"
                          value={form.loginEmail}
                          onChange={(e) =>
                            setForm({ ...form, loginEmail: e.target.value })
                          }
                          className="w-full"
                        />
                        {fieldErrors.loginEmail ? (
                          <p className="hr-field-error">{fieldErrors.loginEmail}</p>
                        ) : null}
                      </div>
                      <div>
                        <label className="mb-1 block">Access Role</label>
                        <Select
                          value={form.roleName}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              roleName: e.target.value as
                                | "employee"
                                | "line_manager"
                                | "hr_manager",
                            })
                          }
                          className="w-full"
                        >
                          <option value="employee">Employee</option>
                          <option value="line_manager">Line Manager</option>
                          {isHrAdmin ? (
                            <option value="hr_manager">HR Manager</option>
                          ) : null}
                        </Select>
                      </div>
                      <div>
                        <label className="mb-1 block">Activation Option</label>
                        <Select
                          value={form.accountStatus}
                          onChange={(e) =>
                            setForm({
                              ...form,
                              accountStatus: e.target.value as
                                | "active"
                                | "pending_invitation",
                            })
                          }
                          className="w-full"
                        >
                          <option value="pending_invitation">
                            Send Secure Invitation (Pending Invitation)
                          </option>
                          <option value="active">Activate Immediately</option>
                        </Select>
                      </div>

                      {editingEmployee ? (
                        <div className="flex items-end">
                          <ActionButton
                            type="button"
                            variant="primary"
                            loading={accountActing}
                            loadingText="Sending Invitation..."
                            onClick={async () => {
                              if (!validateStep("account")) return;
                              setAccountActing(true);
                              try {
                                const r = await apiFetch("/api/employees", {
                                  method: "PATCH",
                                  body: JSON.stringify({
                                    id: editingEmployee.id,
                                    accountAction: "enable_portal",
                                    loginEmail: form.loginEmail.trim(),
                                    roleName: form.roleName,
                                    accountStatus: form.accountStatus,
                                  }),
                                });
                                const json = (await r.json()) as {
                                  error?: string;
                                  employee?: { user_id?: string; account_status?: "active" | "pending_invitation" };
                                };
                                if (!r.ok) {
                                  showToast({ message: json.error ?? "Failed to enable portal account.", tone: "error" });
                                  return;
                                }
                                setLiveUserId(json.employee?.user_id ?? "linked");
                                setLiveAccountStatus(json.employee?.account_status ?? form.accountStatus);
                                showToast({ message: "Invitation sent successfully.", tone: "success" });
                                await onSaved();
                              } finally {
                                setAccountActing(false);
                              }
                            }}
                          >
                            Enable & Send Invitation
                          </ActionButton>
                        </div>
                      ) : null}
                    </>
                  ) : null}
                </div>
              )}
            </div>
          ) : null}

          {step === "salary" ? (
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-slate-900">
                4. Salary Information (HR Restricted)
              </h3>
              <p className="text-sm text-slate-600">
                Optional during initial registration. Uses exact {form.currency}{" "}
                ({getCurrencyConfig(form.currency).decimalPlaces}-decimal) arithmetic.
              </p>
              <div className="grid gap-4 md:grid-cols-3">
                <div>
                  <label className="mb-1 block">Currency</label>
                  <input readOnly value={form.currency} className="w-full" />
                </div>
                <div>
                  <label className="mb-1 block">Basic Salary ({form.currency})</label>
                  <input
                    placeholder="e.g. 850.00"
                    value={form.basicSalary}
                    onChange={(e) => setForm({ ...form, basicSalary: e.target.value })}
                    className="w-full font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block">Effective From</label>
                  <input
                    type="date"
                    value={form.effectiveFrom}
                    onChange={(e) => setForm({ ...form, effectiveFrom: e.target.value })}
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="mb-1 block">Housing Allowance ({form.currency})</label>
                  <input
                    placeholder="0.00"
                    value={form.housingAllowance}
                    onChange={(e) =>
                      setForm({ ...form, housingAllowance: e.target.value })
                    }
                    className="w-full font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block">Transport Allowance ({form.currency})</label>
                  <input
                    placeholder="0.00"
                    value={form.transportAllowance}
                    onChange={(e) =>
                      setForm({ ...form, transportAllowance: e.target.value })
                    }
                    className="w-full font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block">Other Allowances ({form.currency})</label>
                  <input
                    placeholder="0.00"
                    value={form.otherAllowances}
                    onChange={(e) =>
                      setForm({ ...form, otherAllowances: e.target.value })
                    }
                    className="w-full font-mono"
                  />
                </div>
                <div>
                  <label className="mb-1 block">Deductions ({form.currency})</label>
                  <input
                    placeholder="0.00"
                    value={form.deductions}
                    onChange={(e) => setForm({ ...form, deductions: e.target.value })}
                    className="w-full font-mono"
                  />
                </div>
              </div>
              {salaryPreview ? (
                <div className="grid gap-4 rounded-xl bg-slate-50 p-4 md:grid-cols-3">
                  <div>
                    <p className="text-xs text-slate-500">Gross Salary</p>
                    <p className="hr-num text-lg font-bold text-slate-900">
                      {formatCurrencyAmount(salaryPreview.totalEarnings, form.currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Total Deductions</p>
                    <p className="hr-num text-lg font-bold text-rose-700">
                      {formatCurrencyAmount(salaryPreview.totalDeductions, form.currency)}
                    </p>
                  </div>
                  <div>
                    <p className="text-xs text-slate-500">Estimated Net Salary</p>
                    <p className="hr-num text-lg font-bold text-emerald-700">
                      {formatCurrencyAmount(salaryPreview.netSalary, form.currency)}
                    </p>
                  </div>
                </div>
              ) : null}
            </div>
          ) : null}

          {step === "documents" ? (
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-slate-900">
                5. Employee Documents (Private Vault)
              </h3>
              <p className="text-sm text-slate-600">
                Attach Passport, Resident ID, Visa, Contract, or Certificates (PDF, JPG,
                PNG up to 10 MB).
              </p>

              <div className="grid gap-3 rounded-xl bg-slate-50 p-4 md:grid-cols-3">
                <div>
                  <label className="mb-1 block">Document Type</label>
                  <Select
                    value={docDraft.categoryId}
                    onChange={(e) =>
                      setDocDraft({ ...docDraft, categoryId: e.target.value })
                    }
                    className="w-full"
                  >
                    {docCategories.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.name}
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block">Document Number</label>
                  <input
                    placeholder="Optional"
                    value={docDraft.documentNumber}
                    onChange={(e) =>
                      setDocDraft({ ...docDraft, documentNumber: e.target.value })
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="mb-1 block">Expiry Date</label>
                  <input
                    type="date"
                    value={docDraft.expiryDate}
                    onChange={(e) =>
                      setDocDraft({ ...docDraft, expiryDate: e.target.value })
                    }
                    className="w-full"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="mb-1 block">Attachment</label>
                  <input
                    type="file"
                    accept=".pdf,.jpg,.jpeg,.png"
                    onChange={(e) =>
                      setDocDraft({ ...docDraft, file: e.target.files?.[0] ?? null })
                    }
                    className="w-full"
                  />
                </div>
                <div className="flex items-end">
                  <button
                    type="button"
                    disabled={!docDraft.file}
                    onClick={addDocumentToQueue}
                    className="btn-ghost w-full"
                  >
                    <Plus size={16} />
                    Attach Document
                  </button>
                </div>
              </div>

              {pendingDocs.length > 0 ? (
                <ul className="divide-y divide-slate-100 rounded-xl border border-slate-200 px-4">
                  {pendingDocs.map((d) => (
                    <li key={d.id} className="flex items-center justify-between py-3 text-sm">
                      <div>
                        <p className="font-medium text-slate-900">
                          {d.categoryName} · {d.file.name}
                        </p>
                        <p className="text-xs text-slate-500">
                          {d.documentNumber ? `No: ${d.documentNumber}` : "No number"} ·{" "}
                          {d.expiryDate ? `Expires ${d.expiryDate}` : "No expiry"}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setPendingDocs((prev) => prev.filter((x) => x.id !== d.id))
                        }
                        className="btn-ghost"
                        style={{ minHeight: 34, padding: "0 10px" }}
                      >
                        <Trash2 size={14} />
                      </button>
                    </li>
                  ))}
                </ul>
              ) : null}
            </div>
          ) : null}

          {step === "additional" ? (
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-slate-900">
                6. Additional Information (Optional)
              </h3>
              <div className="grid gap-4 md:grid-cols-2">
                <div>
                  <label className="mb-1 block">Skills</label>
                  <textarea
                    rows={2}
                    placeholder="e.g. Payroll, Bilingual EN/AR, Excel"
                    value={form.skills}
                    onChange={(e) => setForm({ ...form, skills: e.target.value })}
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="mb-1 block">Qualifications</label>
                  <textarea
                    rows={2}
                    placeholder="e.g. BSc Business Administration"
                    value={form.qualifications}
                    onChange={(e) =>
                      setForm({ ...form, qualifications: e.target.value })
                    }
                    className="w-full"
                  />
                </div>
                <div className="md:col-span-2">
                  <label className="mb-1 block">Previous Experience</label>
                  <textarea
                    rows={2}
                    placeholder="Summary of prior roles"
                    value={form.previousExperience}
                    onChange={(e) =>
                      setForm({ ...form, previousExperience: e.target.value })
                    }
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="mb-1 block">Notes</label>
                  <textarea
                    rows={2}
                    value={form.notes}
                    onChange={(e) => setForm({ ...form, notes: e.target.value })}
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="mb-1 block">Internal HR Remarks</label>
                  <textarea
                    rows={2}
                    value={form.hrRemarks}
                    onChange={(e) => setForm({ ...form, hrRemarks: e.target.value })}
                    className="w-full"
                  />
                </div>
              </div>
            </div>
          ) : null}

          {step === "review" ? (
            <div className="space-y-4">
              <h3 className="text-lg font-semibold text-slate-900">
                7. Review & Confirm
              </h3>
              <p className="text-sm text-slate-600">
                Verify all details before creating the employee record.
              </p>

              <div className="grid gap-4 md:grid-cols-2">
                <div className="rounded-xl border border-slate-200 p-4 text-sm">
                  <p className="font-semibold text-slate-900">Personal</p>
                  <p className="mt-2">Name: {form.fullName || "—"}</p>
                  <p>Phone: {form.phone || "—"}</p>
                  <p>Nationality: {form.nationality || "—"}</p>
                </div>
                <div className="rounded-xl border border-slate-200 p-4 text-sm">
                  <p className="font-semibold text-slate-900">Employment</p>
                  <p className="mt-2">Employee ID: {form.employeeCode}</p>
                  <p>Joining Date: {form.hireDate}</p>
                  <p>Department: {deptName}</p>
                  <p>Designation: {desigTitle}</p>
                  <p>Manager: {mgrName}</p>
                </div>
                <div className="rounded-xl border border-slate-200 p-4 text-sm">
                  <p className="font-semibold text-slate-900">Account & Access</p>
                  <p className="mt-2">
                    Portal Account: {form.createPortalAccount ? "Yes" : "No"}
                  </p>
                  {form.createPortalAccount ? (
                    <>
                      <p>Login Email: {form.loginEmail || form.workEmail}</p>
                      <p>Role: {form.roleName}</p>
                      <p>Status: {form.accountStatus}</p>
                    </>
                  ) : null}
                </div>
                <div className="rounded-xl border border-slate-200 p-4 text-sm">
                  <p className="font-semibold text-slate-900">Salary & Documents</p>
                  <p className="mt-2">
                    Net Salary:{" "}
                    {salaryPreview
                      ? `${salaryPreview.netSalary} ${form.currency}`
                      : "Not configured"}
                  </p>
                  <p>Documents Attached: {pendingDocs.length}</p>
                </div>
              </div>
            </div>
          ) : null}
        </div>

        {/* Footer */}
        <div className="flex flex-wrap items-center justify-between gap-3 border-t border-slate-200 bg-slate-50 px-6 py-4">
          <button
            type="button"
            onClick={stepIndex === 0 ? onClose : goPrev}
            className="btn-ghost"
          >
            {stepIndex === 0 ? (
              "Cancel"
            ) : (
              <>
                <ArrowLeft size={16} />
                Back
              </>
            )}
          </button>

          {step !== "review" ? (
            <button type="button" onClick={goNext} className="btn-primary">
              Next: {STEPS[stepIndex + 1]?.label.replace(/^\d+\.\s*/, "")}
              <ArrowRight size={16} />
            </button>
          ) : (
            <ActionButton
              type="button"
              variant="primary"
              loading={saving}
              loadingText="Saving..."
              onClick={() => void handleFinalSubmit()}
            >
              <Check size={16} />
              {editingEmployee ? "Save Employee Changes" : "Confirm & Create Employee"}
            </ActionButton>
          )}
        </div>
      </div>
    </div>
  );
}
