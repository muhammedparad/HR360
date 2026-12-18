-- PART A: Remove hr_admin & super_hr_admin completely; hr_manager is highest client HR role
DO $$
DECLARE
  v_hr_mgr_id uuid;
  v_old_role record;
BEGIN
  SELECT id INTO v_hr_mgr_id FROM public.roles WHERE name = 'hr_manager' LIMIT 1;
  IF v_hr_mgr_id IS NULL THEN
    INSERT INTO public.roles (name, permissions)
    VALUES ('hr_manager', ARRAY['*'])
    RETURNING id INTO v_hr_mgr_id;
  ELSE
    UPDATE public.roles SET permissions = ARRAY['*'] WHERE id = v_hr_mgr_id;
  END IF;

  FOR v_old_role IN
    SELECT id FROM public.roles WHERE name IN ('hr_admin', 'super_hr_admin')
  LOOP
    INSERT INTO public.user_roles (user_id, role_id, granted_by)
    SELECT user_id, v_hr_mgr_id, granted_by
    FROM public.user_roles
    WHERE role_id = v_old_role.id
    ON CONFLICT DO NOTHING;

    DELETE FROM public.user_roles WHERE role_id = v_old_role.id;
    DELETE FROM public.roles WHERE id = v_old_role.id;
  END LOOP;
END $$;

ALTER TABLE public.roles DROP CONSTRAINT IF EXISTS roles_name_check;
ALTER TABLE public.roles
  ADD CONSTRAINT roles_name_check
  CHECK (name IN ('hr_manager', 'line_manager', 'employee', 'support_observer'));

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
      AND r.name = CASE
        WHEN role_name IN ('super_hr_admin', 'hr_admin') THEN 'hr_manager'
        ELSE role_name
      END
  );
$$;

-- PART B: Complete Payroll System Schema Extensions
ALTER TABLE public.salary_structures
  ADD COLUMN IF NOT EXISTS effective_to date,
  ADD COLUMN IF NOT EXISTS status text NOT NULL DEFAULT 'active',
  ADD COLUMN IF NOT EXISTS payment_frequency text NOT NULL DEFAULT 'monthly';

ALTER TABLE public.payroll_periods
  ADD COLUMN IF NOT EXISTS payment_date date,
  ADD COLUMN IF NOT EXISTS version integer NOT NULL DEFAULT 1,
  ADD COLUMN IF NOT EXISTS locked_at timestamptz,
  ADD COLUMN IF NOT EXISTS total_employees integer NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS gross_total numeric(14,3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS deductions_total numeric(14,3) NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS net_total numeric(14,3) NOT NULL DEFAULT 0;

CREATE TABLE IF NOT EXISTS public.payroll_adjustments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payroll_period_id uuid NOT NULL REFERENCES public.payroll_periods(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  component_name text NOT NULL,
  adjustment_type text NOT NULL CHECK (adjustment_type IN ('earning', 'deduction')),
  category text NOT NULL DEFAULT 'other' CHECK (category IN (
    'bonus', 'incentive', 'commission', 'overtime', 'reimbursement',
    'loan_repayment', 'salary_advance', 'unpaid_leave', 'other'
  )),
  amount numeric(14,3) NOT NULL CHECK (amount >= 0),
  description text NOT NULL,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected')),
  created_by uuid REFERENCES auth.users(id),
  approved_by uuid REFERENCES auth.users(id),
  approved_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (payroll_period_id, employee_id, component_name, adjustment_type)
);

CREATE TABLE IF NOT EXISTS public.payroll_payments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  payroll_period_id uuid NOT NULL REFERENCES public.payroll_periods(id) ON DELETE CASCADE,
  payroll_record_id uuid NOT NULL UNIQUE REFERENCES public.payroll_records(id) ON DELETE CASCADE,
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  currency char(3) NOT NULL DEFAULT 'OMR',
  net_amount numeric(14,3) NOT NULL,
  payment_method text NOT NULL DEFAULT 'bank_transfer' CHECK (payment_method IN ('bank_transfer', 'cash', 'other')),
  payment_date date,
  transaction_reference text,
  status text NOT NULL DEFAULT 'awaiting_payment' CHECK (status IN (
    'awaiting_payment', 'processing', 'paid', 'failed', 'on_hold'
  )),
  notes text,
  recorded_by uuid REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now(),
  created_at timestamptz NOT NULL DEFAULT now()
);

ALTER TABLE public.payroll_adjustments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.payroll_payments ENABLE ROW LEVEL SECURITY;

DROP POLICY IF EXISTS payroll_adjustments_hr_all ON public.payroll_adjustments;
CREATE POLICY payroll_adjustments_hr_all ON public.payroll_adjustments
  FOR ALL USING (public.has_role('hr_manager'))
  WITH CHECK (public.has_role('hr_manager'));

DROP POLICY IF EXISTS payroll_payments_hr_all ON public.payroll_payments;
CREATE POLICY payroll_payments_hr_all ON public.payroll_payments
  FOR ALL USING (public.has_role('hr_manager'))
  WITH CHECK (public.has_role('hr_manager'));

DROP POLICY IF EXISTS payroll_payments_self_read ON public.payroll_payments;
CREATE POLICY payroll_payments_self_read ON public.payroll_payments
  FOR SELECT USING (
    EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = payroll_payments.employee_id AND e.user_id = auth.uid()
    )
  );
