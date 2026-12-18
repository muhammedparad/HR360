# Digital Petti Control Plane Database Schema (Separate Supabase Project)

This database is owned exclusively by Digital Petti and is **completely separate** from all client HR360 Supabase projects.

> **Strict Security Boundary:** This database must **never** store employee names, salaries, passport/residency documents, payroll exports, client database passwords, or plaintext `SUPABASE_SERVICE_ROLE_KEY` values.

---

## 1. Clients & Installations

### `clients`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK, default `gen_random_uuid()` | |
| `company_code` | `text` | `NOT NULL, UNIQUE` | e.g., `CLIENT_001` |
| `company_name` | `text` | `NOT NULL` | |
| `primary_contact_name` | `text` | `NOT NULL` | Business contact only |
| `primary_contact_email` | `text` | `NOT NULL` | |
| `country` | `text` | `NOT NULL, default 'OM'` | ISO 3166-1 alpha-2 |
| `status` | `text` | `NOT NULL, default 'onboarding'` | `'onboarding' \| 'active' \| 'suspended' \| 'offboarded'` |
| `created_at` | `timestamptz` | `NOT NULL, default now()` | |

### `installations`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK, default `gen_random_uuid()` | |
| `client_id` | `uuid` | `NOT NULL`, FK -> `clients(id)` | |
| `environment` | `text` | `NOT NULL, default 'production'` | `'staging' \| 'production'` |
| `hosting_provider` | `text` | `NOT NULL, default 'vercel'` | `'vercel' \| 'render'` |
| `app_url` | `text` | `NOT NULL` | e.g., `https://hr.example.om` |
| `supabase_region` | `text` | `NOT NULL` | e.g., `me-central-1` |
| `current_version` | `text` | | e.g., `1.0.0` |
| `connection_status` | `text` | `NOT NULL, default 'pending'` | `'pending' \| 'connected' \| 'disconnected' \| 'revoked'` |
| `auto_deploy_enabled` | `boolean` | `NOT NULL, default false` | Opt-in per client |
| `last_health_check_at` | `timestamptz` | | |
| `last_health_status` | `text` | `default 'unknown'` | `'healthy' \| 'degraded' \| 'down' \| 'unknown'` |
| `created_at` | `timestamptz` | `NOT NULL, default now()` | |

### `installation_credentials`
Stores hashed credentials for installation-to-Control-Plane authentication (supports rotation and revocation).
* `id` (`uuid` PK), `installation_id` (`uuid` FK -> `installations(id)`), `key_id` (`text UNIQUE NOT NULL`), `token_hash` (`text NOT NULL`), `enrollment_token_hash` (`text`), `enrollment_expires_at` (`timestamptz`), `rotated_at` (`timestamptz`), `revoked_at` (`timestamptz`), `created_at` (`timestamptz default now()`).

---

## 2. Provider Connections & Permissions

### `provider_connections`
* `id` (`uuid` PK), `client_id` (`uuid` FK -> `clients(id)`), `provider` (`text NOT NULL` — `'vercel' | 'supabase' | 'render' | 'google'`), `account_reference` (`text NOT NULL`), `status` (`text NOT NULL` — `'connected' | 'disconnected' | 'revoked' | 'expired'`), `granted_scopes` (`text[] NOT NULL default '{}'`), `encrypted_secret_ref` (`text` — reference to KMS/Vault encrypted payload, never plaintext), `authorized_at` (`timestamptz`), `revoked_at` (`timestamptz`).

---

## 3. Releases & Deployments

### `releases`
* `id` (`uuid` PK), `version` (`text UNIQUE NOT NULL` — SemVer `1.0.0`), `changelog` (`text NOT NULL`), `migration_version` (`text NOT NULL`), `artifact_ref` (`text NOT NULL` — GitHub Release / SHA), `status` (`text NOT NULL` — `'draft' | 'staging_verified' | 'approved' | 'deprecated'`), `created_at` (`timestamptz default now()`).

### `deployment_jobs`
* `id` (`uuid` PK), `installation_id` (`uuid` FK -> `installations(id)`), `release_id` (`uuid` FK -> `releases(id)`), `mode` (`text NOT NULL` — `'manual' | 'automated'`), `status` (`text NOT NULL` — `'pending_approval' | 'running' | 'succeeded' | 'failed' | 'rolled_back'`), `triggered_by` (`uuid`), `started_at` (`timestamptz`), `completed_at` (`timestamptz`), `summary` (`text` — sanitized, no secrets).

### `deployment_approvals`
* `id` (`uuid` PK), `deployment_job_id` (`uuid` FK -> `deployment_jobs(id)`), `approved_by_actor` (`text NOT NULL`), `approval_type` (`text NOT NULL` — `'digital_petti' | 'client'`), `decision` (`text NOT NULL` — `'approved' | 'rejected'`), `decided_at` (`timestamptz default now()`).

---

## 4. Monitoring, Backups & Audit

### `health_reports`
* `id` (`uuid` PK), `installation_id` (`uuid` FK -> `installations(id)`), `app_version` (`text NOT NULL`), `status` (`text NOT NULL` — `'healthy' | 'degraded' | 'down'`), `db_connected` (`boolean NOT NULL`), `response_time_ms` (`int`), `checked_at` (`timestamptz NOT NULL default now()`).

### `error_events`
Strictly allowlisted technical telemetry only.
* `id` (`uuid` PK), `installation_id` (`uuid` FK -> `installations(id)`), `app_version` (`text NOT NULL`), `service_name` (`text NOT NULL`), `error_code` (`text NOT NULL`), `severity` (`text NOT NULL` — `'info' | 'warning' | 'error' | 'critical'`), `sanitized_message` (`text NOT NULL` — max 500 chars, scrubbed), `deployment_id` (`text`), `occurred_at` (`timestamptz NOT NULL`).

### `backup_reports` & `recovery_events`
* `backup_reports`: `id` (`uuid` PK), `installation_id` (`uuid` FK), `backup_type` (`text` — `'database' | 'storage' | 'config'`), `status` (`text` — `'verified' | 'failed'`), `backup_timestamp` (`timestamptz`), `verified_at` (`timestamptz`).
* `recovery_events`: `id` (`uuid` PK), `installation_id` (`uuid` FK), `failure_type` (`text`), `backup_report_id` (`uuid` FK), `status` (`text`), `restored_at` (`timestamptz`).

### `audit_events`
* `id` (`uuid` PK), `actor_id` (`uuid`), `actor_role` (`text NOT NULL`), `action` (`text NOT NULL`), `target_type` (`text NOT NULL`), `target_id` (`text`), `result` (`text NOT NULL` — `'success' | 'denied' | 'error'`), `metadata` (`jsonb default '{}'`), `created_at` (`timestamptz NOT NULL default now()`).
