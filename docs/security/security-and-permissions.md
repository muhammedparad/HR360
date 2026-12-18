# HR360 Security Model, Permission Matrix & Environment Variables

---

## 1. Client HR360 Permission Matrix

All permissions are enforced at **two layers**: PostgreSQL Row Level Security (RLS) and Vercel `/api/*` server-side guards. Frontend route guards are for UX only.

| Capability | `super_hr_admin` | `hr_manager` | `line_manager` | `employee` | `support_observer` (Break-Glass) |
| --- | :---: | :---: | :---: | :---: | :---: |
| View own profile, attendance, leave | Yes | Yes | Yes | Yes | No |
| Check-in / Check-out & submit leave | Yes | Yes | Yes | Yes | No |
| View direct reports' attendance/leave | Yes | Yes | Yes | No | No |
| Approve/reject direct reports' leave | Yes | Yes | Yes | No | No |
| View all employees & HR records | Yes | Yes | No | No | No |
| Create/edit employees & portal users | Yes | Yes | No | No | No |
| Manage shifts, leave types, holidays | Yes | Yes | No | No | No |
| Edit `company_settings` & feature flags | Yes | No | No | No | No |
| Grant/revoke break-glass support access | Yes | No | No | No | No |
| Trigger offboarding data export | Yes | No | No | No | No |
| View `company_settings` & technical `audit_logs` | Yes | No | No | No | Read-only (TTL) |

---

## 2. Digital Petti Control Plane RBAC

| Role | Capabilities |
| --- | --- |
| `super_admin` | Full Control Plane access: clients, installations, provider connections, releases, deployments, audit logs, settings. |
| `release_operator` | Manage releases, create/execute staging & approved production deployments, view health/error reports. Cannot view billing or delete clients. |
| `support_viewer` | Read-only access to installation health, redacted error center, and support tickets. |

---

## 3. Environment Variables Specification

### 3.1 Client HR360 — Frontend (`apps/web/src`, `VITE_*` public)
*Safe to bundle into browser JavaScript:*
```env
VITE_SUPABASE_URL=https://<client-project>.supabase.co
VITE_SUPABASE_ANON_KEY=<client-public-anon-key>
VITE_APP_VERSION=1.0.0
```

### 3.2 Client HR360 — Server-Only (`apps/web/api`, Vercel Encrypted Env Vars)
*Must NEVER be prefixed with `VITE_` or exposed to browser JS:*
```env
SUPABASE_URL=https://<client-project>.supabase.co
SUPABASE_SERVICE_ROLE_KEY=<client-service-role-key>
APP_VERSION=1.0.0
CRON_SECRET=<random-32-byte-secret>

# Optional Control Plane link (HR360 works normally if omitted or unreachable)
CONTROL_PLANE_URL=https://control.digitalpetti.com
CONTROL_PLANE_INSTALLATION_ID=<uuid>
CONTROL_PLANE_INSTALLATION_TOKEN=<rotatable-installation-token>
```

### 3.3 Control Plane — Frontend (`apps/control-plane/frontend`)
```env
VITE_CP_SUPABASE_URL=https://<cp-project>.supabase.co
VITE_CP_SUPABASE_ANON_KEY=<cp-public-anon-key>
VITE_CP_API_URL=https://api-control.digitalpetti.com
```

### 3.4 Control Plane — NestJS Backend (`apps/control-plane/backend`)
```env
PORT=4000
CP_SUPABASE_URL=https://<cp-project>.supabase.co
CP_SUPABASE_SERVICE_ROLE_KEY=<cp-service-role-key>
CP_JWT_SECRET=<supabase-jwt-secret>
SECRETS_ENCRYPTION_KEY=<32-byte-kms-or-aes-256-gcm-key>
```

---

## 4. Telemetry Allowlist & PII Scrubber (`packages/monitoring`)

Before any event leaves a client installation:
1. **Consent Gate:** Check `company_settings.telemetry_opt_in === true`.
2. **Allowlist Filter:** Drop all fields except `appVersion`, `serviceName`, `errorCode`, `severity`, `sanitizedMessage`, `deploymentId`, `occurredAt`.
3. **Scrubber Rules:**
   * Never capture HTTP request/response bodies, `Authorization` headers, cookies, or query strings.
   * Strip emails, phone numbers, Omani Civil IDs/passports, and SQL parameter values (`VALUES (...)`, `DETAIL: Key (...)=(...)`).
   * Truncate `sanitizedMessage` to 500 characters; strip stack trace file paths containing user data.
   * Reject oversized payloads (>16 KB per batch).

---

## 5. Secret Management Rules
* Never commit `.env` files, provider tokens, or `SUPABASE_SERVICE_ROLE_KEY` to GitHub.
* Encrypt all `provider_connections` OAuth/API tokens at rest with AES-256-GCM (or KMS) using `SECRETS_ENCRYPTION_KEY` stored outside the database.
* If a client revokes Vercel/Supabase authorization, mark `provider_connections.status = 'revoked'` and `installations.connection_status = 'revoked'`—never attempt to bypass revocation or delete client infrastructure.
