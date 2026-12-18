-- HR360 V2.0 — Phase 1: Multi-Tenancy Foundation & Strict Tenant Isolation
-- Version: 20261218000010
-- Preserves all V1.0 data by creating a default tenant from existing company_settings
-- and backfilling tenant_id + tenant_memberships atomically.

BEGIN;

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Core Tenant Registry (Central SaaS & Dedicated Enterprise)
CREATE TABLE IF NOT EXISTS public.tenants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_code text NOT NULL UNIQUE,
  company_name text NOT NULL,
  company_name_ar text,
  deployment_model text NOT NULL DEFAULT 'central_saas'
    CHECK (deployment_model IN ('central_saas', 'dedicated_enterprise')),
  subscription_plan text NOT NULL DEFAULT 'standard',
  subscription_status text NOT NULL DEFAULT 'active'
    CHECK (subscription_status IN ('trial', 'active', 'past_due', 'suspended', 'cancelled', 'expired')),
  workspace_status text NOT NULL DEFAULT 'active'
    CHECK (workspace_status IN (
      'provisioning',
      'pending_hr_activation',
      'setup_in_progress',
      'active',
      'suspended',
      'expired',
      'offboarding',
      'archived'
    )),
  country text NOT NULL DEFAULT 'OM',
  setup_completed boolean NOT NULL DEFAULT false,
  setup_completed_at timestamptz,
  config jsonb NOT NULL DEFAULT '{}'::jsonb,
  company_identity jsonb NOT NULL DEFAULT '{}'::jsonb,
  activated_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Trusted Tenant Memberships (Server-side source of truth for tenant resolution)
CREATE TABLE IF NOT EXISTS public.tenant_memberships (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  tenant_id uuid NOT NULL REFERENCES public.tenants(id) ON DELETE CASCADE,
  role_name text NOT NULL CHECK (role_name IN ('hr_manager', 'line_manager', 'employee', 'support_observer')),
  membership_status text NOT NULL DEFAULT 'active'
    CHECK (membership_status IN ('active', 'invited', 'suspended', 'revoked', 'expired')),
  granted_at timestamptz NOT NULL DEFAULT now(),
  granted_by uuid REFERENCES auth.users(id),
  revoked_at timestamptz,
  expires_at timestamptz,
  UNIQUE (user_id, tenant_id)
);

CREATE INDEX IF NOT EXISTS idx_tenant_memberships_user ON public.tenant_memberships(user_id, membership_status);
CREATE INDEX IF NOT EXISTS idx_tenant_memberships_tenant ON public.tenant_memberships(tenant_id, membership_status);

ALTER TABLE public.tenants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.tenant_memberships ENABLE ROW LEVEL SECURITY;

-- 3. Seed/Backfill Default Tenant from existing V1.0 company_settings
DO $$
DECLARE
  v_tenant_id uuid;
  v_code text;
  v_name text;
  v_name_ar text;
BEGIN
  SELECT id INTO v_tenant_id FROM public.tenants ORDER BY created_at ASC LIMIT 1;

  IF v_tenant_id IS NULL THEN
    SELECT company_code, company_name, company_name_ar
    INTO v_code, v_name, v_name_ar
    FROM public.company_settings
    ORDER BY updated_at ASC NULLS LAST
    LIMIT 1;

    INSERT INTO public.tenants (
      company_code,
      company_name,
      company_name_ar,
      deployment_model,
      subscription_status,
      workspace_status,
      setup_completed,
      setup_completed_at,
      activated_at
    )
    VALUES (
      COALESCE(NULLIF(trim(v_code), ''), 'CLIENT_001'),
      COALESCE(NULLIF(trim(v_name), ''), 'HR360 Default Company'),
      v_name_ar,
      'central_saas',
      'active',
      'active',
      true,
      now(),
      now()
    )
    RETURNING id INTO v_tenant_id;
  END IF;

  -- Backfill tenant_memberships for all existing V1.0 users
  INSERT INTO public.tenant_memberships (user_id, tenant_id, role_name, membership_status)
  SELECT DISTINCT ON (ur.user_id)
    ur.user_id,
    v_tenant_id,
    CASE
      WHEN r.name IN ('hr_manager', 'line_manager', 'employee', 'support_observer') THEN r.name
      ELSE 'employee'
    END,
    'active'
  FROM public.user_roles ur
  JOIN public.roles r ON r.id = ur.role_id
  ON CONFLICT (user_id, tenant_id) DO NOTHING;

  -- Also ensure any employee with a user_id has a membership row
  INSERT INTO public.tenant_memberships (user_id, tenant_id, role_name, membership_status)
  SELECT e.user_id, v_tenant_id, 'employee', 'active'
  FROM public.employees e
  WHERE e.user_id IS NOT NULL
  ON CONFLICT (user_id, tenant_id) DO NOTHING;
