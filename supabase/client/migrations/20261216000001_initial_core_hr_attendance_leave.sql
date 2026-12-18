-- HR360 Client Database — Initial Schema (Core HR, Attendance, Leave, RBAC, Support & Audit)
-- Version: 20261216000001

CREATE EXTENSION IF NOT EXISTS "pgcrypto";

-- 1. Company Settings & History
CREATE TABLE IF NOT EXISTS public.company_settings (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  company_code text NOT NULL UNIQUE,
  company_name text NOT NULL,
  company_name_ar text,
  branding jsonb NOT NULL DEFAULT '{}'::jsonb,
  languages text[] NOT NULL DEFAULT '{en,ar}',
  default_language text NOT NULL DEFAULT 'en' CHECK (default_language IN ('en', 'ar')),
  default_currency char(3) NOT NULL DEFAULT 'OMR',
  modules jsonb NOT NULL DEFAULT '{"attendance":true,"leave":true,"payroll":false}'::jsonb,
  attendance_policy jsonb NOT NULL DEFAULT '{}'::jsonb,
  leave_policy jsonb NOT NULL DEFAULT '{}'::jsonb,
  telemetry_opt_in boolean NOT NULL DEFAULT false,
  updated_by uuid REFERENCES auth.users(id),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.company_settings_history (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  settings_snapshot jsonb NOT NULL,
  changed_by uuid REFERENCES auth.users(id),
  approved_by uuid REFERENCES auth.users(id),
  change_reason text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 2. Organization Structure
CREATE TABLE IF NOT EXISTS public.branches (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  name_ar text,
  code text UNIQUE,
  timezone text NOT NULL DEFAULT 'Asia/Muscat',
  is_active boolean NOT NULL DEFAULT true,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.departments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  name_ar text,
  parent_id uuid REFERENCES public.departments(id),
  manager_employee_id uuid,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.designations (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  title text NOT NULL,
  title_ar text,
  level int,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 3. Employees & RBAC
CREATE TABLE IF NOT EXISTS public.employees (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid UNIQUE REFERENCES auth.users(id),
  employee_code text NOT NULL UNIQUE,
  full_name text NOT NULL,
  full_name_ar text,
  work_email text UNIQUE,
  phone text,
  branch_id uuid REFERENCES public.branches(id),
  department_id uuid REFERENCES public.departments(id),
  designation_id uuid REFERENCES public.designations(id),
  manager_id uuid REFERENCES public.employees(id),
  employment_status text NOT NULL DEFAULT 'active' CHECK (employment_status IN ('active', 'on_leave', 'suspended', 'terminated')),
  hire_date date NOT NULL,
  termination_date date,
  preferred_language text NOT NULL DEFAULT 'en' CHECK (preferred_language IN ('en', 'ar')),
  created_at timestamptz NOT NULL DEFAULT now(),
  updated_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL UNIQUE CHECK (name IN ('super_hr_admin', 'hr_manager', 'line_manager', 'employee', 'support_observer')),
  permissions text[] NOT NULL DEFAULT '{}'
);

CREATE TABLE IF NOT EXISTS public.user_roles (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  user_id uuid NOT NULL REFERENCES auth.users(id) ON DELETE CASCADE,
  role_id uuid NOT NULL REFERENCES public.roles(id) ON DELETE CASCADE,
  granted_by uuid REFERENCES auth.users(id),
  expires_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now(),
  UNIQUE (user_id, role_id)
);

-- 4. Attendance
CREATE TABLE IF NOT EXISTS public.shifts (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  name_ar text,
  start_time time NOT NULL,
  end_time time NOT NULL,
  break_minutes int NOT NULL DEFAULT 0,
  grace_minutes int NOT NULL DEFAULT 15,
  work_days int[] NOT NULL DEFAULT '{7,1,2,3,4}'
);

CREATE TABLE IF NOT EXISTS public.shift_assignments (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  shift_id uuid NOT NULL REFERENCES public.shifts(id),
  effective_from date NOT NULL,
  effective_to date
);

CREATE TABLE IF NOT EXISTS public.attendance_records (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  attendance_date date NOT NULL,
  shift_id uuid REFERENCES public.shifts(id),
  check_in_at timestamptz,
  check_out_at timestamptz,
  status text NOT NULL CHECK (status IN ('present', 'absent', 'late', 'half_day', 'on_leave', 'holiday')),
  worked_minutes int NOT NULL DEFAULT 0,
  overtime_minutes int NOT NULL DEFAULT 0,
  source text NOT NULL DEFAULT 'web' CHECK (source IN ('web', 'manual_hr', 'import')),
  notes text,
  UNIQUE (employee_id, attendance_date)
);

-- 5. Leave
CREATE TABLE IF NOT EXISTS public.leave_types (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  code text NOT NULL UNIQUE,
  name text NOT NULL,
  name_ar text,
  is_paid boolean NOT NULL DEFAULT true,
  annual_allowance_days numeric(5,2) NOT NULL,
  requires_attachment boolean NOT NULL DEFAULT false,
  is_active boolean NOT NULL DEFAULT true
);

CREATE TABLE IF NOT EXISTS public.holidays (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  name text NOT NULL,
  name_ar text,
  holiday_date date NOT NULL,
  calendar_system text NOT NULL DEFAULT 'gregorian' CHECK (calendar_system IN ('gregorian', 'hijri')),
  hijri_date_label text,
  branch_id uuid REFERENCES public.branches(id)
);

CREATE TABLE IF NOT EXISTS public.leave_balances (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  leave_type_id uuid NOT NULL REFERENCES public.leave_types(id),
  year int NOT NULL,
  entitled_days numeric(6,2) NOT NULL,
  used_days numeric(6,2) NOT NULL DEFAULT 0,
  pending_days numeric(6,2) NOT NULL DEFAULT 0,
  UNIQUE (employee_id, leave_type_id, year)
);

CREATE TABLE IF NOT EXISTS public.leave_requests (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  employee_id uuid NOT NULL REFERENCES public.employees(id) ON DELETE CASCADE,
  leave_type_id uuid NOT NULL REFERENCES public.leave_types(id),
  start_date date NOT NULL,
  end_date date NOT NULL,
  total_days numeric(5,2) NOT NULL,
  reason text,
  status text NOT NULL DEFAULT 'pending' CHECK (status IN ('pending', 'approved', 'rejected', 'cancelled')),
  reviewed_by uuid REFERENCES public.employees(id),
  reviewed_at timestamptz,
  review_notes text,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 6. Break-Glass Support & Audit
CREATE TABLE IF NOT EXISTS public.support_access_grants (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  granted_by uuid NOT NULL REFERENCES auth.users(id),
  support_user_id uuid REFERENCES auth.users(id),
  permitted_role text NOT NULL DEFAULT 'support_observer',
  reason text NOT NULL,
  expires_at timestamptz NOT NULL,
  revoked_at timestamptz,
  created_at timestamptz NOT NULL DEFAULT now()
);

CREATE TABLE IF NOT EXISTS public.audit_logs (
  id uuid PRIMARY KEY DEFAULT gen_random_uuid(),
  actor_user_id uuid REFERENCES auth.users(id),
  action text NOT NULL,
  resource_type text NOT NULL,
  resource_id text,
  metadata jsonb NOT NULL DEFAULT '{}'::jsonb,
  created_at timestamptz NOT NULL DEFAULT now()
);

-- 7. Seed default roles
INSERT INTO public.roles (name, permissions) VALUES
  ('super_hr_admin', ARRAY['*']),
  ('hr_manager', ARRAY['employees:manage', 'attendance:manage', 'leave:manage']),
  ('line_manager', ARRAY['team:read', 'leave:approve']),
  ('employee', ARRAY['self:read', 'attendance:self', 'leave:self']),
  ('support_observer', ARRAY['config:read', 'audit:read'])
ON CONFLICT (name) DO NOTHING;

-- 8. Row Level Security Baseline
ALTER TABLE public.company_settings ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.company_settings_history ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.branches ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.departments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.designations ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.employees ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.user_roles ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shifts ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.shift_assignments ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.attendance_records ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_types ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.holidays ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_balances ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.leave_requests ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.support_access_grants ENABLE ROW LEVEL SECURITY;
ALTER TABLE public.audit_logs ENABLE ROW LEVEL SECURITY;

CREATE OR REPLACE FUNCTION public.has_role(role_name text)
RETURNS boolean
LANGUAGE sql
STABLE
SECURITY DEFINER
AS $$
  SELECT EXISTS (
    SELECT 1
    FROM public.user_roles ur
    JOIN public.roles r ON r.id = ur.role_id
    WHERE ur.user_id = auth.uid()
      AND r.name = role_name
      AND (ur.expires_at IS NULL OR ur.expires_at > now())
  );
$$;

CREATE POLICY "employees_select_self_or_hr" ON public.employees
  FOR SELECT USING (
    user_id = auth.uid()
    OR public.has_role('super_hr_admin')
    OR public.has_role('hr_manager')
  );

CREATE POLICY "company_settings_read_authenticated" ON public.company_settings
  FOR SELECT USING (auth.uid() IS NOT NULL);

CREATE POLICY "company_settings_update_admin" ON public.company_settings
  FOR UPDATE USING (public.has_role('super_hr_admin'));

CREATE POLICY "audit_logs_read_admin_or_support" ON public.audit_logs
  FOR SELECT USING (
    public.has_role('super_hr_admin')
    OR public.has_role('support_observer')
  );
