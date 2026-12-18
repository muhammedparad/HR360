import React, { useEffect, useRef, useState } from "react";
import { Select } from "../components/Select";
import {
  formatCurrencyAmount,
  getCurrencyConfig,
  SUPPORTED_CURRENCIES,
} from "@hr360/hr-core";
import {
  ActionButton,
  Card,
  CardGridSkeleton,
  ConfirmDialog,
  ErrorState,
  HairlineProgressBar,
  useDelayedSkeleton,
} from "@hr360/ui";
import { useAuth } from "../context/AuthContext";
import { useToast } from "../context/ToastContext";
import { TRANSLATIONS, type Locale } from "../i18n/translations";

interface SettingsRow {
  company_name: string;
  company_name_ar: string | null;
  branding: { logoUrl?: string; primaryColor?: string };
  languages: ("en" | "ar")[];
  default_language: "en" | "ar";
  default_currency: string;
  modules: { attendance: boolean; leave: boolean; payroll: boolean };
  telemetry_opt_in: boolean;
}

interface HistoryRow {
  id: string;
  change_reason: string | null;
  created_at: string;
}

interface OrgItem {
  id: string;
  name?: string;
  title?: string;
  name_ar?: string | null;
  title_ar?: string | null;
}

export function CompanySettingsPage({ locale }: { locale: Locale }) {
  const t = TRANSLATIONS[locale];
  const { apiFetch, hasAnyRole, session } = useAuth();
  const { showToast, setDirty } = useToast();
  const isSuperAdmin = hasAnyRole(["hr_manager"]);

  const [settings, setSettings] = useState<SettingsRow | null>(null);
  const initialSnapshotRef = useRef<string | null>(null);
  const initialCurrencyRef = useRef<string>("OMR");
  const [hasFinancialRecords, setHasFinancialRecords] = useState(false);
  const [currencyWarnOpen, setCurrencyWarnOpen] = useState(false);
  const [loading, setLoading] = useState(true);
  const [syncing, setSyncing] = useState(false);
  const [saving, setSaving] = useState(false);
  const [loadError, setLoadError] = useState<string | null>(null);
  const [nameError, setNameError] = useState<string | null>(null);
  const [colorError, setColorError] = useState<string | null>(null);
  const [revokeConfirmOpen, setRevokeConfirmOpen] = useState(false);
  const [revoking, setRevoking] = useState(false);
  const showSkeleton = useDelayedSkeleton(loading && !settings);
  const [history, setHistory] = useState<HistoryRow[]>([]);
  const [branches, setBranches] = useState<OrgItem[]>([]);
  const [departments, setDepartments] = useState<OrgItem[]>([]);
  const [designations, setDesignations] = useState<OrgItem[]>([]);
  const [changeReason, setChangeReason] = useState("Updated via Admin UI");
  const [newOrgKind, setNewOrgKind] = useState<"branch" | "department" | "designation">("department");
  const [newOrgName, setNewOrgName] = useState("");
  const [statusMsg, setStatusMsg] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [supportEmail, setSupportEmail] = useState("support@digitalpetti.com");
  const [supportReason, setSupportReason] = useState("");
  const [grantResult, setGrantResult] = useState<{
    grantId: string;
    oneTimeToken: string;
    expiresAt: string;
  } | null>(null);

  const isDirty =
    settings !== null &&
    initialSnapshotRef.current !== null &&
    JSON.stringify(settings) !== initialSnapshotRef.current;

  useEffect(() => {
    setDirty(isDirty);
    return () => setDirty(false);
  }, [isDirty, setDirty]);

  async function loadAll(isInitial = false) {
    setLoadError(null);
    if (isInitial) setLoading(true);
    else setSyncing(true);
    try {
      const [sRes, oRes] = await Promise.all([
        apiFetch("/api/company/settings"),
        apiFetch("/api/org"),
      ]);
      if (!sRes.ok) {
        setLoadError("Could not load company settings. Please try again.");
        return;
      }
      const sJson = (await sRes.json()) as {
        settings: SettingsRow | null;
        history: HistoryRow[];
        hasFinancialRecords?: boolean;
      };
      const normalized = sJson.settings
        ? {
            ...sJson.settings,
            default_currency: sJson.settings.default_currency.trim(),
          }
        : null;
      setSettings(normalized);
      initialSnapshotRef.current = normalized ? JSON.stringify(normalized) : null;
      initialCurrencyRef.current = normalized?.default_currency ?? "OMR";
      setHasFinancialRecords(Boolean(sJson.hasFinancialRecords));
      setHistory(sJson.history ?? []);

      if (oRes.ok) {
        const oJson = (await oRes.json()) as {
          branches: OrgItem[];
          departments: OrgItem[];
          designations: OrgItem[];
        };
        setBranches(oJson.branches ?? []);
        setDepartments(oJson.departments ?? []);
        setDesignations(oJson.designations ?? []);
      }
    } catch {
      setLoadError("Network error while loading company settings.");
    } finally {
      setLoading(false);
      setSyncing(false);
    }
  }

  useEffect(() => {
    if (session?.access_token) void loadAll(true);
  }, [session?.access_token]);

  if (!hasAnyRole(["hr_manager"])) {
    return (
      <Card title={t.companyTitle}>
        <p className="text-sm text-rose-600">{t.unauthorized}</p>
      </Card>
    );
  }

  function validateCompanyName(val: string): string | null {
    if (val.trim().length < 2) {
      return "Company name must be at least 2 characters.";
    }
    return null;
  }

  function validateHexColor(val: string): string | null {
    if (!/^#[0-9A-Fa-f]{6}$/.test(val.trim())) {
      return "Enter a valid 6-digit hex color (e.g. #183B56).";
    }
    return null;
  }

  async function performSaveSettings() {
    if (!settings) return;
    setErrorMsg(null);
    setStatusMsg(null);
    setSaving(true);
    try {
      const res = await apiFetch("/api/company/settings", {
        method: "PATCH",
        body: JSON.stringify({
          companyName: settings.company_name,
          companyNameAr: settings.company_name_ar,
          branding: settings.branding,
          languages: settings.languages,
          defaultLanguage: settings.default_language,
          defaultCurrency: settings.default_currency,
          modules: settings.modules,
          telemetryOptIn: settings.telemetry_opt_in,
          changeReason,
        }),
      });

      if (!res.ok) {
        const err = (await res.json()) as { error?: string };
        setErrorMsg(err.error ?? "Failed to update settings");
        return;
      }

      setStatusMsg("Settings saved & recorded in history.");
      showToast({ message: "Company settings saved", tone: "success" });
      await loadAll();
    } finally {
      setSaving(false);
    }
  }

  async function handleSaveSettings(e: React.FormEvent) {
    e.preventDefault();
    if (!settings) return;
    const nErr = validateCompanyName(settings.company_name);
    const cErr = validateHexColor(settings.branding?.primaryColor ?? "#183B56");
    setNameError(nErr);
    setColorError(cErr);
    if (nErr || cErr) return;

    if (
      hasFinancialRecords &&
      settings.default_currency.trim().toUpperCase() !==
        initialCurrencyRef.current.trim().toUpperCase()
    ) {
      setCurrencyWarnOpen(true);
      return;
    }

    await performSaveSettings();
  }

  async function handleAddOrg(e: React.FormEvent) {
    e.preventDefault();
    if (!newOrgName.trim()) return;
    const payload =
      newOrgKind === "designation"
        ? { kind: newOrgKind, title: newOrgName.trim() }
        : { kind: newOrgKind, name: newOrgName.trim() };

    const res = await apiFetch("/api/org", {
      method: "POST",
      body: JSON.stringify(payload),
    });
    if (res.ok) {
      setNewOrgName("");
      await loadAll();
    }
  }

  return (
    <div className="space-y-6">
      <Card title={t.companyTitle}>
        <HairlineProgressBar active={syncing} />
        {loadError ? (
          <div className="mb-4">
            <ErrorState message={loadError} onRetry={() => void loadAll(!settings)} />
          </div>
        ) : null}
        {errorMsg ? (
          <p className="mb-3 rounded-xl bg-rose-50 p-3 text-sm text-rose-700">
            {errorMsg}
          </p>
        ) : null}
        {statusMsg ? (
          <p className="mb-3 rounded-xl bg-emerald-50 p-3 text-sm text-emerald-700">
            {statusMsg}
          </p>
        ) : null}

        {showSkeleton ? (
          <CardGridSkeleton cards={2} />
        ) : settings ? (
          <form onSubmit={handleSaveSettings} className="grid gap-4 md:grid-cols-2">
            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                {t.companyNameEn}
              </label>
              <input
                type="text"
                readOnly={!isSuperAdmin}
                value={settings.company_name}
                onChange={(e) => {
                  setSettings({ ...settings, company_name: e.target.value });
                  if (nameError) setNameError(null);
                }}
                onBlur={(e) => setNameError(validateCompanyName(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
              {nameError ? <p className="hr-field-error">{nameError}</p> : null}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                {t.companyNameAr}
              </label>
              <input
                type="text"
                dir="rtl"
                readOnly={!isSuperAdmin}
                value={settings.company_name_ar ?? ""}
                onChange={(e) =>
                  setSettings({ ...settings, company_name_ar: e.target.value })
                }
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                {t.primaryColor}
              </label>
              <input
                type="text"
                readOnly={!isSuperAdmin}
                value={settings.branding?.primaryColor ?? "#183B56"}
                onChange={(e) => {
                  setSettings({
                    ...settings,
                    branding: {
                      ...settings.branding,
                      primaryColor: e.target.value,
                    },
                  });
                  if (colorError) setColorError(null);
                }}
                onBlur={(e) => setColorError(validateHexColor(e.target.value))}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm font-mono"
              />
              {colorError ? <p className="hr-field-error">{colorError}</p> : null}
            </div>

            <div>
              <label className="mb-1 block text-xs font-medium text-slate-600">
                {t.changeReason}
              </label>
              <input
                type="text"
                readOnly={!isSuperAdmin}
                value={changeReason}
                onChange={(e) => setChangeReason(e.target.value)}
                className="w-full rounded-lg border border-slate-300 px-3 py-2 text-sm"
              />
            </div>

            {/* Centralized Currency Configuration */}
            <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4 md:col-span-2">
              <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
                <div>
                  <h3 className="text-base font-semibold text-slate-900">
                    Currency Configuration
                  </h3>
                  <p className="text-sm text-slate-600">
                    Applies globally to new salary structures, payroll runs, payslips, and reports. Historical records keep their original currency.
                  </p>
                </div>
                <span className="badge">
                  Preview: {formatCurrencyAmount("850", settings.default_currency)}
                </span>
              </div>
              <div className="grid gap-4 md:grid-cols-3">
                <div>
                  <label className="mb-1 block">Default Company Currency (ISO 4217)</label>
                  <Select
                    disabled={!isSuperAdmin}
                    value={settings.default_currency}
                    onChange={(e) =>
                      setSettings({
                        ...settings,
                        default_currency: e.target.value,
                      })
                    }
                    className="w-full"
                  >
                    {SUPPORTED_CURRENCIES.map((c) => (
                      <option key={c.code} value={c.code}>
                        {c.code} – {c.name} ({c.symbol})
                      </option>
                    ))}
                  </Select>
                </div>
                <div>
                  <label className="mb-1 block">Currency Symbol</label>
                  <input
                    readOnly
                    value={getCurrencyConfig(settings.default_currency).symbol}
                    className="w-full"
                  />
                </div>
                <div>
                  <label className="mb-1 block">Decimal Precision</label>
                  <input
                    readOnly
                    value={`${getCurrencyConfig(settings.default_currency).decimalPlaces} decimal places`}
                    className="w-full"
                  />
                </div>
              </div>
            </div>

            {isSuperAdmin ? (
              <div className="flex flex-wrap items-center gap-3 md:col-span-2">
                <ActionButton
                  type="submit"
                  variant="primary"
                  loading={saving}
                  loadingText="Saving..."
                  disabled={!isDirty || Boolean(nameError || colorError)}
                  disabledReason={
                    !isDirty
                      ? "No unsaved changes to save"
                      : "Fix validation errors before saving"
                  }
                >
                  {t.save}
                </ActionButton>
                {!isDirty ? (
                  <span className="text-xs text-slate-500">No unsaved changes</span>
                ) : (
                  <span className="text-xs font-medium text-amber-700">
                    Unsaved edits pending
                  </span>
                )}
              </div>
            ) : null}
          </form>
        ) : !loading && !loadError ? (
          <p className="text-sm text-slate-500">No company settings found.</p>
        ) : null}
      </Card>

      <Card title={t.orgTitle}>
        <form onSubmit={handleAddOrg} className="mb-4 flex flex-wrap gap-2">
          <Select
            value={newOrgKind}
            onChange={(e) =>
              setNewOrgKind(
                e.target.value as "branch" | "department" | "designation"
              )
            }
            className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
          >
            <option value="branch">Branch</option>
            <option value="department">Department</option>
            <option value="designation">Designation</option>
          </Select>
          <input
            type="text"
            value={newOrgName}
            onChange={(e) => setNewOrgName(e.target.value)}
            placeholder="Name / Title"
            className="flex-1 rounded-lg border border-slate-300 px-3 py-2 text-sm"
          />
          <button
            type="submit"
            className="button button-primary"
          >
            Add
          </button>
        </form>
        <div className="grid gap-4 text-sm md:grid-cols-3">
          <div>
            <h3 className="font-semibold text-slate-700">Branches ({branches.length})</h3>
            <ul className="mt-1 space-y-1 text-slate-600">
              {branches.map((b) => (
                <li key={b.id}>• {b.name}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="font-semibold text-slate-700">Departments ({departments.length})</h3>
            <ul className="mt-1 space-y-1 text-slate-600">
              {departments.map((d) => (
                <li key={d.id}>• {d.name}</li>
              ))}
            </ul>
          </div>
          <div>
            <h3 className="font-semibold text-slate-700">Designations ({designations.length})</h3>
            <ul className="mt-1 space-y-1 text-slate-600">
              {designations.map((g) => (
                <li key={g.id}>• {g.title}</li>
              ))}
            </ul>
          </div>
        </div>
      </Card>

      <Card title={t.historyTitle}>
        <ul className="space-y-1 text-xs text-slate-600">
          {history.map((h) => (
            <li key={h.id}>
              {new Date(h.created_at).toLocaleString()} — {h.change_reason ?? "Updated"}
            </li>
          ))}
        </ul>
      </Card>

      {isSuperAdmin ? (
        <Card
          title="Break-Glass Support Access"
          subtitle="Grant Digital Petti a time-limited (4h), revocable support_observer session."
        >
          <div className="grid gap-3 md:grid-cols-3">
            <input
              type="email"
              value={supportEmail}
              onChange={(e) => setSupportEmail(e.target.value)}
              placeholder="Operator email"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <input
              type="text"
              value={supportReason}
              onChange={(e) => setSupportReason(e.target.value)}
              placeholder="Support ticket / reason"
              className="rounded-lg border border-slate-300 px-3 py-2 text-sm"
            />
            <button
              type="button"
              onClick={async () => {
                const res = await apiFetch("/api/support-access/grant", {
                  method: "POST",
                  body: JSON.stringify({
                    operatorEmail: supportEmail,
                    reason: supportReason || "Technical support",
                    durationHours: 4,
                  }),
                });
                if (res.ok) {
                  setGrantResult(
                    (await res.json()) as {
                      grantId: string;
                      oneTimeToken: string;
                      expiresAt: string;
                    }
                  );
                }
              }}
              className="rounded-lg bg-amber-600 px-4 py-2 text-sm font-medium text-white hover:bg-amber-700"
            >
              Grant 4-Hour Access
            </button>
          </div>
          {grantResult ? (
            <div className="mt-3 rounded-lg border border-amber-200 bg-amber-50 p-3 text-xs text-amber-900">
              <p>
                <strong>Grant ID:</strong> {grantResult.grantId} (expires{" "}
                {new Date(grantResult.expiresAt).toLocaleString()})
              </p>
              <p className="mt-1 font-mono">
                One-time token: {grantResult.oneTimeToken}
              </p>
              <button
                type="button"
                onClick={() => setRevokeConfirmOpen(true)}
                className="btn-danger mt-2"
                style={{ height: 32, padding: "0 12px", fontSize: 12 }}
              >
                Revoke Immediately
              </button>
            </div>
          ) : null}
          <ConfirmDialog
            open={revokeConfirmOpen}
            title="Revoke support access?"
            description="This immediately terminates the temporary Digital Petti support session. The support operator will lose access right away."
            confirmLabel="Revoke support access"
            tone="danger"
            loading={revoking}
            onCancel={() => setRevokeConfirmOpen(false)}
            onConfirm={async () => {
              if (!grantResult) return;
              setRevoking(true);
              try {
                await apiFetch("/api/support-access/revoke", {
                  method: "POST",
                  body: JSON.stringify({ grantId: grantResult.grantId }),
                });
                setGrantResult(null);
                setRevokeConfirmOpen(false);
                showToast({ message: "Support access revoked", tone: "info" });
              } finally {
                setRevoking(false);
              }
            }}
          />
          <ConfirmDialog
            open={currencyWarnOpen}
            title="Change company default currency?"
            description={`You are changing the default currency from ${initialCurrencyRef.current} to ${settings?.default_currency}. Existing historical salary structures and payroll records will NOT be converted and will preserve their original currency. New financial records will use ${settings?.default_currency}.`}
            confirmLabel={`Switch to ${settings?.default_currency ?? ""}`}
            tone="primary"
            loading={saving}
            onCancel={() => setCurrencyWarnOpen(false)}
            onConfirm={async () => {
              setCurrencyWarnOpen(false);
              await performSaveSettings();
            }}
          />
        </Card>
      ) : null}
    </div>
  );
}
