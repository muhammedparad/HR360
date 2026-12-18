-- HR360 Client Database — Phase 2: Document Management, Payroll Core & Notifications
-- Version: 20261216000003
-- Note: Monetary values use NUMERIC(14,3) and/or integer minor units (baisa for OMR)
--       to prevent floating-point rounding errors.

-- 1. Document Management
CREATE TABLE IF NOT EXISTS public.document_categories (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  name_ar text,
  requires_expiry boolean NOT NULL DEFAULT false
);

CREATE TABLE IF NOT EXISTS public.employee_documents (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  category_id uuid NOT NULL REFERENCES public.document_categories(id),
  title text NOT NULL,
  document_number text,
  storage_path text NOT NULL,
  issue_date date,
  expiry_date date,
  status text NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'expired', 'archived')),
  uploaded_by uuid REFERENCES auth.users(id),
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Payroll Core (Pluggable, Jurisdiction-Agnostic)
CREATE TABLE IF NOT EXISTS public.salary_structures (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  currency char(3) NOT NULL DEFAULT 'OMR',
  basic_salary numeric(14,3) NOT NULL CHECK (basic_salary >= 0),
  effective_from date NOT NULL,
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.salary_components (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  salary_structure_id uuid NOT NULL REFERENCES public.salary_structures(id) ON DELETE CASCADE,
  name text NOT NULL,
  name_ar text,
  component_type text NOT NULL CHECK (component_type IN ('earning', 'deduction')),
  amount numeric(14,3) NOT NULL CHECK (amount >= 0)
);

CREATE TABLE IF NOT EXISTS public.payroll_periods (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  period_code text NOT NULL UNIQUE,
  start_date date NOT NULL,
  end_date date NOT NULL,
  currency char(3) NOT NULL DEFAULT 'OMR',
  status text NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'approved', 'paid')),
  approved_by uuid REFERENCES auth.users(id),
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.payroll_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payroll_period_id uuid NOT NULL REFERENCES public.payroll_periods(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  currency char(3) NOT NULL DEFAULT 'OMR',
  basic_salary numeric(14,3) NOT NULL DEFAULT 0,
  total_earnings numeric(14,3) NOT NULL DEFAULT 0,
  total_deductions numeric(14,3) NOT NULL DEFAULT 0,
  net_salary numeric(14,3) NOT NULL DEFAULT 0,
  breakdown jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (payroll_period_id, employee_id)
);

-- 3. Notifications
CREATE TABLE IF NOT EXISTS public.notifications (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  category text NOT NULL DEFAULT 'system',
  title text NOT NULL,
  title_ar text,
  body text NOT NULL,
  is_read boolean NOT NULL DEFAULT false,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- Seed default document categories
INSERT INTO public.document_categories (code, name, name_ar, requires_expiry) VALUES
  ('PASSPORT', 'Passport', 'جواز السفر', true),
  ('RESIDENT_CARD', 'Resident Card / Civil ID', 'البطاقة المدنية / الإقامة', true),
  ('VISA', 'Visa', 'التأشيرة', true),
  ('CONTRACT', 'Employment Contract', 'عقد العمل', true),
  ('CERTIFICATE', 'Certificate', 'شهادة', false)
ON CONFLICT (code) DO NOTHING;

-- 4. Row Level Security (Strict Isolation — Zero support_observer access to Payroll/Docs)
ALTER TABLE public.document_categories ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employee_documents ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_structures ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.salary_components ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_periods ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.notifications ENABLE ROW LEVEL SECURITY;

CREATE POLICY "doc_categories_read" ON public.document_categories
  FOR SELECT USING (auth.uid() IS NOT NULL AND NOT public.has_role('support_observer'));

CREATE POLICY "employee_docs_select_scoped" ON public.employee_documents
  FOR SELECT USING (
    employee_id = public.current_employee_id()
    OR public.has_role('super_hr_admin')
    OR public.has_role('hr_manager')
  );

CREATE POLICY "employee_docs_write_hr" ON public.employee_documents
  FOR ALL USING (public.has_role('super_hr_admin') OR public.has_role('hr_manager'))
  WITH CHECK (public.has_role('super_hr_admin') OR public.has_role('hr_manager'));

CREATE POLICY "salary_structures_hr_only" ON public.salary_structures
  FOR ALL USING (public.has_role('super_hr_admin') OR public.has_role('hr_manager'))
  WITH CHECK (public.has_role('super_hr_admin') OR public.has_role('hr_manager'));

CREATE POLICY "salary_components_hr_only" ON public.salary_components
  FOR ALL USING (public.has_role('super_hr_admin') OR public.has_role('hr_manager'))
  WITH CHECK (public.has_role('super_hr_admin') OR public.has_role('hr_manager'));

CREATE POLICY "payroll_periods_read" ON public.payroll_periods
  FOR SELECT USING (auth.uid() IS NOT NULL AND NOT public.has_role('support_observer'));

CREATE POLICY "payroll_periods_write_hr" ON public.payroll_periods
  FOR ALL USING (public.has_role('super_hr_admin') OR public.has_role('hr_manager'))
  WITH CHECK (public.has_role('super_hr_admin') OR public.has_role('hr_manager'));

CREATE POLICY "payroll_records_select_scoped" ON public.payroll_records
  FOR SELECT USING (
    (
      employee_id = public.current_employee_id()
      AND EXISTS (
        SELECT 1 FROM public.payroll_periods p
        WHERE p.id = payroll_records.payroll_period_id
          AND p.status IN ('approved', 'paid')
      )
    )
    OR public.has_role('super_hr_admin')
    OR public.has_role('hr_manager')
  );

CREATE POLICY "payroll_records_write_hr" ON public.payroll_records
  FOR ALL USING (public.has_role('super_hr_admin') OR public.has_role('hr_manager'))
  WITH CHECK (public.has_role('super_hr_admin') OR public.has_role('hr_manager'));

CREATE POLICY "notifications_self_only" ON public.notifications
  FOR ALL USING (user_id = auth.uid())
  WITH CHECK (user_id = auth.uid());
