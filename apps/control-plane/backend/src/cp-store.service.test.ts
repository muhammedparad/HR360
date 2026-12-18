import test from "node:test";
import assert from "node:assert/strict";
import { CpStoreService } from "./cp-store.service";

test("Control Plane enforces nonce replay protection and credential rotation", () => {
  const store = new CpStoreService();
  const client = store.createClient({
    companyCode: "CLIENT_001",
    companyName: "Example Trading LLC",
    primaryContactName: "Ali",
    primaryContactEmail: "ali@example.om",
  });

  const { installation } = store.createInstallation({
    clientId: client.id,
    appUrl: "https://hr.example.om",
  });

  const reg = store.registerInstallation(installation.id, "1.0.0");
  assert.equal(
    store.verifyInstallationToken(installation.id, reg.installationToken),
    true
  );

  // Nonce replay protection
  const now = Date.now();
  assert.equal(store.consumeNonce("nonce-1", now), true);
  assert.equal(store.consumeNonce("nonce-1", now), false);
  assert.equal(store.consumeNonce("nonce-2", now - 400_000), false);

  // Credential rotation invalidates old token and activates new token
  const rotated = store.rotateInstallationKey(installation.id);
  assert.equal(
    store.verifyInstallationToken(installation.id, reg.installationToken),
    false
  );
  assert.equal(
    store.verifyInstallationToken(installation.id, rotated.installationToken),
    true
  );
});
