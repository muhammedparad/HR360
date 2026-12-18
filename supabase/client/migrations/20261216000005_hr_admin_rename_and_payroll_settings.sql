-- HR360 Client Database — Role Naming Correction (hr_admin) & Payroll Settings/Catalog
-- Version: 20261216000005

-- 1. Rename super_hr_admin -> hr_admin in roles table & constraint
ALTER TABLE public.roles DROP CONSTRAINT IF EXISTS roles_name_check;
UPDATE public.roles SET name = 'hr_admin' WHERE name = 'super_hr_admin';
ALTER TABLE public.roles
  ADD CONSTRAINT roles_name_check
  CHECK (name IN ('hr_admin', 'hr_manager', 'line_manager', 'employee', 'support_observer'));

-- Keep has_role() compatible during transition while enforcing hr_admin
CREATE OR REPLACE FUNCTION public.has_role(role_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid()
      AND r.name = CASE WHEN role_name = 'super_hr_admin' THEN 'hr_admin' ELSE role_name END
      AND (ur.expires_at IS NULL OR ur.expires_at > now())
  );
$$;

-- 2. Extend payroll_periods status to include 'calculated'
ALTER TABLE public.payroll_periods DROP CONSTRAINT IF EXISTS payroll_periods_status_check;
ALTER TABLE public.payroll_periods
  ADD CONSTRAINT payroll_periods_status_check
  CHECK (status IN ('draft', 'calculated', 'approved', 'paid'));

-- 3. Add payroll_settings to company_settings
ALTER TABLE public.company_settings
  ADD COLUMN IF NOT EXISTS payroll_settings jsonb NOT NULL DEFAULT '{"frequency":"monthly","currency":"OMR","requireApprovalBeforeLock":true,"autoPublishPayslips":false}'::jsonb;

-- 4. Configurable Payroll Component Catalog (Allowances & Deductions)
CREATE TABLE IF NOT EXISTS public.payroll_component_catalog (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE,
  name_ar text,
  component_type text NOT NULL CHECK (component_type IN ('earning', 'deduction')),
  calculation_method text NOT NULL DEFAULT 'fixed' CHECK (calculation_method IN ('fixed', 'variable')),
  default_amount numeric(14,3) NOT NULL DEFAULT 0 CHECK (default_amount >= 0),
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

INSERT INTO public.payroll_component_catalog (name, name_ar, component_type, calculation_method, default_amount) VALUES
  ('Housing Allowance', 'بدل سكن', 'earning', 'fixed', 150.000),
  ('Transport Allowance', 'بدل نقل', 'earning', 'fixed', 50.000),
  ('Phone Allowance', 'بدل هاتف', 'earning', 'fixed', 15.000),
  ('Salary Advance Recovery', 'استرداد سلفة راتب', 'deduction', 'variable', 0.000),
  ('Unpaid Leave Deduction', 'خصم إجازة بدون راتب', 'deduction', 'variable', 0.000)
ON CONFLICT (name) DO NOTHING;

ALTER TABLE public.payroll_component_catalog ENABLE ROW LEVEL SECURITY;

CREATE POLICY "payroll_catalog_read_hr" ON public.payroll_component_catalog
  FOR SELECT USING (public.has_role('hr_admin') OR public.has_role('hr_manager'));

CREATE POLICY "payroll_catalog_write_admin" ON public.payroll_component_catalog
  FOR ALL USING (public.has_role('hr_admin'))
  WITH CHECK (public.has_role('hr_admin'));
