-- Digital Petti Control Plane Database — Initial Schema
-- Version: 20261216000001
-- STRICT BOUNDARY: Zero client employee/HR PII or plaintext secrets.

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

CREATE TABLE IF NOT EXISTS public.clients (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_code text NOT NULL UNIQUE,
  company_name text NOT NULL,
  primary_contact_name text NOT NULL,
  primary_contact_email text NOT NULL,
  country text NOT NULL DEFAULT 'OM',
  status text NOT NULL DEFAULT 'onboarding' CHECK (status IN ('onboarding', 'active', 'suspended', 'offboarded')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.installations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  environment text NOT NULL DEFAULT 'production' CHECK (environment IN ('staging', 'production')),
  hosting_provider text NOT NULL DEFAULT 'vercel' CHECK (hosting_provider IN ('vercel', 'render')),
  app_url text NOT NULL,
  supabase_region text NOT NULL,
  current_version text,
  connection_status text NOT NULL DEFAULT 'pending' CHECK (connection_status IN ('pending', 'connected', 'disconnected', 'revoked')),
  auto_deploy_enabled boolean NOT NULL DEFAULT false,
  last_health_check_at timestamptz,
  last_health_status text NOT NULL DEFAULT 'unknown' CHECK (last_health_status IN ('healthy', 'degraded', 'down', 'unknown')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.installation_credentials (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  installation_id uuid NOT NULL REFERENCES public.installations(id) ON DELETE CASCADE,
  key_id text NOT NULL UNIQUE,
  token_hash text NOT NULL,
  enrollment_token_hash text,
  enrollment_expires_at timestamptz,
  rotated_at timestamptz,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.provider_connections (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  client_id uuid NOT NULL REFERENCES public.clients(id) ON DELETE CASCADE,
  provider text NOT NULL CHECK (provider IN ('vercel', 'supabase', 'render', 'google')),
  account_reference text NOT NULL,
  status text NOT NULL CHECK (status IN ('connected', 'disconnected', 'revoked', 'expired')),
  granted_scopes text[] NOT NULL DEFAULT '{}',
  encrypted_secret_ref text,
  authorized_at timestamptz,
  revoked_at timestamptz
);

CREATE TABLE IF NOT EXISTS public.releases (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  version text NOT NULL UNIQUE,
  changelog text NOT NULL,
  migration_version text NOT NULL,
  artifact_ref text NOT NULL,
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'staging_verified', 'approved', 'deprecated')),
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.deployment_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  installation_id uuid NOT NULL REFERENCES public.installations(id) ON DELETE CASCADE,
  release_id uuid NOT NULL REFERENCES public.releases(id),
  mode text NOT NULL CHECK (mode IN ('manual', 'automated')),
  status text NOT NULL CHECK (status IN ('pending_approval', 'running', 'succeeded', 'failed', 'rolled_back')),
  triggered_by uuid,
  started_at timestamptz,
  completed_at timestamptz,
  summary text
);

CREATE TABLE IF NOT EXISTS public.deployment_approvals (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  deployment_job_id uuid NOT NULL REFERENCES public.deployment_jobs(id) ON DELETE CASCADE,
  approved_by_actor text NOT NULL,
  approval_type text NOT NULL CHECK (approval_type IN ('digital_petti', 'client')),
  decision text NOT NULL CHECK (decision IN ('approved', 'rejected')),
  decided_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.health_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  installation_id uuid NOT NULL REFERENCES public.installations(id) ON DELETE CASCADE,
  app_version text NOT NULL,
  status text NOT NULL CHECK (status IN ('healthy', 'degraded', 'down')),
  db_connected boolean NOT NULL,
  response_time_ms int,
  checked_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.error_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  installation_id uuid NOT NULL REFERENCES public.installations(id) ON DELETE CASCADE,
  app_version text NOT NULL,
  service_name text NOT NULL,
  error_code text NOT NULL,
  severity text NOT NULL CHECK (severity IN ('info', 'warning', 'error', 'critical')),
  sanitized_message text NOT NULL CHECK (char_length(sanitized_message) <= 500),
  deployment_id text,
  occurred_at timestamptz NOT NULL
);

CREATE TABLE IF NOT EXISTS public.backup_reports (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  installation_id uuid NOT NULL REFERENCES public.installations(id) ON DELETE CASCADE,
  backup_type text NOT NULL CHECK (backup_type IN ('database', 'storage', 'config')),
  status text NOT NULL CHECK (status IN ('verified', 'failed')),
  backup_timestamp timestamptz NOT NULL,
  verified_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.recovery_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  installation_id uuid NOT NULL REFERENCES public.installations(id) ON DELETE CASCADE,
  failure_type text NOT NULL,
  backup_report_id uuid REFERENCES public.backup_reports(id),
  status text NOT NULL,
  restored_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_events (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_id uuid,
  actor_role text NOT NULL,
  action text NOT NULL,
  target_type text NOT NULL,
  target_id text,
  result text NOT NULL CHECK (result IN ('success', 'denied', 'error')),
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Enable RLS on all Control Plane tables (accessed by NestJS backend via service role)
ALTER TABLE public.clients ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.installations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.installation_credentials ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.provider_connections ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.releases ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deployment_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.deployment_approvals ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.health_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.error_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.backup_reports ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.recovery_events ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_events ENABLE ROW LEVEL SECURITY;