END $$;

-- 4. Add tenant_id to all company-owned V1.0 tables and backfill existing rows
DO $$
DECLARE
  v_default_tenant uuid;
  t_name text;
  v_tables text[] := ARRAY[
    'company_settings',
    'company_settings_history',
    'branches',
    'departments',
    'designations',
    'employees',
    'user_roles',
    'shifts',
    'shift_assignments',
    'attendance_records',
    'leave_types',
    'holidays',
    'leave_balances',
    'leave_requests',
    'support_access_grants',
    'audit_logs',
    'document_categories',
    'employee_documents',
    'salary_structures',
    'salary_components',
    'payroll_periods',
    'payroll_records',
    'payroll_component_catalog',
    'payroll_adjustments',
    'payroll_payments',
    'notifications'
  ];
BEGIN
  SELECT id INTO v_default_tenant FROM public.tenants ORDER BY created_at ASC LIMIT 1;

  FOREACH t_name IN ARRAY v_tables LOOP
    IF to_regclass('public.' || t_name) IS NOT NULL THEN
      EXECUTE format('ALTER TABLE public.%I ADD COLUMN IF NOT EXISTS tenant_id uuid REFERENCES public.tenants(id) ON DELETE CASCADE', t_name);
      IF v_default_tenant IS NOT NULL THEN
        EXECUTE format('UPDATE public.%I SET tenant_id = $1 WHERE tenant_id IS NULL', t_name) USING v_default_tenant;
      END IF;
      EXECUTE format('ALTER TABLE public.%I ALTER COLUMN tenant_id SET NOT NULL', t_name);
      EXECUTE format('CREATE INDEX IF NOT EXISTS %I ON public.%I(tenant_id)', 'idx_' || t_name || '_tenant_id', t_name);
    END IF;
  END LOOP;
END $$;

-- 5. Convert global UNIQUE constraints to tenant-scoped UNIQUE(tenant_id, ...)
ALTER TABLE public.company_settings DROP CONSTRAINT IF EXISTS company_settings_company_code_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_company_settings_tenant_code ON public.company_settings(tenant_id, company_code);

ALTER TABLE public.branches DROP CONSTRAINT IF EXISTS branches_code_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_branches_tenant_code ON public.branches(tenant_id, code) WHERE code IS NOT NULL;

ALTER TABLE public.employees DROP CONSTRAINT IF EXISTS employees_employee_code_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_employees_tenant_code ON public.employees(tenant_id, employee_code);

ALTER TABLE public.employees DROP CONSTRAINT IF EXISTS employees_work_email_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_employees_tenant_work_email ON public.employees(tenant_id, work_email) WHERE work_email IS NOT NULL;

ALTER TABLE public.leave_types DROP CONSTRAINT IF EXISTS leave_types_code_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_leave_types_tenant_code ON public.leave_types(tenant_id, code);

ALTER TABLE public.document_categories DROP CONSTRAINT IF EXISTS document_categories_code_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_doc_categories_tenant_code ON public.document_categories(tenant_id, code);

ALTER TABLE public.payroll_periods DROP CONSTRAINT IF EXISTS payroll_periods_period_code_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_payroll_periods_tenant_code ON public.payroll_periods(tenant_id, period_code);

ALTER TABLE public.payroll_component_catalog DROP CONSTRAINT IF EXISTS payroll_component_catalog_name_key;
CREATE UNIQUE INDEX IF NOT EXISTS idx_payroll_catalog_tenant_name ON public.payroll_component_catalog(tenant_id, name);

