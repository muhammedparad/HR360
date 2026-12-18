# HR360 First-Client Deployment Runbook (Vercel + Supabase)

This runbook covers deploying **HR360 MVP v1.0** for Client #1 into **client-owned** Vercel and Supabase accounts without exposing Digital Petti's private GitHub repository.

---

## 1. Pre-Deployment & Oman PDPL Checklist

Before provisioning or importing employee data:
- [ ] Written software license & DPA signed (covering Royal Decree 6/2022 PDPL responsibilities).
- [ ] Client created their own **Supabase** organization (recommended **Pro plan** for daily backups/PITR).
- [ ] Client created their own **Vercel** account/team.
- [ ] Selected Supabase region confirmed with client (e.g., `me-central-1` / Middle East) and cross-border transfer disclosures reviewed (Vercel Edge/Functions, email, logs).
- [ ] Client's `telemetry_opt_in` preference recorded (`false` by default unless approved).

---

## 2. Supabase Project Setup & Migrations

1. **Create Client Supabase Project** in the client's Supabase organization.
2. **Verify Backup Baseline:** Confirm automated daily backups are active (or run an initial `pg_dump` baseline).
3. **Apply Client Migrations** (`supabase/client/migrations/`):
   * Path A (Management API): Run via Control Plane / CI migration adapter using the client's authorized Supabase Management API token.
   * Path B (Direct Runner): Run `supabase db push` from an isolated runner using a temporary/protected DB connection string (never stored in plaintext or exposed to browser).
4. **Configure Auth & Storage:**
   * Set Site URL & Redirect URLs to the client's domain (e.g., `https://hr.client.om`).
   * Create private storage bucket `company-assets` (logos) and `hr-documents` (future phase).
5. **Seed Initial Configuration:**
   * Insert the singleton `company_settings` row (`company_code`, `company_name`, `default_language`, `default_currency = 'OMR'`, `modules`, `telemetry_opt_in`).
   * Create the first `super_hr_admin` user in Supabase Auth and link to `user_roles`.

---

## 3. Prebuilt Artifact Deployment (Vercel)

Clients **never** receive access to `digital-petti/hr360`.

1. **Tag & Build Release in CI (`.github/workflows/`):**
   * Run `pnpm install --frozen-lockfile`, `pnpm test`, and `pnpm build`.
   * Generate the prebuilt Vercel output (`vercel build --prod`).
2. **Configure Client Vercel Project Env Vars:**
   * Set public vars: `VITE_SUPABASE_URL`, `VITE_SUPABASE_ANON_KEY`, `VITE_APP_VERSION`.
   * Set encrypted server-only vars: `SUPABASE_URL`, `SUPABASE_SERVICE_ROLE_KEY`, `APP_VERSION`, `CRON_SECRET`.
   * *(Optional)* Set `CONTROL_PLANE_URL`, `CONTROL_PLANE_INSTALLATION_ID`, and one-time enrollment token.
3. **Deploy Prebuilt Artifact:**
   * Run `vercel deploy --prebuilt --prod` targeting the client's Vercel project using the client's authorized Vercel token.
4. **Bind Custom Domain:**
   * Attach client's domain (e.g., `hr.client.om`) and verify TLS certificate.

---

## 4. Post-Deploy Verification & Registration

1. **Health Check:** Call `GET https://hr.client.om/api/health` and confirm:
   * `status: "healthy"`
   * `dbConnected: true`
   * `version: "1.0.0"`
2. **Functional Smoke Test:**
   * Log in as `super_hr_admin`.
   * Toggle English <-> Arabic (verify RTL layout).
   * Create a test branch, department, and employee; submit & approve a leave request.
3. **Control Plane Registration (Optional):**
   * Trigger `POST /api/agent/heartbeat` or registration handshake so the Control Plane records `connection_status = 'connected'` and `current_version = '1.0.0'`.
   * Verify HR360 continues working normally if `CONTROL_PLANE_URL` is unreachable.

---

## 5. Rollback Procedure

* **Frontend / API Rollback:** Re-promote the previous verified Vercel deployment in the client's Vercel project (`vercel rollback` / Deployments API).
* **Database Rollback:** **Never** auto-drop columns/tables on a failed deploy. All MVP v1.0+ migrations must be **backward-compatible** (expand-and-contract). If a destructive issue occurs, restore from the pre-migration backup/PITR snapshot in a recovery environment, verify integrity, and obtain client approval before restoring production.

---

## 6. Offboarding & Data Export

When a client offboards or requests full data portability:
1. Client `super_hr_admin` triggers `POST /api/export/offboarding` (or runs the export script).
2. Verify archive completeness: PostgreSQL tables (JSON/CSV), `company_settings`, `roles`, `audit_logs`, and Storage files.
3. Deliver export + data dictionary to client and confirm receipt.
4. Revoke `installation_credentials` in Control Plane and mark `clients.status = 'offboarded'`.
