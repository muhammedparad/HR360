import { createHash, randomBytes, randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import type { TelemetryEvent } from "@hr360/hr-core";

export interface ClientRecord {
  id: string;
  companyCode: string;
  companyName: string;
  primaryContactName: string;
  primaryContactEmail: string;
  country: string;
  status: string;
  deploymentModel: "central_saas" | "dedicated_enterprise";
  subscriptionPlan: string;
  workspaceStatus: string;
  invitationStatus: "pending" | "sent" | "failed" | "activated";
  setupCompleted: boolean;
  lastError?: string;
  createdAt: string;
}

export interface EmailOpRecord {
  id: string;
  tenantCode: string;
  templateId: string;
  status: "queued" | "sent" | "delivered" | "bounced" | "failed";
  error?: string;
  createdAt: string;
}

export interface InstallationRecord {
  id: string;
  clientId: string;
  environment: string;
  hostingProvider: string;
  appUrl: string;
  supabaseRegion: string;
  currentVersion: string | null;
  connectionStatus: "pending" | "connected" | "disconnected" | "revoked";
  lastHealthStatus: "healthy" | "degraded" | "down" | "unknown";
  lastHealthCheckAt: string | null;
}

export interface ReleaseRecord {
  id: string;
  version: string;
  changelog: string;
  migrationVersion: string;
  artifactRef: string;
  status: string;
  createdAt: string;
}

export interface DeploymentJobRecord {
  id: string;
  installationId: string;
  releaseVersion: string;
  mode: "manual" | "automated";
  status: string;
  startedAt: string;
}

export interface AuditEventRecord {
  id: string;
  actorRole: string;
  action: string;
  targetType: string;
  targetId: string;
  result: string;
  createdAt: string;
}

@Injectable()
export class CpStoreService {
  readonly clients: ClientRecord[] = [];
  readonly installations: InstallationRecord[] = [];
  readonly releases: ReleaseRecord[] = [
    {
      id: randomUUID(),
      version: "1.0.0",
      changelog: "HR360 MVP v1.0 (Core HR, Attendance, Leave, EN/AR RTL)",
      migrationVersion: "20261216000002",
      artifactRef: "v1.0.0",
      status: "approved",
      createdAt: new Date().toISOString(),
    },
  ];
  readonly deployments: DeploymentJobRecord[] = [];
  readonly telemetryEvents: (TelemetryEvent & { id: string })[] = [];
  readonly auditEvents: AuditEventRecord[] = [];
  readonly emailOps: EmailOpRecord[] = [];
  private readonly keyHashes = new Map<string, string>();
  private readonly seenNonces = new Map<string, number>();

  verifyInstallationToken(installationId: string, token: string): boolean {
    const storedHash = this.keyHashes.get(installationId);
    if (!storedHash) return false;
    return storedHash === this.sha256(token);
  }

  consumeNonce(nonce: string, timestampMs: number): boolean {
    const now = Date.now();
    if (Math.abs(now - timestampMs) > 300_000) {
      return false;
    }
    // Prune expired nonces
    for (const [key, exp] of this.seenNonces.entries()) {
      if (exp < now) this.seenNonces.delete(key);
    }
    if (this.seenNonces.has(nonce)) {
      return false;
    }
    this.seenNonces.set(nonce, now + 300_000);
    return true;
  }

  createClient(input: {
    companyCode: string;
    companyName: string;
    primaryContactName: string;
    primaryContactEmail: string;
    country?: string;
    deploymentModel?: "central_saas" | "dedicated_enterprise";
    subscriptionPlan?: string;
  }): ClientRecord {
    const rec: ClientRecord = {
      id: randomUUID(),
      companyCode: input.companyCode,
      companyName: input.companyName,
      primaryContactName: input.primaryContactName,
      primaryContactEmail: input.primaryContactEmail,
      country: input.country ?? "OM",
      status: "onboarding",
      deploymentModel: input.deploymentModel ?? "central_saas",
      subscriptionPlan: input.subscriptionPlan ?? "standard",
      workspaceStatus: "pending_hr_activation",
      invitationStatus: "pending",
      setupCompleted: false,
      createdAt: new Date().toISOString(),
    };
    this.clients.push(rec);
    this.logAudit("super_admin", "client.created", "clients", rec.id, "success");
    return rec;
  }

  recordEmailOp(entry: Omit<EmailOpRecord, "id" | "createdAt">) {
    this.emailOps.unshift({
      id: randomUUID(),
      ...entry,
      createdAt: new Date().toISOString(),
    });
    if (this.emailOps.length > 200) {
      this.emailOps.length = 200;
    }
  }

  createInstallation(input: {
    clientId: string;
    appUrl: string;
    supabaseRegion?: string;
    hostingProvider?: string;
  }) {
    const enrollmentToken = randomBytes(20).toString("hex");
    const rec: InstallationRecord = {
      id: randomUUID(),
      clientId: input.clientId,
      environment: "production",
      hostingProvider: input.hostingProvider ?? "vercel",
      appUrl: input.appUrl,
      supabaseRegion: input.supabaseRegion ?? "me-central-1",
      currentVersion: null,
      connectionStatus: "pending",
      lastHealthStatus: "unknown",
      lastHealthCheckAt: null,
    };
    this.installations.push(rec);
    this.keyHashes.set(rec.id, this.sha256(enrollmentToken));
    this.logAudit(
      "super_admin",
      "installation.created",
      "installations",
      rec.id,
      "success"
    );
    return { installation: rec, enrollmentToken };
  }

  registerInstallation(id: string, initialVersion: string) {
    const inst = this.installations.find((i) => i.id === id);
    if (inst) {
      inst.connectionStatus = "connected";
      inst.currentVersion = initialVersion;
    }
    const keyId = `key_${randomBytes(6).toString("hex")}`;
    const installationToken = randomBytes(24).toString("hex");
    this.keyHashes.set(id, this.sha256(installationToken));
    this.logAudit(
      "installation",
      "installation.registered",
      "installations",
      id,
      "success"
    );
    return { keyId, installationToken, rotateAfterDays: 30 };
  }

  rotateInstallationKey(id: string) {
    const keyId = `key_${randomBytes(6).toString("hex")}`;
    const installationToken = randomBytes(24).toString("hex");
    this.keyHashes.set(id, this.sha256(installationToken));
    this.logAudit(
      "installation",
      "installation.key_rotated",
      "installations",
      id,
      "success"
    );
    return {
      keyId,
      installationToken,
      previousKeyExpiresAt: new Date(Date.now() + 3600 * 1000).toISOString(),
    };
  }

  recordHealth(
    id: string,
    payload: {
      appVersion: string;
      status: "healthy" | "degraded" | "down";
    }
  ) {
    const inst = this.installations.find((i) => i.id === id);
    if (inst) {
      inst.currentVersion = payload.appVersion;
      inst.lastHealthStatus = payload.status;
      inst.lastHealthCheckAt = new Date().toISOString();
      inst.connectionStatus = "connected";
    }
  }

  recordTelemetry(events: TelemetryEvent[]) {
    for (const evt of events) {
      this.telemetryEvents.unshift({ id: randomUUID(), ...evt });
    }
    if (this.telemetryEvents.length > 200) {
      this.telemetryEvents.length = 200;
    }
  }

  getOverview() {
    return {
      registeredClients: this.clients.length,
      totalInstallations: this.installations.length,
      healthyInstallations: this.installations.filter(
        (i) => i.lastHealthStatus === "healthy"
      ).length,
      latestRelease: this.releases[0]?.version ?? "1.0.0",
      recentErrors: this.telemetryEvents.length,
    };
  }

  logAudit(
    actorRole: string,
    action: string,
    targetType: string,
    targetId: string,
    result: string
  ) {
    this.auditEvents.unshift({
      id: randomUUID(),
      actorRole,
      action,
      targetType,
      targetId,
      result,
      createdAt: new Date().toISOString(),
    });
  }

  private sha256(val: string): string {
    return createHash("sha256").update(val).digest("hex");
  }
}
