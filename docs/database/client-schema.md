# HR360 Client Database Schema (Supabase PostgreSQL)

Each client owns an isolated Supabase project. All tables reside in the `public` schema with **Row Level Security (RLS) enabled by default**.

> **Design Note:** Payroll tables are deferred to Phase 2, but `company_settings` and `employees` include currency/precision-safe conventions (`CHAR(3)` ISO currency, `NUMERIC(14,3)` for OMR 3-decimal baisa precision) so future payroll modules attach without restructuring core tables.

---

## 1. Core Organization & Configuration

### `company_settings`
Database-backed source of truth for client configuration (replaces per-client code forks).

| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK, default `gen_random_uuid()` | Singleton row per client |
| `company_code` | `text` | `NOT NULL, UNIQUE` | e.g., `CLIENT_001` |
| `company_name` | `text` | `NOT NULL` | Display name |
| `company_name_ar` | `text` | | Arabic display name |
| `branding` | `jsonb` | `NOT NULL, default '{}'` | `{ logoUrl, primaryColor }` |
| `languages` | `text[]` | `NOT NULL, default '{en,ar}'` | Enabled locales |
| `default_language` | `text` | `NOT NULL, default 'en'` | `'en' \| 'ar'` |
| `default_currency` | `char(3)` | `NOT NULL, default 'OMR'` | ISO 4217 |
| `modules` | `jsonb` | `NOT NULL` | Feature flags (`attendance`, `leave`, `payroll`, etc.) |
| `attendance_policy` | `jsonb` | `NOT NULL, default '{}'` | `{ mode, allowOvertime, graceMinutes }` |
| `leave_policy` | `jsonb` | `NOT NULL, default '{}'` | `{ carryForwardEnabled, fiscalYearStart }` |
| `telemetry_opt_in` | `boolean` | `NOT NULL, default false` | Client-controlled telemetry consent |
| `updated_by` | `uuid` | FK -> `auth.users(id)` | |
| `updated_at` | `timestamptz` | `NOT NULL, default now()` | |

### `company_settings_history`
Immutable audit trail of high-risk configuration changes.
* `id` (`uuid` PK), `settings_snapshot` (`jsonb NOT NULL`), `changed_by` (`uuid`), `approved_by` (`uuid`), `change_reason` (`text`), `created_at` (`timestamptz`).

### `branches`
* `id` (`uuid` PK), `name` (`text NOT NULL`), `name_ar` (`text`), `code` (`text UNIQUE`), `timezone` (`text NOT NULL default 'Asia/Muscat'`), `is_active` (`boolean default true`), `created_at` (`timestamptz`).

### `departments`
* `id` (`uuid` PK), `name` (`text NOT NULL`), `name_ar` (`text`), `parent_id` (`uuid` FK -> `departments(id)`), `manager_employee_id` (`uuid`), `created_at` (`timestamptz`).

### `designations`
* `id` (`uuid` PK), `title` (`text NOT NULL`), `title_ar` (`text`), `level` (`int`), `created_at` (`timestamptz`).

---

## 2. Employees & RBAC

### `employees`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK, default `gen_random_uuid()` | |
| `user_id` | `uuid` | `UNIQUE`, FK -> `auth.users(id)` | Nullable until portal login enabled |
| `employee_code` | `text` | `NOT NULL, UNIQUE` | Company HR ID |
| `full_name` | `text` | `NOT NULL` | |
| `full_name_ar` | `text` | | |
| `work_email` | `text` | `UNIQUE` | |
| `phone` | `text` | | |
| `branch_id` | `uuid` | FK -> `branches(id)` | |
| `department_id` | `uuid` | FK -> `departments(id)` | |
| `designation_id` | `uuid` | FK -> `designations(id)` | |
| `manager_id` | `uuid` | FK -> `employees(id)` | Reporting line for approvals |
| `employment_status` | `text` | `NOT NULL, default 'active'` | `'active' \| 'on_leave' \| 'suspended' \| 'terminated'` |
| `hire_date` | `date` | `NOT NULL` | |
| `termination_date` | `date` | | |
| `preferred_language` | `text` | `default 'en'` | `'en' \| 'ar'` |
| `created_at` | `timestamptz` | `NOT NULL, default now()` | |
| `updated_at` | `timestamptz` | `NOT NULL, default now()` | |

### `roles` & `user_roles`
* `roles`: `id` (`uuid` PK), `name` (`text UNIQUE NOT NULL` — `super_hr_admin`, `hr_manager`, `line_manager`, `employee`, `support_observer`), `permissions` (`text[] NOT NULL`).
* `user_roles`: `id` (`uuid` PK), `user_id` (`uuid` FK -> `auth.users(id)`), `role_id` (`uuid` FK -> `roles(id)`), `granted_by` (`uuid`), `expires_at` (`timestamptz` — nullable; used for time-bound support), `UNIQUE(user_id, role_id)`.

---

## 3. Attendance Module (MVP v1.0)

