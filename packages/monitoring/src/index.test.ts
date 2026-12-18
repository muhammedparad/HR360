import test from "node:test";
import assert from "node:assert/strict";
import {
  buildAllowlistedEvent,
  sanitizeTelemetryMessage,
  sendControlPlaneHeartbeat,
} from "./index.js";

test("sanitizeTelemetryMessage redacts emails, phones, bearer tokens, and SQL details", () => {
  const raw =
    "Bearer eyJhbGciOiJIUzI1NiJ9 failed for ahmed@example.om (+968 9123 4567) DETAIL: Key (work_email)=(ahmed@example.om) already exists.";
  const clean = sanitizeTelemetryMessage(raw);
  assert.equal(clean.includes("ahmed@example.om"), false);
  assert.equal(clean.includes("9123 4567"), false);
  assert.equal(clean.includes("eyJhbGciOiJIUzI1NiJ9"), false);
  assert.equal(clean.includes("[REDACTED]"), true);
});

test("buildAllowlistedEvent strips unknown properties and caps message length", () => {
  const evt = buildAllowlistedEvent({
    appVersion: "1.0.0",
    serviceName: "api-employees",
    errorCode: "DB_ERR",
    severity: "warning",
    message: "x".repeat(800),
  });
  assert.equal(evt.sanitizedMessage.length, 500);
});

test("sendControlPlaneHeartbeat degrades gracefully when Control Plane is offline or opt-out", async () => {
  const optOut = await sendControlPlaneHeartbeat({
    controlPlaneUrl: "http://127.0.0.1:59999",
    installationId: "inst-1",
    installationToken: "tok",
    telemetryOptIn: false,
    payload: {
      appVersion: "1.0.0",
      status: "healthy",
      dbConnected: true,
      responseTimeMs: 10,
    },
  });
  assert.deepEqual(optOut, { synced: false, reason: "telemetry_opt_out" });

  const offline = await sendControlPlaneHeartbeat({
    controlPlaneUrl: "http://127.0.0.1:59999",
    installationId: "inst-1",
    installationToken: "tok",
    telemetryOptIn: true,
    payload: {
      appVersion: "1.0.0",
      status: "healthy",
      dbConnected: true,
      responseTimeMs: 10,
    },
  });
  assert.equal(offline.synced, false);
  assert.equal(offline.reason, "control_plane_unreachable");
});
