import { describe, it } from "node:test";
import assert from "node:assert/strict";
import {
  ImportEmployeeRowSchema,
  ProvisionTenantSchema,
  resolveDeploymentMode,
} from "./index.js";

describe("HR360 V2.0 core contracts", () => {
  it("resolveDeploymentMode defaults to central_saas and recognizes dedicated_enterprise", () => {
    assert.equal(resolveDeploymentMode(undefined), "central_saas");
    assert.equal(resolveDeploymentMode(null), "central_saas");
    assert.equal(resolveDeploymentMode("central_saas"), "central_saas");
    assert.equal(
      resolveDeploymentMode("dedicated_enterprise"),
      "dedicated_enterprise"
    );
  });

  it("ProvisionTenantSchema validates tenant provisioning payloads", () => {
    const valid = ProvisionTenantSchema.safeParse({
      companyCode: "ACME_01",
      companyName: "Acme Holdings",
      deploymentModel: "central_saas",
      hrManagerName: "Fatima Al Harthy",
      hrManagerEmail: "fatima@acme.example",
      defaultCurrency: "OMR",
      defaultLanguage: "en",
    });
    assert.equal(valid.success, true);

    const invalid = ProvisionTenantSchema.safeParse({
      companyCode: "bad code!",
      companyName: "A",
      hrManagerName: "F",
      hrManagerEmail: "not-an-email",
    });
    assert.equal(invalid.success, false);
  });

  it("ImportEmployeeRowSchema validates Excel employee rows and rejects bad dates", () => {
    const valid = ImportEmployeeRowSchema.safeParse({
      employeeCode: "EMP-101",
      fullName: "Salim Al Balushi",
      phone: "+96891234567",
      hireDate: "2026-12-01",
      employmentType: "full_time",
      employmentStatus: "active",
      basicSalary: "650.000",
    });
    assert.equal(valid.success, true);

    const badDate = ImportEmployeeRowSchema.safeParse({
      employeeCode: "EMP-102",
      fullName: "Salim Al Balushi",
      phone: "+96891234567",
      hireDate: "01/12/2026",
    });
    assert.equal(badDate.success, false);
  });
});
