import { TelemetryEvent, TelemetryEventSchema } from "@hr360/hr-core";

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/g;
const PHONE_RE = /(?:\+?\d[\d\s-]{6,}\d)/g;
const SQL_DETAIL_RE = /DETAIL:\s*Key\s*\([^)]+\)=\([^)]+\)/gi;
const BEARER_RE = /Bearer\s+[A-Za-z0-9._-]+/gi;

/**
 * Strips potential PII, tokens, and SQL row values before any telemetry leaves
 * the client installation.
 */
export function sanitizeTelemetryMessage(raw: string): string {
  return raw
    .replace(BEARER_RE, "Bearer [REDACTED]")
    .replace(SQL_DETAIL_RE, "DETAIL: Key ([REDACTED])=([REDACTED])")
    .replace(EMAIL_RE, "[REDACTED_EMAIL]")
    .replace(PHONE_RE, "[REDACTED_PHONE]")
    .slice(0, 500);
}

/**
 * Builds and validates a strictly allowlisted telemetry event.
 * Drops any extra properties to prevent accidental HR PII leakage.
 */
export function buildAllowlistedEvent(input: {
  appVersion: string;
  serviceName: string;
  errorCode: string;
  severity: "info" | "warning" | "error" | "critical";
  message: string;
  deploymentId?: string;
  occurredAt?: string;
}): TelemetryEvent {
  return TelemetryEventSchema.parse({
    appVersion: input.appVersion,
    serviceName: input.serviceName,
    errorCode: input.errorCode,
    severity: input.severity,
    sanitizedMessage: sanitizeTelemetryMessage(input.message),
    deploymentId: input.deploymentId,
    occurredAt: input.occurredAt ?? new Date().toISOString(),
  });
}

/**
 * Non-blocking heartbeat push to the Digital Petti Control Plane.
 * Never throws or blocks normal HR360 operations if Control Plane is offline.
 */
export async function sendControlPlaneHeartbeat(params: {
  controlPlaneUrl?: string;
  installationId?: string;
  installationToken?: string;
  telemetryOptIn: boolean;
  payload: {
    appVersion: string;
    status: "healthy" | "degraded" | "down";
    dbConnected: boolean;
    responseTimeMs: number;
  };
}): Promise<{ synced: boolean; reason?: string }> {
  if (!params.telemetryOptIn) {
    return { synced: false, reason: "telemetry_opt_out" };
  }
  if (
    !params.controlPlaneUrl ||
    !params.installationId ||
    !params.installationToken
  ) {
    return { synced: false, reason: "control_plane_not_configured" };
  }

  try {
    const controller = new AbortController();
    const timeout = setTimeout(() => controller.abort(), 3000);
    const targetUrl = new URL(
      `/v1/installations/${params.installationId}/health`,
      params.controlPlaneUrl
    );
    const res = await fetch(targetUrl, {
        method: "POST",
        headers: {
          "Content-Type": "application/json",
          Authorization: `Bearer ${params.installationToken}`,
          "X-Installation-Id": params.installationId,
          "X-Timestamp": String(Date.now()),
          "X-Nonce": crypto.randomUUID(),
        },
        body: JSON.stringify({
          ...params.payload,
          checkedAt: new Date().toISOString(),
        }),
        signal: controller.signal,
      }
    );
    clearTimeout(timeout);
    return res.ok
      ? { synced: true }
      : { synced: false, reason: `http_${res.status}` };
  } catch {
    return { synced: false, reason: "control_plane_unreachable" };
  }
}
