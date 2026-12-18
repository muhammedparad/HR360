# HR360 Frozen API Contracts (v1.0)

All request and response payloads are validated at runtime with **Zod** (in `apps/web/api` and `packages/hr-core`) and **class-validator / Zod** (in `apps/control-plane/backend`).

---

## 1. Client HR360 Server API (`apps/web/api/*`)

Runs as Vercel Serverless Functions on the client's Vercel project. **Never depends on the Digital Petti Control Plane being online.**

### 1.1 Health Check
* `GET /api/health`
* **Auth:**
  * **Public (Unauthenticated):** Returns minimal liveness only (no DB status, latency, or version leakage):
    ```json
    { "status": "ok", "timestamp": "2026-12-16T14:00:00Z" }
    ```
  * **Authenticated (`super_hr_admin`, `support_observer`, or `X-Health-Key: <CRON_SECRET>`):** Returns full diagnostics:
    ```json
    {
      "status": "healthy",
      "version": "1.0.0",
      "dbConnected": true,
      "dbLatencyMs": 14,
      "migrationVersion": "20261216000001",
      "timestamp": "2026-12-16T14:00:00Z"
    }
    ```

### 1.2 Employee Provisioning (Admin)
* `POST /api/admin/employees`
* **Auth:** Bearer Supabase JWT (`super_hr_admin` or `hr_manager`).
* **Request:**
  ```json
  {
    "employeeCode": "EMP-001",
    "fullName": "Salim Al-Harthy",
    "fullNameAr": "سالم الحارثي",
    "workEmail": "salim@example.om",
    "departmentId": "uuid",
    "designationId": "uuid",
    "hireDate": "2026-12-01",
    "createPortalAccount": true,
    "roleName": "employee"
  }
  ```
* **Behavior:** Uses `SUPABASE_SERVICE_ROLE_KEY` server-side to invite/create `auth.users` if `createPortalAccount: true`, inserts into `employees` and `user_roles`, and writes an `audit_logs` entry.
* **Response `201 Created`:** `{ "employeeId": "uuid", "userId": "uuid | null" }`

### 1.3 Break-Glass Support Access
* `POST /api/support-access/grant`
  * **Auth:** Bearer Supabase JWT (`super_hr_admin` only).
  * **Request:** `{ "operatorEmail": "support-ops@digitalpetti.com", "reason": "Ticket #104 - Leave balance sync", "durationHours": 4, "permittedRole": "support_observer" }`
  * **Identity & Lifecycle:** `durationHours` is clamped to `1..24`. Using `SUPABASE_SERVICE_ROLE_KEY`, the server provisions an **ephemeral, isolated Supabase Auth user** (`support+<grantId_short>@support.local`) with a one-time generated credential/magic-link token, assigns `support_observer` with `expires_at`, and records `support_user_id` in `support_access_grants`.
  * **Response `201 Created`:** `{ "grantId": "uuid", "supportUserId": "uuid", "loginEmail": "support+...@support.local", "oneTimeToken": "...", "expiresAt": "ISO8601" }`
* `POST /api/support-access/revoke`
  * **Auth:** Bearer Supabase JWT (`super_hr_admin` only).
  * **Request:** `{ "grantId": "uuid" }`
  * **Behavior:** Marks `support_access_grants.revoked_at = now()`, immediately revokes all active Supabase Auth sessions for `support_user_id`, and bans/deletes the ephemeral support user.
  * **Response `200 OK`:** `{ "revoked": true, "revokedAt": "ISO8601" }`

### 1.4 Client Offboarding Export
* `POST /api/export/offboarding`
* **Auth:** Bearer Supabase JWT (`super_hr_admin` only).
* **Behavior:** Generates a **complete, self-contained export archive** (`.zip` / `.tar.gz`) containing PostgreSQL table exports (JSON/CSV), downloaded Storage binaries, `company_settings`, `roles`, `audit_logs`, `DATA_DICTIONARY.md`, and a `manifest.json` with record counts and **SHA-256 checksums** for every file in the archive.
* **Response `200 OK`:** `{ "exportId": "uuid", "archiveChecksumSha256": "hex", "manifestUrl": "signed-archive-url", "expiresAt": "ISO8601" }`