### `shifts`
* `id` (`uuid` PK), `name` (`text NOT NULL`), `name_ar` (`text`), `start_time` (`time NOT NULL`), `end_time` (`time NOT NULL`), `break_minutes` (`int default 0`), `grace_minutes` (`int default 15`), `work_days` (`int[] NOT NULL` — ISO weekday 1-7, e.g., Oman Sun-Thu `[7,1,2,3,4]`).

### `shift_assignments`
* `id` (`uuid` PK), `employee_id` (`uuid` FK -> `employees(id)`), `shift_id` (`uuid` FK -> `shifts(id)`), `effective_from` (`date NOT NULL`), `effective_to` (`date`).

### `attendance_records`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK | |
| `employee_id` | `uuid` | `NOT NULL`, FK -> `employees(id)` | |
| `attendance_date` | `date` | `NOT NULL` | |
| `shift_id` | `uuid` | FK -> `shifts(id)` | |
| `check_in_at` | `timestamptz` | | |
| `check_out_at` | `timestamptz` | | |
| `status` | `text` | `NOT NULL` | `'present' \| 'absent' \| 'late' \| 'half_day' \| 'on_leave' \| 'holiday'` |
| `worked_minutes` | `int` | `default 0` | |
| `overtime_minutes` | `int` | `default 0` | |
| `source` | `text` | `default 'web'` | `'web' \| 'manual_hr' \| 'import'` |
| `notes` | `text` | | |
| `UNIQUE(employee_id, attendance_date)` | | | |

---

## 4. Leave Module (MVP v1.0)

### `leave_types`
* `id` (`uuid` PK), `code` (`text UNIQUE NOT NULL`), `name` (`text NOT NULL`), `name_ar` (`text`), `is_paid` (`boolean NOT NULL default true`), `annual_allowance_days` (`numeric(5,2) NOT NULL`), `requires_attachment` (`boolean default false`), `is_active` (`boolean default true`).

### `holidays`
* `id` (`uuid` PK), `name` (`text NOT NULL`), `name_ar` (`text`), `holiday_date` (`date NOT NULL`), `calendar_system` (`text default 'gregorian'`), `hijri_date_label` (`text`), `branch_id` (`uuid` FK -> `branches(id)` — nullable for company-wide).

### `leave_balances`
* `id` (`uuid` PK), `employee_id` (`uuid` FK -> `employees(id)`), `leave_type_id` (`uuid` FK -> `leave_types(id)`), `year` (`int NOT NULL`), `entitled_days` (`numeric(6,2) NOT NULL`), `used_days` (`numeric(6,2) NOT NULL default 0`), `pending_days` (`numeric(6,2) NOT NULL default 0`), `UNIQUE(employee_id, leave_type_id, year)`.

### `leave_requests`
* `id` (`uuid` PK), `employee_id` (`uuid` FK -> `employees(id)`), `leave_type_id` (`uuid` FK -> `leave_types(id)`), `start_date` (`date NOT NULL`), `end_date` (`date NOT NULL`), `total_days` (`numeric(5,2) NOT NULL`), `reason` (`text`), `status` (`text NOT NULL default 'pending'` — `'pending' | 'approved' | 'rejected' | 'cancelled'`), `reviewed_by` (`uuid` FK -> `employees(id)`), `reviewed_at` (`timestamptz`), `review_notes` (`text`), `created_at` (`timestamptz default now()`).

---

## 5. Break-Glass Support & Audit

### `support_access_grants`
| Column | Type | Constraints | Notes |
| --- | --- | --- | --- |
| `id` | `uuid` | PK | |
| `granted_by` | `uuid` | `NOT NULL`, FK -> `auth.users(id)` | Client HR Admin |
| `support_user_id` | `uuid` | FK -> `auth.users(id)` | Ephemeral or scoped support account |
| `permitted_role` | `text` | `NOT NULL, default 'support_observer'` | Never grants unrestricted superuser |
| `reason` | `text` | `NOT NULL` | Ticket reference |
| `expires_at` | `timestamptz` | `NOT NULL` | e.g., `now() + interval '4 hours'` |
| `revoked_at` | `timestamptz` | | Instant client kill switch |
| `created_at` | `timestamptz` | `NOT NULL, default now()` | |

### `audit_logs`
* `id` (`uuid` PK), `actor_user_id` (`uuid`), `action` (`text NOT NULL`), `resource_type` (`text NOT NULL`), `resource_id` (`text`), `metadata` (`jsonb default '{}'`), `created_at` (`timestamptz NOT NULL default now()`).

---

## 6. Row Level Security (RLS) Baseline

1. **Deny by default:** Every table enables `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;`.
2. **Helper function:** `public.has_role(role_name text)` checks `user_roles` where `(expires_at IS NULL OR expires_at > now())`.
3. **Employees:** Users can `SELECT` their own `employees`, `attendance_records`, `leave_balances`, and `leave_requests`. `line_manager` can `SELECT` direct reports. `hr_manager` and `super_hr_admin` can manage company records.
4. **Support Observer:** `support_observer` has read-only access to technical/config tables (`company_settings`, `audit_logs`) and **no access** to sensitive HR/payroll tables unless explicitly scoped in a grant.
5. **Service Role:** Used only inside Vercel `/api/*` functions for user provisioning and administrative operations.