-- Additional multi-tenant query performance indexes (Section 14.3)
CREATE INDEX IF NOT EXISTS idx_employees_tenant_status ON public.employees(tenant_id, employment_status);
CREATE INDEX IF NOT EXISTS idx_attendance_tenant_date ON public.attendance_records(tenant_id, attendance_date DESC);
CREATE INDEX IF NOT EXISTS idx_leave_requests_tenant_status ON public.leave_requests(tenant_id, status);
CREATE INDEX IF NOT EXISTS idx_notifications_tenant_user ON public.notifications(tenant_id, user_id, is_read);
CREATE INDEX IF NOT EXISTS idx_audit_logs_tenant_created ON public.audit_logs(tenant_id, created_at DESC);

-- 6. Tenant-aware Security Helper Functions
CREATE OR REPLACE FUNCTION public.current_tenant_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT tm.tenant_id
  FROM public.tenant_memberships tm
  JOIN public.tenants t ON t.id = tm.tenant_id
  WHERE tm.user_id = auth.uid()
    AND tm.membership_status = 'active'
    AND (tm.expires_at IS NULL OR tm.expires_at > now())
    AND t.workspace_status IN ('pending_hr_activation', 'setup_in_progress', 'active')
  ORDER BY tm.granted_at ASC
  LIMIT 1;
$$;

CREATE OR REPLACE FUNCTION public.has_role(role_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.tenant_memberships tm
    WHERE tm.user_id = auth.uid()
      AND tm.tenant_id = public.current_tenant_id()
      AND tm.membership_status = 'active'
      AND (tm.expires_at IS NULL OR tm.expires_at > now())
      AND tm.role_name = $1
  ) OR EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid()
      AND ur.tenant_id = public.current_tenant_id()
      AND (ur.expires_at IS NULL OR ur.expires_at > now())
      AND r.name = $1
  );
$$;

CREATE OR REPLACE FUNCTION public.current_employee_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id
  FROM public.employees
  WHERE user_id = auth.uid()
    AND tenant_id = public.current_tenant_id()
  LIMIT 1;
$$;

-- 7. Strict Tenant-Scoped RLS Policies
DROP POLICY IF EXISTS "tenants_select_member" ON public.tenants;
CREATE POLICY "tenants_select_member" ON public.tenants
  FOR SELECT TO authenticated
  USING (id = public.current_tenant_id());

DROP POLICY IF EXISTS "memberships_select_self_or_hr" ON public.tenant_memberships;
CREATE POLICY "memberships_select_self_or_hr" ON public.tenant_memberships
  FOR SELECT TO authenticated
  USING (
    user_id = auth.uid()
    OR (tenant_id = public.current_tenant_id() AND public.has_role('hr_manager'))
  );

DROP POLICY IF EXISTS "company_settings_read_authenticated" ON public.company_settings;
CREATE POLICY "company_settings_read_authenticated" ON public.company_settings
  FOR SELECT TO authenticated
  USING (tenant_id = public.current_tenant_id());

DROP POLICY IF EXISTS "company_settings_update_admin" ON public.company_settings;
CREATE POLICY "company_settings_update_admin" ON public.company_settings
  FOR UPDATE TO authenticated
  USING (tenant_id = public.current_tenant_id() AND public.has_role('hr_manager'))
  WITH CHECK (tenant_id = public.current_tenant_id() AND public.has_role('hr_manager'));

DROP POLICY IF EXISTS "company_settings_insert_admin" ON public.company_settings;
CREATE POLICY "company_settings_insert_admin" ON public.company_settings
  FOR INSERT TO authenticated
  WITH CHECK (tenant_id = public.current_tenant_id() AND public.has_role('hr_manager'));

DROP POLICY IF EXISTS "employees_select_self_or_hr" ON public.employees;
DROP POLICY IF EXISTS "employees_select_scoped" ON public.employees;
CREATE POLICY "employees_select_scoped" ON public.employees
  FOR SELECT TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND (
      user_id = auth.uid()
      OR public.has_role('hr_manager')
      OR (public.has_role('line_manager') AND manager_id = public.current_employee_id())
    )
  );

