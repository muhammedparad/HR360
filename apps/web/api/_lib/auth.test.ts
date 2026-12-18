import test from "node:test";
import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import {
  ApiError,
  assertActiveTenant,
  assertHasAnyRole,
  assertSameTenant,
  extractBearerToken,
  sha256Hex,
  verifyOperatorSignature,
  type AuthContext,
} from "./auth.js";
import type { VercelRequest } from "@vercel/node";

test("extractBearerToken parses valid Bearer header and rejects missing/malformed", () => {
  const valid = { headers: { authorization: "Bearer abc.123.xyz" } } as unknown as VercelRequest;
  assert.equal(extractBearerToken(valid), "abc.123.xyz");

  const empty = { headers: {} } as unknown as VercelRequest;
  assert.equal(extractBearerToken(empty), null);

  const basic = { headers: { authorization: "Basic 123" } } as unknown as VercelRequest;
  assert.equal(extractBearerToken(basic), null);
});

test("assertHasAnyRole blocks unauthorized privilege escalation with 403", () => {
  const employeeAuth: AuthContext = {
    userId: "u1",
    email: "emp@example.om",
    roles: ["employee" as const],
    employeeId: "e1",
    tenantId: "t1",
    tenantStatus: "active",
    deploymentModel: "central_saas",
    setupCompleted: true,
  };

  assert.throws(
    () => assertHasAnyRole(employeeAuth, ["hr_manager"]),
    (err: unknown) => err instanceof ApiError && err.statusCode === 403
  );

  assert.doesNotThrow(() =>
    assertHasAnyRole(employeeAuth, ["employee", "hr_manager"])
  );
});

test("sha256Hex produces deterministic 64-char hex digest for break-glass tokens", () => {
  const digest = sha256Hex("secret-token");
  assert.equal(digest.length, 64);
  assert.equal(digest, sha256Hex("secret-token"));
  assert.notEqual(digest, sha256Hex("other-token"));
});

test("verifyOperatorSignature cryptographically validates Digital Petti operator identity", () => {
  const secret = "cp-signing-secret-test";
  const grantId = "11111111-1111-1111-1111-111111111111";
  const operatorEmail = "ops@digitalpetti.com";
  const sig = createHmac("sha256", secret)
    .update(`${grantId}:${operatorEmail}`)
    .digest("hex");

  assert.equal(
    verifyOperatorSignature({
      grantId,
      operatorEmail,
      signatureHex: sig,
      signingSecret: secret,
    }),
    true
  );

  assert.equal(
    verifyOperatorSignature({
      grantId,
      operatorEmail: "attacker@evil.com",
      signatureHex: sig,
      signingSecret: secret,
    }),
    false
  );
});

test("assertSameTenant and assertActiveTenant block cross-tenant and suspended access", () => {
  const tenantAAuth: AuthContext = {
    userId: "u1",
    email: "hr@companya.om",
    roles: ["hr_manager"],
    employeeId: "e1",
    tenantId: "tenant-a",
    tenantStatus: "active",
    deploymentModel: "central_saas",
    setupCompleted: true,
  };

  assert.equal(assertActiveTenant(tenantAAuth), "tenant-a");
  assert.doesNotThrow(() => assertSameTenant(tenantAAuth, "tenant-a"));

  assert.throws(
    () => assertSameTenant(tenantAAuth, "tenant-b"),
    (err: unknown) => err instanceof ApiError && err.statusCode === 403
  );

  const suspendedAuth: AuthContext = {
    ...tenantAAuth,
    tenantStatus: "suspended",
  };
  assert.throws(
    () => assertActiveTenant(suspendedAuth),
    (err: unknown) => err instanceof ApiError && err.statusCode === 403
  );
});
