import test from "node:test";
import assert from "node:assert/strict";
import {
  calculateLeaveDays,
  canTransitionPayrollPeriod,
  CompanySettingsUpdateSchema,
  computePayrollTotals,
  CreateDocumentSchema,
  CreateEmployeeSchema,
  formatMinorUnits,
  getCurrencyDecimals,
  TelemetryBatchSchema,
  toMinorUnits,
} from "./index.js";

test("OMR uses 3 decimal places (baisa) and formats accurately", () => {
  assert.equal(getCurrencyDecimals("OMR"), 3);
  assert.equal(formatMinorUnits(1250500, "OMR"), "1250.500 OMR");
  assert.equal(formatMinorUnits(-50, "OMR"), "-0.050 OMR");
  assert.equal(getCurrencyDecimals("USD"), 2);
  assert.equal(formatMinorUnits(1999, "USD"), "19.99 USD");
});

test("TelemetryBatchSchema rejects unknown fields (strict allowlist)", () => {
  const result = TelemetryBatchSchema.safeParse({
    events: [
      {
        appVersion: "1.0.0",
        serviceName: "api-employees",
        errorCode: "ERR_TEST",
        severity: "error",
        sanitizedMessage: "Something failed",
        occurredAt: "2026-12-16T12:00:00Z",
        employeeName: "Should Be Rejected",
      },
    ],
  });
  assert.equal(result.success, false);
});

test("CompanySettingsUpdateSchema validates color hex and modules", () => {
  const valid = CompanySettingsUpdateSchema.safeParse({
    companyName: "Example Trading LLC",
    companyNameAr: "شركة المثال للتجارة",
    branding: { primaryColor: "#183B56" },
    languages: ["en", "ar"],
    defaultLanguage: "en",
    defaultCurrency: "OMR",
    modules: { attendance: true, leave: true, payroll: false },
    telemetryOptIn: false,
    changeReason: "Initial setup",
  });
  assert.equal(valid.success, true);

  const invalidColor = CompanySettingsUpdateSchema.safeParse({
    companyName: "Example",
    branding: { primaryColor: "not-a-hex" },
    languages: ["en"],
    defaultLanguage: "en",
    modules: { attendance: true, leave: true, payroll: false },
  });
  assert.equal(invalidColor.success, false);
});

test("CreateEmployeeSchema enforces hireDate format and role enum", () => {
  const ok = CreateEmployeeSchema.safeParse({
    employeeCode: "EMP-001",
    fullName: "Salim Al-Harthy",
    hireDate: "2026-12-01",
    createPortalAccount: true,
    roleName: "hr_manager",
  });
  assert.equal(ok.success, true);

  const badRole = CreateEmployeeSchema.safeParse({
    employeeCode: "EMP-002",
    fullName: "Bad Role",
    hireDate: "2026-12-01",
    roleName: "root_superuser",
  });
  assert.equal(badRole.success, false);
});

test("calculateLeaveDays excludes holidays and rejects reversed ranges", () => {
  assert.equal(
    calculateLeaveDays("2026-12-01", "2026-12-05", ["2026-12-03"]),
    4
  );
  assert.equal(calculateLeaveDays("2026-12-05", "2026-12-01"), 0);
});

test("computePayrollTotals performs exact OMR 3-decimal baisa math without float drift", () => {
  assert.equal(toMinorUnits("0.100", "OMR") + toMinorUnits("0.200", "OMR"), 300);
  const totals = computePayrollTotals({
    currency: "OMR",
    basicSalary: "850.125",
    earnings: [
      { name: "Housing", amount: "150.250" },
      { name: "Transport", amount: "49.625" },
    ],
    deductions: [{ name: "Advance", amount: "100.000" }],
  });
  assert.equal(totals.totalEarnings, "1050.000");
  assert.equal(totals.totalDeductions, "100.000");
  assert.equal(totals.netSalary, "950.000");
});

test("canTransitionPayrollPeriod enforces draft/calculated -> approved -> paid locking", () => {
  assert.equal(canTransitionPayrollPeriod("draft", "approved"), true);
  assert.equal(canTransitionPayrollPeriod("calculated", "approved"), true);
  assert.equal(canTransitionPayrollPeriod("approved", "paid"), true);
  assert.equal(canTransitionPayrollPeriod("draft", "paid"), false);
  assert.equal(canTransitionPayrollPeriod("paid", "approved"), false);
  assert.equal(canTransitionPayrollPeriod("approved", "draft"), false);
});

test("CreateDocumentSchema enforces MIME allowlist and 10MB max size", () => {
  const badMime = CreateDocumentSchema.safeParse({
    employeeId: "11111111-1111-1111-1111-111111111111",
    categoryId: "22222222-2222-2222-2222-222222222222",
    title: "Script",
    storagePath: "hr-documents/bad.exe",
    mimeType: "application/x-msdownload",
    fileSizeBytes: 500,
  });
  assert.equal(badMime.success, false);

  const tooBig = CreateDocumentSchema.safeParse({
    employeeId: "11111111-1111-1111-1111-111111111111",
    categoryId: "22222222-2222-2222-2222-222222222222",
    title: "Huge PDF",
    storagePath: "hr-documents/huge.pdf",
    mimeType: "application/pdf",
    fileSizeBytes: 20 * 1024 * 1024,
  });
  assert.equal(tooBig.success, false);
});
