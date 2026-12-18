import { randomUUID } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { EmailTemplateId } from "@hr360/hr-core";

export const BREVO_SENDER_EMAIL =
  process.env.BREVO_SENDER_EMAIL?.trim() || "no-reply@hr360.digitalpetti.com";

export interface SendEmailInput {
  tenantId: string;
  recipientEmail: string;
  recipientName?: string;
  templateId: EmailTemplateId;
  locale?: "en" | "ar";
  relatedResource?: string;
  idempotencyKey?: string;
  isPlatformEmail?: boolean;
  variables?: Record<string, string | number | undefined>;
}

interface RenderedTemplate {
  subject: string;
  html: string;
}

function escapeHtml(v: string | number | undefined): string {
  return String(v ?? "")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function renderTemplate(
  templateId: EmailTemplateId,
  locale: "en" | "ar",
  companyName: string,
  vars: Record<string, string | number | undefined>
): RenderedTemplate {
  const isAr = locale === "ar";
  const dir = isAr ? "rtl" : "ltr";
  const recipient = escapeHtml(vars.recipientName ?? (isAr ? "الزميل العزيز" : "Team Member"));
  const safeCompany = escapeHtml(companyName);
  const actionUrl = vars.actionUrl ? String(vars.actionUrl) : "";
  const extra = escapeHtml(vars.message ?? vars.summary ?? "");

  const copyMap: Record<EmailTemplateId, { enTitle: string; arTitle: string; enBody: string; arBody: string; enCta?: string; arCta?: string }> = {
    hr_manager_invitation: {
      enTitle: `Welcome to HR360 — Activate ${safeCompany}`,
      arTitle: `مرحباً بك في HR360 — تفعيل حساب ${safeCompany}`,
      enBody: `You have been provisioned as the HR Manager for ${safeCompany} on HR360 by Digital Petti. Set your password to activate your company workspace.`,
      arBody: `تم تعيينك كمدير موارد بشرية لشركة ${safeCompany} على منصة HR360. يرجى تعيين كلمة المرور لتفعيل مساحة العمل.`,
      enCta: "Activate HR Manager Account",
      arCta: "تفعيل الحساب",
    },
    employee_invitation: {
      enTitle: `You're invited to ${safeCompany} HR360 Portal`,
      arTitle: `دعوة للانضمام إلى بوابة الموارد البشرية — ${safeCompany}`,
      enBody: `${safeCompany} has enabled your employee self-service portal on HR360. Use the link below to set your password and sign in.`,
      arBody: `قامت شركة ${safeCompany} بتفعيل حسابك في بوابة الموظفين على HR360. استخدم الرابط أدناه لتعيين كلمة المرور.`,
      enCta: "Set Password & Sign In",
      arCta: "تعيين كلمة المرور",
    },
    invitation_reminder: {
      enTitle: `Reminder: Activate your ${safeCompany} HR360 account`,
      arTitle: `تذكير: تفعيل حسابك في HR360 — ${safeCompany}`,
      enBody: `Your HR360 invitation for ${safeCompany} is still pending activation. Please activate your account before the link expires.`,
      arBody: `دعوتك للانضمام إلى ${safeCompany} لا تزال بانتظار التفعيل. يرجى تفعيل الحساب قبل انتهاء الصلاحية.`,
      enCta: "Activate Account",
      arCta: "تفعيل الحساب",
    },
    password_reset: {
      enTitle: "Reset your HR360 password",
      arTitle: "إعادة تعيين كلمة مرور HR360",
      enBody: "A password reset was requested for your HR360 account.",
      arBody: "تم طلب إعادة تعيين كلمة المرور لحسابك في HR360.",
      enCta: "Reset Password",
      arCta: "إعادة تعيين كلمة المرور",
    },
    account_activated: {
      enTitle: `Your ${safeCompany} HR360 account is active`,
      arTitle: `تم تفعيل حسابك في ${safeCompany}`,
      enBody: "Your employee portal access is now active.",
      arBody: "تم تفعيل وصولك إلى بوابة الموظفين بنجاح.",
    },
    account_disabled: {
      enTitle: `Portal access update — ${safeCompany}`,
      arTitle: `تحديث حالة الحساب — ${safeCompany}`,
      enBody: "Your HR360 portal access has been disabled by your HR Manager.",
      arBody: "تم إيقاف وصولك إلى بوابة HR360 من قبل مدير الموارد البشرية.",
    },
    leave_submitted: {
      enTitle: "New leave request submitted",
      arTitle: "تم تقديم طلب إجازة جديد",
      enBody: `A leave request has been submitted. ${extra}`,
      arBody: `تم تقديم طلب إجازة جديد. ${extra}`,
    },
    leave_approved: {
      enTitle: "Your leave request has been approved",
      arTitle: "تمت الموافقة على طلب الإجازة",
      enBody: `Your leave request has been approved. ${extra}`,
      arBody: `تمت الموافقة على طلب إجازتك. ${extra}`,
    },
    leave_rejected: {
      enTitle: "Update on your leave request",
      arTitle: "تحديث حول طلب الإجازة",
      enBody: `Your leave request was not approved. ${extra}`,
      arBody: `لم تتم الموافقة على طلب الإجازة. ${extra}`,
    },
    attendance_correction: {
      enTitle: "Attendance record updated",
      arTitle: "تم تحديث سجل الحضور",
      enBody: `An attendance verification or correction was recorded. ${extra}`,
      arBody: `تم تسجيل مراجعة أو تصحيح لسجل الحضور. ${extra}`,
    },
    payslip_available: {
      enTitle: `Payslip available — ${safeCompany}`,
      arTitle: `قسيمة الراتب متاحة — ${safeCompany}`,
      enBody: `Your latest payslip is now available in your HR360 portal. ${extra}`,
      arBody: `قسيمة راتبك متاحة الآن في بوابة الموظفين. ${extra}`,
    },
    document_expiry: {
      enTitle: `Document expiry reminder — ${safeCompany}`,
      arTitle: `تنبيه انتهاء صلاحية مستند — ${safeCompany}`,
      enBody: `A company or employee document is nearing expiry. ${extra}`,
      arBody: `أحد المستندات قريب من تاريخ الانتهاء. ${extra}`,
    },
    policy_acknowledgement: {
      enTitle: `Policy update — ${safeCompany}`,
      arTitle: `تحديث السياسات — ${safeCompany}`,
      enBody: `Please review the updated HR policy in HR360. ${extra}`,
      arBody: `يرجى مراجعة سياسة الموارد البشرية المحدثة. ${extra}`,
    },
    company_announcement: {
      enTitle: `Announcement from ${safeCompany}`,
      arTitle: `إعلان من ${safeCompany}`,
      enBody: extra || "A new company announcement has been published.",
      arBody: extra || "تم نشر إعلان جديد من الشركة.",
    },
    subscription_notification: {
      enTitle: `HR360 Workspace Notice — ${safeCompany}`,
      arTitle: `إشعار مساحة العمل — ${safeCompany}`,
      enBody: extra || "Important update regarding your HR360 workspace subscription.",
      arBody: extra || "تحديث هام بخصوص اشتراك مساحة العمل.",
    },
  };

  const entry = copyMap[templateId];
  const title = isAr ? entry.arTitle : entry.enTitle;
  const body = isAr ? entry.arBody : entry.enBody;
  const ctaLabel = isAr ? entry.arCta : entry.enCta;
  const footerNote = isAr
    ? "هذه رسالة آلية من نظام HR360. يرجى عدم الرد على هذا البريد الإلكتروني."
    : "This is an automated notification from HR360. Please do not reply to this email.";

  const html = `<!doctype html>
<html lang="${locale}" dir="${dir}">
<body style="margin:0;padding:24px;background:#f8fafc;font-family:system-ui,-apple-system,sans-serif;color:#0f172a;">
  <div style="max-width:560px;margin:0 auto;background:#ffffff;border-radius:16px;border:1px solid #e2e8f0;padding:28px;">
    <div style="font-size:13px;font-weight:700;color:#ea580c;margin-bottom:8px;">HR360 · ${safeCompany}</div>
    <h1 style="font-size:20px;margin:0 0 12px;">${title}</h1>
    <p style="font-size:14px;line-height:1.6;color:#334155;">${isAr ? `مرحباً ${recipient}،` : `Hello ${recipient},`}</p>
    <p style="font-size:14px;line-height:1.6;color:#334155;">${body}</p>
    ${
      actionUrl && ctaLabel
        ? `<div style="margin:22px 0;"><a href="${escapeHtml(actionUrl)}" style="display:inline-block;background:#f97316;color:#ffffff;text-decoration:none;font-weight:600;font-size:14px;padding:12px 22px;border-radius:10px;">${ctaLabel}</a></div>`
        : ""
    }
    <hr style="border:none;border-top:1px solid #e2e8f0;margin:22px 0;" />
    <p style="font-size:12px;color:#64748b;margin:0;">${footerNote}</p>
  </div>
</body>
</html>`;

  return { subject: title, html };
}

export async function enqueueAndSendEmail(
  supabase: SupabaseClient,
  input: SendEmailInput
): Promise<{
  jobId: string;
  status: "queued" | "accepted_by_provider" | "failed";
  providerMessageId?: string;
  error?: string;
}> {
  const locale = input.locale ?? "en";
  const idempotencyKey =
    input.idempotencyKey ?? `${input.tenantId}:${input.templateId}:${input.recipientEmail}:${randomUUID()}`;

  const { data: existing } = await supabase
    .from("email_jobs")
    .select("id, status, provider_message_id")
    .eq("idempotency_key", idempotencyKey)
    .maybeSingle();

  if (existing) {
    return {
      jobId: (existing as { id: string }).id,
      status: (existing as { status: "queued" | "accepted_by_provider" | "failed" }).status,
      providerMessageId: (existing as { provider_message_id?: string }).provider_message_id,
    };
  }

  const { data: settings } = await supabase
    .from("company_settings")
    .select("company_name, company_name_ar")
    .eq("tenant_id", input.tenantId)
    .limit(1)
    .maybeSingle();

  const companyName =
    (locale === "ar"
      ? (settings as { company_name_ar?: string | null } | null)?.company_name_ar
      : null) ??
    (settings as { company_name?: string } | null)?.company_name ??
    "HR360";

  const senderName = input.isPlatformEmail
    ? "Digital Petti HR360 Team"
    : `${companyName} HR Team via HR360`;

  const rendered = renderTemplate(input.templateId, locale, companyName, {
    ...input.variables,
    recipientName: input.recipientName,
  });

  // Never store raw activation URLs or tokens in persistent queue payload logs
  const safePayload = {
    hasActionUrl: Boolean(input.variables?.actionUrl),
    relatedResource: input.relatedResource ?? null,
  };

  const { data: jobRow, error: insertErr } = await supabase
    .from("email_jobs")
    .insert({
      tenant_id: input.tenantId,
      recipient_email: input.recipientEmail,
      recipient_name: input.recipientName ?? null,
      template_id: input.templateId,
      locale,
      related_resource: input.relatedResource ?? null,
      idempotency_key: idempotencyKey,
      payload: safePayload,
      status: "sending",
    })
    .select("id")
    .single();

  const jobId = (jobRow as { id?: string } | null)?.id ?? randomUUID();
  if (insertErr) {
    return { jobId, status: "failed", error: insertErr.message };
  }

  const brevoKey = process.env.BREVO_API_KEY?.trim();
  if (!brevoKey) {
    await supabase
      .from("email_jobs")
      .update({
        status: "queued",
        last_error: "BREVO_API_KEY not configured; queued for retry",
        updated_at: new Date().toISOString(),
      })
      .eq("id", jobId);
    return { jobId, status: "queued" };
  }

  try {
    const response = await fetch("https://api.brevo.com/v3/smtp/email", {
      method: "POST",
      headers: {
        "api-key": brevoKey,
        "Content-Type": "application/json",
        Accept: "application/json",
      },
      body: JSON.stringify({
        sender: { name: senderName, email: BREVO_SENDER_EMAIL },
        to: [
          {
            email: input.recipientEmail,
            name: input.recipientName ?? input.recipientEmail,
          },
        ],
        subject: rendered.subject,
        htmlContent: rendered.html,
      }),
    });

    if (!response.ok) {
      const errText = await response.text();
      const permanent = response.status === 400 || response.status === 404;
      await supabase
        .from("email_jobs")
        .update({
          status: "failed",
          retry_count: 1,
          next_retry_at: permanent
            ? null
            : new Date(Date.now() + 60_000).toISOString(),
          last_error: `Brevo HTTP ${response.status}: ${errText.slice(0, 200)}`,
          updated_at: new Date().toISOString(),
        })
        .eq("id", jobId);
      return { jobId, status: "failed", error: `Brevo HTTP ${response.status}` };
    }

    const json = (await response.json()) as { messageId?: string };
    await supabase
      .from("email_jobs")
      .update({
        status: "accepted_by_provider",
        provider_message_id: json.messageId ?? null,
        updated_at: new Date().toISOString(),
      })
      .eq("id", jobId);

    return {
      jobId,
      status: "accepted_by_provider",
      providerMessageId: json.messageId,
    };
  } catch (err) {
    const msg = err instanceof Error ? err.message : "Brevo request error";
    await supabase
      .from("email_jobs")
      .update({
        status: "failed",
        retry_count: 1,
        next_retry_at: new Date(Date.now() + 60_000).toISOString(),
        last_error: msg.slice(0, 200),
        updated_at: new Date().toISOString(),
      })
      .eq("id", jobId);
    return { jobId, status: "failed", error: msg };
  }
}