### 1.5 Optional Control Plane Sync (Non-Blocking)
* `POST /api/agent/heartbeat`
* **Auth:** Cron secret (`CRON_SECRET`) or `super_hr_admin`.
* **Behavior:** Checks `company_settings.telemetry_opt_in`. If `CONTROL_PLANE_URL` is configured, pushes allowlisted health/version status. If Control Plane is unreachable, logs locally and returns `200 OK` (`{ "synced": false, "reason": "control_plane_unreachable" }`) without affecting HR360.

---

## 2. Digital Petti Control Plane API (`apps/control-plane/backend`)

### 2.1 Installation-Authenticated Endpoints
Every request from a client installation includes:
* `Authorization: Bearer <installation_token>`
* `X-Installation-Id: <uuid>`
* `X-Timestamp: <unix_epoch_ms>` (rejected if drift > 300s — replay protection)
* `X-Nonce: <uuid>` (single-use within window)

#### `POST /v1/installations/register`
* **Auth:** One-time `enrollmentToken` issued during onboarding.
* **Request:** `{ "installationId": "uuid", "appUrl": "https://hr.example.om", "initialVersion": "1.0.0" }`
* **Response `200 OK`:** `{ "keyId": "key_...", "installationToken": "secret_...", "rotateAfterDays": 30 }`

#### `POST /v1/installations/:id/rotate-key`
* **Auth:** Current valid installation token (or Super Admin).
* **Response `200 OK`:** `{ "keyId": "key_...", "installationToken": "new_secret_...", "previousKeyExpiresAt": "ISO8601" }`

#### `POST /v1/installations/:id/health`
* **Request:**
  ```json
  {
    "appVersion": "1.0.0",
    "status": "healthy",
    "dbConnected": true,
    "responseTimeMs": 42,
    "checkedAt": "2026-12-16T14:00:00Z"
  }
  ```
* **Response `202 Accepted`**

#### `POST /v1/telemetry/events`
* **Strict Allowlist Schema:** Rejects (`400 Bad Request`) any unknown keys or fields exceeding max length.
* **Request:**
  ```json
  {
    "events": [
      {
        "appVersion": "1.0.0",
        "serviceName": "api-employees",
        "errorCode": "DB_TIMEOUT",
        "severity": "error",
        "sanitizedMessage": "Query timed out after 5000ms",
        "deploymentId": "dpl_xyz",
        "occurredAt": "2026-12-16T14:00:00Z"
      }
    ]
  }
  ```
* **Response `202 Accepted`**

---

### 2.2 Super Admin Endpoints
Authenticated via Control Plane Supabase JWT + `control_plane_admin` role.

| Method & Path | Purpose |
| --- | --- |
| `GET /v1/clients` / `POST /v1/clients` | List or register client companies |
| `GET /v1/installations` / `POST /v1/installations` | List or create installation records + one-time enrollment token |
| `GET /v1/installations/:id/status` | View health, version, and provider connection status |
| `GET /v1/releases` / `POST /v1/releases` | List or register SemVer releases (`artifact_ref`, `migration_version`) |
| `POST /v1/deployments` | Create a deployment job (`manual` or `automated`) |
| `GET /v1/deployments/:id` | Inspect deployment job status & sanitized logs |
| `POST /v1/deployments/:id/approve` | Record Digital Petti or client approval before execution |
| `POST /v1/installations/:id/rollback` | Trigger installation-specific rollback to a prior verified release (`{ targetVersion, reason }`) |
| `GET /v1/monitoring/overview` | Aggregated dashboard counts (healthy, degraded, disconnected) |
| `GET /v1/audit-events` | Query Control Plane administrative audit trail |
