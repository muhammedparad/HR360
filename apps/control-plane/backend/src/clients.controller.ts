import {
  BadRequestException,
  Body,
  Controller,
  Get,
  NotFoundException,
  Param,
  Post,
} from "@nestjs/common";
import { ProvisionTenantSchema } from "@hr360/hr-core";
import { CpStoreService } from "./cp-store.service";

@Controller()
export class ClientsController {
  constructor(private readonly store: CpStoreService) {}

  @Get("clients")
  listClients() {
    return { clients: this.store.clients };
  }

  @Post("clients")
  createClient(
    @Body()
    body: {
      companyCode: string;
      companyName: string;
      primaryContactName: string;
      primaryContactEmail: string;
      country?: string;
      deploymentModel?: "central_saas" | "dedicated_enterprise";
      subscriptionPlan?: string;
    }
  ) {
    const client = this.store.createClient(body);
    return { client };
  }

  @Post("clients/provision")
  async provisionTenant(@Body() body: unknown) {
    const parsed = ProvisionTenantSchema.safeParse(body);
    if (!parsed.success) {
      throw new BadRequestException(parsed.error.flatten());
    }
    const data = parsed.data;
    const existing = this.store.clients.find(
      (c) => c.companyCode.toLowerCase() === data.companyCode.toLowerCase()
    );
    if (existing) {
      return {
        client: existing,
        alreadyExists: true,
        message: "Tenant preserved; use retry-invite if activation email failed.",
      };
    }

    const client = this.store.createClient({
      companyCode: data.companyCode.toUpperCase(),
      companyName: data.companyName,
      primaryContactName: data.hrManagerName,
      primaryContactEmail: data.hrManagerEmail,
      country: data.country,
      deploymentModel: data.deploymentModel,
      subscriptionPlan: data.subscriptionPlan,
    });

    const inviteResult = await this.dispatchHrInvitationEmail(client);
    client.invitationStatus = inviteResult.ok ? "sent" : "failed";
    client.lastError = inviteResult.error;

    this.store.logAudit(
      "super_admin",
      "tenant.provisioned",
      "clients",
      client.id,
      inviteResult.ok ? "success" : "partial_email_failed"
    );

    return {
      client,
      invitationSent: inviteResult.ok,
      error: inviteResult.error,
    };
  }

  @Post("clients/:id/retry-invite")
  async retryInvite(@Param("id") id: string) {
    const client = this.store.clients.find((c) => c.id === id);
    if (!client) throw new NotFoundException("Tenant not found");

    const inviteResult = await this.dispatchHrInvitationEmail(client);
    client.invitationStatus = inviteResult.ok ? "sent" : "failed";
    client.lastError = inviteResult.error;

    this.store.logAudit(
      "super_admin",
      "tenant.invitation_retried",
      "clients",
      client.id,
      inviteResult.ok ? "success" : "failed"
    );

    return { client, invitationSent: inviteResult.ok, error: inviteResult.error };
  }

  @Post("clients/:id/status")
  updateStatus(
    @Param("id") id: string,
    @Body() body: { workspaceStatus: "active" | "suspended" | "archived" }
  ) {
    const client = this.store.clients.find((c) => c.id === id);
    if (!client) throw new NotFoundException("Tenant not found");
    client.workspaceStatus = body.workspaceStatus;
    client.status = body.workspaceStatus;
    this.store.logAudit(
      "super_admin",
      "tenant.status_updated",
      "clients",
      client.id,
      "success"
    );
    return { client };
  }

  @Get("email-ops")
  getEmailOps() {
    const total = this.store.emailOps.length;
    const sent = this.store.emailOps.filter((e) => e.status === "sent" || e.status === "delivered").length;
    const failed = this.store.emailOps.filter((e) => e.status === "failed" || e.status === "bounced").length;
    return {
      summary: { total, sent, failed, queued: total - sent - failed },
      events: this.store.emailOps,
    };
  }

  private async dispatchHrInvitationEmail(client: {
    companyCode: string;
    companyName: string;
    primaryContactName: string;
    primaryContactEmail: string;
  }): Promise<{ ok: boolean; error?: string }> {
    const brevoKey = process.env.BREVO_API_KEY?.trim();
    const senderEmail =
      process.env.BREVO_SENDER_EMAIL?.trim() || "no-reply@hr360.digitalpetti.com";

    if (!brevoKey) {
      this.store.recordEmailOp({
        tenantCode: client.companyCode,
        templateId: "hr_manager_invitation",
        status: "queued",
        error: "BREVO_API_KEY not configured",
      });
      return { ok: false, error: "BREVO_API_KEY not configured; kept pending for retry." };
    }

    try {
      const appUrl = process.env.PUBLIC_HR360_URL ?? "https://hr360-ten.vercel.app";
      const res = await fetch("https://api.brevo.com/v3/smtp/email", {
        method: "POST",
        headers: {
          "api-key": brevoKey,
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          sender: { name: "Digital Petti HR360 Team", email: senderEmail },
          to: [{ email: client.primaryContactEmail, name: client.primaryContactName }],
          subject: `Welcome to HR360 — Activate ${client.companyName}`,
          htmlContent: `<p>Hello ${client.primaryContactName},</p><p>Your company workspace <strong>${client.companyName}</strong> (${client.companyCode}) has been provisioned on HR360 by Digital Petti.</p><p><a href="${appUrl}">Open HR360 Workspace</a></p><p style="color:#64748b;font-size:12px;">Automated platform notification. Do not reply.</p>`,
        }),
      });
      if (!res.ok) {
        this.store.recordEmailOp({
          tenantCode: client.companyCode,
          templateId: "hr_manager_invitation",
          status: "failed",
          error: `Brevo HTTP ${res.status}`,
        });
        return { ok: false, error: `Brevo HTTP ${res.status}` };
      }
      this.store.recordEmailOp({
        tenantCode: client.companyCode,
        templateId: "hr_manager_invitation",
        status: "sent",
      });
      return { ok: true };
    } catch (err) {
      const msg = err instanceof Error ? err.message : "Network error";
      this.store.recordEmailOp({
        tenantCode: client.companyCode,
        templateId: "hr_manager_invitation",
        status: "failed",
        error: msg,
      });
      return { ok: false, error: msg };
    }
  }
}
