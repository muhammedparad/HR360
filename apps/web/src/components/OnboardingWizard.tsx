import React, { useEffect, useState } from "react";
import { ActionButton, Card } from "@hr360/ui";
import { SUPPORTED_CURRENCIES } from "@hr360/hr-core";
import { CheckCircle2, ChevronLeft, ChevronRight, Sparkles } from "lucide-react";
import { Select } from "./Select";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import type { Locale } from "../i18n/translations";

interface OnboardingWizardProps {
  locale: Locale;
  onCompleted: () => void;
}

const STEPS = [
  { id: 1, title: "Company Information", titleAr: "معلومات الشركة" },
  { id: 2, title: "HR Manager Profile", titleAr: "ملف مدير الموارد البشرية" },
  { id: 3, title: "Organisation Setup", titleAr: "إعداد الهيكل التنظيمي" },
  { id: 4, title: "Working Policies", titleAr: "سياسات العمل" },
  { id: 5, title: "HR Policies", titleAr: "سياسات الموارد البشرية" },
  { id: 6, title: "Final Review", titleAr: "المراجعة النهائية" },
];

export function OnboardingWizard({ locale, onCompleted }: OnboardingWizardProps) {
  const isAr = locale === "ar";
  const { apiFetch } = useAuth();
  const { showToast } = useToast();
  const [step, setStep] = useState(1);
  const [saving, setSaving] = useState(false);
  const [loading, setLoading] = useState(true);

  const [company, setCompany] = useState({
    companyName: "",
    companyNameAr: "",
    country: "OM",
    contactEmail: "",
    contactPhone: "",
    defaultCurrency: "OMR",
    defaultLanguage: "en" as "en" | "ar",
    timezone: "Asia/Muscat",
  });
  const [hrProfile, setHrProfile] = useState({
    fullName: "",
    designation: "HR Manager",
    department: "Human Resources",
    workEmail: "",
    phone: "",
    preferredLanguage: "en" as "en" | "ar",
  });
  const [org, setOrg] = useState({
    newDepartment: "",
    newDesignation: "",
    existingDepartments: [] as string[],
    existingDesignations: [] as string[],
  });
  const [workPolicy, setWorkPolicy] = useState({
    workingDays: "Sun–Thu",
    restDays: "Fri–Sat",
    workHoursPerDay: 8,
    graceMinutes: 15,
    overtimeEnabled: true,
  });
  const [hrPolicy, setHrPolicy] = useState({
    annualLeaveDays: 30,
    sickLeaveDays: 14,
    carryForward: true,
    docExpiryAlertDays: 30,
  });

  useEffect(() => {
    void (async () => {
      try {
        const res = await apiFetch("/api/onboarding");
        if (!res.ok) return;
        const json = (await res.json()) as {
          progress?: { current_step?: number; step_data?: Record<string, unknown> };
          companySettings?: {
            company_name?: string;
            company_name_ar?: string | null;
            default_currency?: string;
            default_language?: "en" | "ar";
            timezone?: string;
          } | null;
          departments?: Array<{ name: string }>;
          designations?: Array<{ title: string }>;
        };
        if (json.progress?.current_step) {
          setStep(json.progress.current_step);
        }
        const saved = json.progress?.step_data ?? {};
        if (saved.company) {
          setCompany((prev) => ({ ...prev, ...(saved.company as typeof prev) }));
        } else if (json.companySettings) {
          setCompany((prev) => ({
            ...prev,
            companyName: json.companySettings?.company_name ?? "",
            companyNameAr: json.companySettings?.company_name_ar ?? "",
            defaultCurrency: json.companySettings?.default_currency ?? "OMR",
            defaultLanguage: json.companySettings?.default_language ?? "en",
            timezone: json.companySettings?.timezone ?? "Asia/Muscat",
          }));
        }
        if (saved.hrProfile) {
          setHrProfile((prev) => ({ ...prev, ...(saved.hrProfile as typeof prev) }));
        }
        if (saved.workPolicy) {
          setWorkPolicy((prev) => ({ ...prev, ...(saved.workPolicy as typeof prev) }));
        }
        if (saved.hrPolicy) {
          setHrPolicy((prev) => ({ ...prev, ...(saved.hrPolicy as typeof prev) }));
        }
        setOrg((prev) => ({
          ...prev,
          existingDepartments: (json.departments ?? []).map((d) => d.name),
          existingDesignations: (json.designations ?? []).map((d) => d.title),
        }));
      } finally {
        setLoading(false);
      }
    })();
  }, []);

  async function persistStep(nextStep: number, markComplete = false) {
    setSaving(true);
    try {
      const res = await apiFetch("/api/onboarding", {
        method: "POST",
        body: JSON.stringify({
          currentStep: nextStep,
          markComplete,
          stepData: {
            company,
            hrProfile,
            org,
            workPolicy,
            hrPolicy,
          },
        }),
      });
      if (!res.ok) {
        showToast({ message: "Unable to save onboarding progress", tone: "error" });
        return false;
      }
      if (markComplete) {
        showToast({
          message: isAr ? "تم إكمال إعداد الشركة بنجاح" : "Company setup completed!",
          tone: "success",
        });
        onCompleted();
      } else {
        setStep(nextStep);
      }
      return true;
    } finally {
      setSaving(false);
    }
  }

  if (loading) {
    return (
      <Card title={isAr ? "جاري تحميل معالج الإعداد..." : "Loading setup wizard..."}>
        <p className="text-sm text-slate-500">Preparing your workspace setup...</p>
      </Card>
    );
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="rounded-2xl border border-orange-200/70 bg-orange-50/70 p-5">
        <div className="flex items-center gap-2 text-xs font-semibold uppercase tracking-wider text-orange-700">
          <Sparkles size={15} />
          {isAr ? "إعداد مساحة العمل الأولي" : "First-Time Workspace Setup"}
        </div>
        <h1 className="mt-1 text-2xl font-bold text-slate-900">
          {isAr ? "مرحباً بك في HR360" : "Welcome to HR360"}
        </h1>
        <p className="mt-1 text-sm text-slate-600">
          {isAr
            ? "أكمل هذه الخطوات الست لتفعيل مساحة عمل شركتك. يتم حفظ تقدمك تلقائياً."
            : "Complete these 6 steps to configure your company workspace. Progress auto-saves at every step."}
        </p>

        <div className="mt-4 grid grid-cols-3 gap-2 sm:grid-cols-6">
          {STEPS.map((s) => (
            <button
              key={s.id}
              type="button"
              onClick={() => setStep(s.id)}
              className={`rounded-xl px-2.5 py-2 text-start text-xs font-semibold transition-colors ${
                step === s.id
                  ? "bg-orange-500 text-white"
                  : s.id < step
                    ? "bg-emerald-50 text-emerald-700"
                    : "bg-white/80 text-slate-500"
              }`}
            >
              <div>Step {s.id}</div>
              <div className="truncate font-medium">
                {isAr ? s.titleAr : s.title}
              </div>
            </button>
          ))}
        </div>
      </div>

      <Card
        title={isAr ? STEPS[step - 1]!.titleAr : STEPS[step - 1]!.title}
        subtitle={`Step ${step} of 6`}
      >
        {step === 1 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block">Company Name *</label>
              <input
                required
                value={company.companyName}
                onChange={(e) => setCompany({ ...company, companyName: e.target.value })}
                className="w-full"
              />
            </div>
            <div>
              <label className="mb-1 block">Company Name (Arabic)</label>
              <input
                value={company.companyNameAr}
                onChange={(e) => setCompany({ ...company, companyNameAr: e.target.value })}
                className="w-full"
              />
            </div>
            <div>
              <label className="mb-1 block">Default Currency</label>
              <Select
                value={company.defaultCurrency}
                onChange={(e) => setCompany({ ...company, defaultCurrency: e.target.value })}
                className="w-full"
              >
                {SUPPORTED_CURRENCIES.map((c) => (
                  <option key={c.code} value={c.code}>
                    {c.code} — {c.name}
                  </option>
                ))}
              </Select>
            </div>
            <div>
              <label className="mb-1 block">Default Language</label>
              <Select
                value={company.defaultLanguage}
                onChange={(e) =>
                  setCompany({ ...company, defaultLanguage: e.target.value as "en" | "ar" })
                }
                className="w-full"
              >
                <option value="en">English (LTR)</option>
                <option value="ar">العربية (RTL)</option>
              </Select>
            </div>
            <div>
              <label className="mb-1 block">Contact Email</label>
              <input
                type="email"
                value={company.contactEmail}
                onChange={(e) => setCompany({ ...company, contactEmail: e.target.value })}
                className="w-full"
              />
            </div>
            <div>
              <label className="mb-1 block">Timezone</label>
              <input
                value={company.timezone}
                onChange={(e) => setCompany({ ...company, timezone: e.target.value })}
                className="w-full"
              />
            </div>
          </div>
        ) : null}

        {step === 2 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block">Full Name *</label>
              <input
                value={hrProfile.fullName}
                onChange={(e) => setHrProfile({ ...hrProfile, fullName: e.target.value })}
                className="w-full"
              />
            </div>
            <div>
              <label className="mb-1 block">Official Designation</label>
              <input
                value={hrProfile.designation}
                onChange={(e) => setHrProfile({ ...hrProfile, designation: e.target.value })}
                className="w-full"
              />
            </div>
            <div>
              <label className="mb-1 block">Work Email</label>
              <input
                type="email"
                value={hrProfile.workEmail}
                onChange={(e) => setHrProfile({ ...hrProfile, workEmail: e.target.value })}
                className="w-full"
              />
            </div>
            <div>
              <label className="mb-1 block">Contact Number</label>
              <input
                value={hrProfile.phone}
                onChange={(e) => setHrProfile({ ...hrProfile, phone: e.target.value })}
                className="w-full"
              />
            </div>
          </div>
        ) : null}

        {step === 3 ? (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div>
                <label className="mb-1 block">Add Department (optional)</label>
                <input
                  placeholder="e.g. Operations"
                  value={org.newDepartment}
                  onChange={(e) => setOrg({ ...org, newDepartment: e.target.value })}
                  className="w-full"
                />
              </div>
              <div>
                <label className="mb-1 block">Add Designation (optional)</label>
                <input
                  placeholder="e.g. HR Specialist"
                  value={org.newDesignation}
                  onChange={(e) => setOrg({ ...org, newDesignation: e.target.value })}
                  className="w-full"
                />
              </div>
            </div>
            <p className="text-xs text-slate-500">
              Configured departments: {org.existingDepartments.join(", ") || "Default"}.
              Designations: {org.existingDesignations.join(", ") || "Default"}.
            </p>
          </div>
        ) : null}

        {step === 4 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block">Working Days</label>
              <input
                value={workPolicy.workingDays}
                onChange={(e) => setWorkPolicy({ ...workPolicy, workingDays: e.target.value })}
                className="w-full"
              />
            </div>
            <div>
              <label className="mb-1 block">Rest Days</label>
              <input
                value={workPolicy.restDays}
                onChange={(e) => setWorkPolicy({ ...workPolicy, restDays: e.target.value })}
                className="w-full"
              />
            </div>
            <div>
              <label className="mb-1 block">Working Hours / Day</label>
              <input
                type="number"
                value={workPolicy.workHoursPerDay}
                onChange={(e) =>
                  setWorkPolicy({ ...workPolicy, workHoursPerDay: Number(e.target.value) })
                }
                className="w-full"
              />
            </div>
            <div>
              <label className="mb-1 block">Grace Period (minutes)</label>
              <input
                type="number"
                value={workPolicy.graceMinutes}
                onChange={(e) =>
                  setWorkPolicy({ ...workPolicy, graceMinutes: Number(e.target.value) })
                }
                className="w-full"
              />
            </div>
          </div>
        ) : null}

        {step === 5 ? (
          <div className="grid gap-4 sm:grid-cols-2">
            <div>
              <label className="mb-1 block">Annual Leave Entitlement (days)</label>
              <input
                type="number"
                value={hrPolicy.annualLeaveDays}
                onChange={(e) =>
                  setHrPolicy({ ...hrPolicy, annualLeaveDays: Number(e.target.value) })
                }
                className="w-full"
              />
            </div>
            <div>
              <label className="mb-1 block">Sick Leave Entitlement (days)</label>
              <input
                type="number"
                value={hrPolicy.sickLeaveDays}
                onChange={(e) =>
                  setHrPolicy({ ...hrPolicy, sickLeaveDays: Number(e.target.value) })
                }
                className="w-full"
              />
            </div>
            <div>
              <label className="mb-1 block">Document Expiry Alert Window (days)</label>
              <input
                type="number"
                value={hrPolicy.docExpiryAlertDays}
                onChange={(e) =>
                  setHrPolicy({ ...hrPolicy, docExpiryAlertDays: Number(e.target.value) })
                }
                className="w-full"
              />
            </div>
          </div>
        ) : null}

        {step === 6 ? (
          <div className="space-y-3 rounded-xl bg-slate-50 p-4 text-sm">
            <p>
              <strong>Company:</strong> {company.companyName || "Configured Company"} (
              {company.defaultCurrency})
            </p>
            <p>
              <strong>HR Manager:</strong> {hrProfile.fullName || "HR Manager"} ·{" "}
              {hrProfile.designation}
            </p>
            <p>
              <strong>Working Schedule:</strong> {workPolicy.workingDays} ·{" "}
              {workPolicy.workHoursPerDay}h/day
            </p>
            <p>
              <strong>Leave & Compliance:</strong> {hrPolicy.annualLeaveDays} annual days ·{" "}
              {hrPolicy.docExpiryAlertDays}d document alert
            </p>
          </div>
        ) : null}

        <div className="mt-6 flex items-center justify-between gap-3">
          <button
            type="button"
            disabled={step === 1 || saving}
            onClick={() => setStep((s) => Math.max(1, s - 1))}
            className="btn-ghost"
          >
            <ChevronLeft size={16} className="rtl:rotate-180" />
            {isAr ? "السابق" : "Back"}
          </button>

          {step < 6 ? (
            <ActionButton
              type="button"
              variant="primary"
              loading={saving}
              loadingText={isAr ? "جارٍ الحفظ..." : "Saving..."}
              onClick={() => void persistStep(step + 1, false)}
            >
              {isAr ? "حفظ ومتابعة" : "Save & Continue"}
              <ChevronRight size={16} className="rtl:rotate-180" />
            </ActionButton>
          ) : (
            <ActionButton
              type="button"
              variant="primary"
              loading={saving}
              loadingText={isAr ? "جارٍ التفعيل..." : "Completing..."}
              onClick={() => void persistStep(6, true)}
            >
              <CheckCircle2 size={16} />
              {isAr ? "تأكيد وإكمال الإعداد" : "Complete Setup"}
            </ActionButton>
          )}
        </div>
      </Card>
    </div>
  );
}