DROP POLICY IF EXISTS "employees_write_hr" ON public.employees;
CREATE POLICY "employees_write_hr" ON public.employees
  FOR INSERT TO authenticated
  WITH CHECK (tenant_id = public.current_tenant_id() AND public.has_role('hr_manager'));

DROP POLICY IF EXISTS "employees_update_hr" ON public.employees;
CREATE POLICY "employees_update_hr" ON public.employees
  FOR UPDATE TO authenticated
  USING (tenant_id = public.current_tenant_id() AND public.has_role('hr_manager'))
  WITH CHECK (tenant_id = public.current_tenant_id() AND public.has_role('hr_manager'));

DROP POLICY IF EXISTS "attendance_select_scoped" ON public.attendance_records;
CREATE POLICY "attendance_select_scoped" ON public.attendance_records
  FOR SELECT TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND (
      employee_id = public.current_employee_id()
      OR public.has_role('hr_manager')
      OR (
        public.has_role('line_manager')
        AND employee_id IN (
          SELECT id FROM public.employees
          WHERE tenant_id = public.current_tenant_id()
            AND manager_id = public.current_employee_id()
        )
      )
    )
  );

DROP POLICY IF EXISTS "attendance_write_hr" ON public.attendance_records;
CREATE POLICY "attendance_write_hr" ON public.attendance_records
  FOR ALL TO authenticated
  USING (tenant_id = public.current_tenant_id() AND public.has_role('hr_manager'))
  WITH CHECK (tenant_id = public.current_tenant_id() AND public.has_role('hr_manager'));

DROP POLICY IF EXISTS "leave_requests_select_scoped" ON public.leave_requests;
CREATE POLICY "leave_requests_select_scoped" ON public.leave_requests
  FOR SELECT TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND (
      employee_id = public.current_employee_id()
      OR public.has_role('hr_manager')
      OR (
        public.has_role('line_manager')
        AND employee_id IN (
          SELECT id FROM public.employees
          WHERE tenant_id = public.current_tenant_id()
            AND manager_id = public.current_employee_id()
        )
      )
    )
  );

DROP POLICY IF EXISTS "employee_docs_select_scoped" ON public.employee_documents;
CREATE POLICY "employee_docs_select_scoped" ON public.employee_documents
  FOR SELECT TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND (
      employee_id = public.current_employee_id()
      OR public.has_role('hr_manager')
    )
  );

DROP POLICY IF EXISTS "employee_docs_write_hr" ON public.employee_documents;
CREATE POLICY "employee_docs_write_hr" ON public.employee_documents
  FOR ALL TO authenticated
  USING (tenant_id = public.current_tenant_id() AND public.has_role('hr_manager'))
  WITH CHECK (tenant_id = public.current_tenant_id() AND public.has_role('hr_manager'));

DROP POLICY IF EXISTS "payroll_records_select_scoped" ON public.payroll_records;
CREATE POLICY "payroll_records_select_scoped" ON public.payroll_records
  FOR SELECT TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND (
      public.has_role('hr_manager')
      OR (
        employee_id = public.current_employee_id()
        AND EXISTS (
          SELECT 1 FROM public.payroll_periods pp
          WHERE pp.id = payroll_period_id
            AND pp.tenant_id = public.current_tenant_id()
            AND pp.status IN ('approved', 'paid')
        )
      )
    )
  );

DROP POLICY IF EXISTS "notifications_self_only" ON public.notifications;
CREATE POLICY "notifications_self_only" ON public.notifications
  FOR ALL TO authenticated
  USING (tenant_id = public.current_tenant_id() AND user_id = auth.uid())
  WITH CHECK (tenant_id = public.current_tenant_id() AND user_id = auth.uid());

DROP POLICY IF EXISTS "audit_logs_read_admin_or_support" ON public.audit_logs;
CREATE POLICY "audit_logs_read_admin_or_support" ON public.audit_logs
  FOR SELECT TO authenticated
  USING (
    tenant_id = public.current_tenant_id()
    AND (public.has_role('hr_manager') OR public.has_role('support_observer'))
  );

COMMIT;
