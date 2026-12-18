-- HR360 V2.0 — Phase 2-6: Invitations, Central Brevo Email Queue, Excel Imports & Setup Wizard
-- Version: 20261218000011

BEGIN;

-- 1. Persistent Company Setup Wizard Progress (First HR Manager Onboarding)
CREATE TABLE IF NOT EXISTS public.setup_wizard_progress (
  tenant_id uuid PRIMARY KEY REFERENCES public.tenants(id) ON DELETE CASCADE,
  current_step int NOT NULL DEFAULT 1 CHECK (current_step BETWEEN 1 AND 6),
  completed boolean NOT NULL DEFAULT false,
  step_data jsonb NOT NULL DEFAULT '{}'::jsonb,
  updated_by uuid REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Secure Single-Use Invitations (HR Manager & Bulk Employee Invitations)
CREATE TABLE IF NOT EXISTS public.invitations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  employee_id uuid REFERENCES public.employees(id) ON DELETE CASCADE,
  email text NOT NULL,
  full_name text NOT NULL,
  role_name text NOT NULL CHECK (role_name IN ('hr_manager', 'line_manager', 'employee')),
  token_hash text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN (
      'not_invited',
      'pending',
      'queued',
      'sending',
      'accepted_by_provider',
      'delivered',
      'bounced',
      'failed',
      'expired',
      'activated',
      'revoked'
    )),
  expires_at timestamptz NOT NULL,
  invited_by uuid REFERENCES auth.users(id),
  accepted_at timestamptz,
  revoked_at timestamptz,
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_invitations_tenant_status ON public.invitations(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_invitations_employee ON public.invitations(tenant_id, employee_id);

-- 3. Persistent Transactional Email Queue (Brevo)
CREATE TABLE IF NOT EXISTS public.email_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  recipient_email text NOT NULL,
  recipient_name text,
  template_id text NOT NULL,
  template_version int NOT NULL DEFAULT 1,
  locale text NOT NULL DEFAULT 'en' CHECK (locale IN ('en', 'ar')),
  related_resource text,
  priority int NOT NULL DEFAULT 5,
  idempotency_key text NOT NULL UNIQUE,
  payload jsonb NOT NULL DEFAULT '{}'::jsonb,
  provider_message_id text,
  retry_count int NOT NULL DEFAULT 0,
  next_retry_at timestamptz,
  status text NOT NULL DEFAULT 'queued'
    CHECK (status IN ('queued', 'sending', 'accepted_by_provider', 'delivered', 'bounced', 'failed')),
  last_error text,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE INDEX IF NOT EXISTS idx_email_jobs_tenant_status ON public.email_jobs(tenant_id, status, created_at DESC);
CREATE INDEX IF NOT EXISTS idx_email_jobs_provider_msg ON public.email_jobs(provider_message_id) WHERE provider_message_id IS NOT NULL;

-- 4. Persistent Excel Employee Import Jobs
CREATE TABLE IF NOT EXISTS public.import_jobs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  created_by uuid REFERENCES auth.users(id),
  file_name text NOT NULL,
  template_version text NOT NULL DEFAULT 'v2.0',
  idempotency_key text NOT NULL UNIQUE,
  status text NOT NULL DEFAULT 'pending'
    CHECK (status IN ('pending', 'processing', 'completed', 'completed_with_errors', 'failed')),
  total_rows int NOT NULL DEFAULT 0,
  imported_rows int NOT NULL DEFAULT 0,
  failed_rows int NOT NULL DEFAULT 0,
  errors jsonb NOT NULL DEFAULT '[]'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  completed_at timestamptz
);

CREATE INDEX IF NOT EXISTS idx_import_jobs_tenant_created ON public.import_jobs(tenant_id, created_at DESC);

-- Enable RLS on all new V2.0 tables
ALTER TABLE public.setup_wizard_progress ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.invitations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.email_jobs ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.import_jobs ENABLE ROW LEVEL SECURITY;

CREATE POLICY "setup_wizard_hr_all" ON public.setup_wizard_progress
  FOR ALL TO authenticated
  USING (tenant_id = public.current_tenant_id() AND public.has_role('hr_manager'))
  WITH CHECK (tenant_id = public.current_tenant_id() AND public.has_role('hr_manager'));

CREATE POLICY "invitations_hr_all" ON public.invitations
  FOR ALL TO authenticated
  USING (tenant_id = public.current_tenant_id() AND public.has_role('hr_manager'))
  WITH CHECK (tenant_id = public.current_tenant_id() AND public.has_role('hr_manager'));

CREATE POLICY "email_jobs_hr_read" ON public.email_jobs
  FOR SELECT TO authenticated
  USING (tenant_id = public.current_tenant_id() AND public.has_role('hr_manager'));

CREATE POLICY "import_jobs_hr_all" ON public.import_jobs
  FOR ALL TO authenticated
  USING (tenant_id = public.current_tenant_id() AND public.has_role('hr_manager'))
  WITH CHECK (tenant_id = public.current_tenant_id() AND public.has_role('hr_manager'));

COMMIT;
