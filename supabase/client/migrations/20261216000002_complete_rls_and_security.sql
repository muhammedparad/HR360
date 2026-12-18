-- HR360 Client Database — Complete RLS Policies, Security Hardening & Audit Triggers
-- Version: 20261216000002

-- 1. Harden has_role() with fixed search_path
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
      AND r.name = role_name
      AND (ur.expires_at IS NULL OR ur.expires_at > now())
  );
$$;

-- Helper: returns current user's employee_id (if linked)
CREATE OR REPLACE FUNCTION public.current_employee_id()
RETURNS uuid
LANGUAGE sql
STABLE
SECURITY DEFINER
SET search_path = public
AS $$
  SELECT id FROM public.employees WHERE user_id = auth.uid() LIMIT 1;
$$;

-- 2. Extend support_access_grants for verified operator identity
ALTER TABLE public.support_access_grants
  ADD COLUMN IF NOT EXISTS operator_email text,
  ADD COLUMN IF NOT EXISTS verification_token_hash text,
  ADD COLUMN IF NOT EXISTS redeemed_at timestamptz;

-- 3. Automatic company_settings_history trigger
CREATE OR REPLACE FUNCTION public.log_company_settings_history()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
BEGIN
  INSERT INTO public.company_settings_history (
    settings_snapshot,
    changed_by,
    change_reason
  ) VALUES (
    to_jsonb(NEW),
    COALESCE(NEW.updated_by, auth.uid()),
    'Settings updated'
  );
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_company_settings_history ON public.company_settings;
CREATE TRIGGER trg_company_settings_history
  AFTER INSERT OR UPDATE ON public.company_settings
  FOR EACH ROW
  EXECUTE FUNCTION public.log_company_settings_history();

-- 4. Complete RLS Policies for ALL tables

-- company_settings (admin only for write; authenticated read)
DROP POLICY IF EXISTS "company_settings_insert_admin" ON public.company_settings;
CREATE POLICY "company_settings_insert_admin" ON public.company_settings
  FOR INSERT WITH CHECK (public.has_role('super_hr_admin'));

DROP POLICY IF EXISTS "company_settings_history_read_admin" ON public.company_settings_history;
CREATE POLICY "company_settings_history_read_admin" ON public.company_settings_history
  FOR SELECT USING (
    public.has_role('super_hr_admin') OR public.has_role('support_observer')
  );

-- branches, departments, designations (authenticated read, HR admin/manager write)
DROP POLICY IF EXISTS "branches_read_auth" ON public.branches;
CREATE POLICY "branches_read_auth" ON public.branches
  FOR SELECT USING (auth.uid() IS NOT NULL AND NOT public.has_role('support_observer'));

DROP POLICY IF EXISTS "branches_write_hr" ON public.branches;
CREATE POLICY "branches_write_hr" ON public.branches
  FOR ALL USING (public.has_role('super_hr_admin') OR public.has_role('hr_manager'))
  WITH CHECK (public.has_role('super_hr_admin') OR public.has_role('hr_manager'));

DROP POLICY IF EXISTS "departments_read_auth" ON public.departments;
CREATE POLICY "departments_read_auth" ON public.departments
  FOR SELECT USING (auth.uid() IS NOT NULL AND NOT public.has_role('support_observer'));

DROP POLICY IF EXISTS "departments_write_hr" ON public.departments;
CREATE POLICY "departments_write_hr" ON public.departments
  FOR ALL USING (public.has_role('super_hr_admin') OR public.has_role('hr_manager'))
  WITH CHECK (public.has_role('super_hr_admin') OR public.has_role('hr_manager'));

DROP POLICY IF EXISTS "designations_read_auth" ON public.designations;
CREATE POLICY "designations_read_auth" ON public.designations
  FOR SELECT USING (auth.uid() IS NOT NULL AND NOT public.has_role('support_observer'));

DROP POLICY IF EXISTS "designations_write_hr" ON public.designations;
CREATE POLICY "designations_write_hr" ON public.designations
  FOR ALL USING (public.has_role('super_hr_admin') OR public.has_role('hr_manager'))
  WITH CHECK (public.has_role('super_hr_admin') OR public.has_role('hr_manager'));

-- employees (self + line_manager direct reports + HR; NO support_observer)
DROP POLICY IF EXISTS "employees_select_self_or_hr" ON public.employees;
CREATE POLICY "employees_select_scoped" ON public.employees
  FOR SELECT USING (
    user_id = auth.uid()
    OR manager_id = public.current_employee_id()
    OR public.has_role('super_hr_admin')
    OR public.has_role('hr_manager')
  );

DROP POLICY IF EXISTS "employees_write_hr" ON public.employees;
CREATE POLICY "employees_write_hr" ON public.employees
  FOR INSERT WITH CHECK (public.has_role('super_hr_admin') OR public.has_role('hr_manager'));

DROP POLICY IF EXISTS "employees_update_hr" ON public.employees;
CREATE POLICY "employees_update_hr" ON public.employees
  FOR UPDATE USING (public.has_role('super_hr_admin') OR public.has_role('hr_manager'))
  WITH CHECK (public.has_role('super_hr_admin') OR public.has_role('hr_manager'));

-- roles & user_roles (prevent privilege escalation: only super_hr_admin can mutate)
DROP POLICY IF EXISTS "roles_read_auth" ON public.roles;
CREATE POLICY "roles_read_auth" ON public.roles
  FOR SELECT USING (auth.uid() IS NOT NULL);

DROP POLICY IF EXISTS "user_roles_read_self_or_admin" ON public.user_roles;
CREATE POLICY "user_roles_read_self_or_admin" ON public.user_roles
  FOR SELECT USING (
    user_id = auth.uid()
    OR public.has_role('super_hr_admin')
  );

DROP POLICY IF EXISTS "user_roles_write_super_admin" ON public.user_roles;
CREATE POLICY "user_roles_write_super_admin" ON public.user_roles
  FOR ALL USING (public.has_role('super_hr_admin'))
  WITH CHECK (public.has_role('super_hr_admin'));

-- shifts, shift_assignments, attendance_records
DROP POLICY IF EXISTS "shifts_read_auth" ON public.shifts;
CREATE POLICY "shifts_read_auth" ON public.shifts
  FOR SELECT USING (auth.uid() IS NOT NULL AND NOT public.has_role('support_observer'));

DROP POLICY IF EXISTS "shifts_write_hr" ON public.shifts;
CREATE POLICY "shifts_write_hr" ON public.shifts
  FOR ALL USING (public.has_role('super_hr_admin') OR public.has_role('hr_manager'))
  WITH CHECK (public.has_role('super_hr_admin') OR public.has_role('hr_manager'));

DROP POLICY IF EXISTS "shift_assignments_scoped" ON public.shift_assignments;
CREATE POLICY "shift_assignments_scoped" ON public.shift_assignments
  FOR SELECT USING (
    employee_id = public.current_employee_id()
    OR public.has_role('super_hr_admin')
    OR public.has_role('hr_manager')
  );

DROP POLICY IF EXISTS "shift_assignments_write_hr" ON public.shift_assignments;
CREATE POLICY "shift_assignments_write_hr" ON public.shift_assignments
  FOR ALL USING (public.has_role('super_hr_admin') OR public.has_role('hr_manager'))
  WITH CHECK (public.has_role('super_hr_admin') OR public.has_role('hr_manager'));

DROP POLICY IF EXISTS "attendance_select_scoped" ON public.attendance_records;
CREATE POLICY "attendance_select_scoped" ON public.attendance_records
  FOR SELECT USING (
    employee_id = public.current_employee_id()
    OR EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = attendance_records.employee_id
        AND e.manager_id = public.current_employee_id()
    )
    OR public.has_role('super_hr_admin')
    OR public.has_role('hr_manager')
  );

DROP POLICY IF EXISTS "attendance_write_hr" ON public.attendance_records;
CREATE POLICY "attendance_write_hr" ON public.attendance_records
  FOR ALL USING (public.has_role('super_hr_admin') OR public.has_role('hr_manager'))
  WITH CHECK (public.has_role('super_hr_admin') OR public.has_role('hr_manager'));

-- leave_types, holidays, leave_balances, leave_requests
DROP POLICY IF EXISTS "leave_types_read_auth" ON public.leave_types;
CREATE POLICY "leave_types_read_auth" ON public.leave_types
  FOR SELECT USING (auth.uid() IS NOT NULL AND NOT public.has_role('support_observer'));

DROP POLICY IF EXISTS "leave_types_write_hr" ON public.leave_types;
CREATE POLICY "leave_types_write_hr" ON public.leave_types
  FOR ALL USING (public.has_role('super_hr_admin') OR public.has_role('hr_manager'))
  WITH CHECK (public.has_role('super_hr_admin') OR public.has_role('hr_manager'));

DROP POLICY IF EXISTS "holidays_read_auth" ON public.holidays;
CREATE POLICY "holidays_read_auth" ON public.holidays
  FOR SELECT USING (auth.uid() IS NOT NULL AND NOT public.has_role('support_observer'));

DROP POLICY IF EXISTS "holidays_write_hr" ON public.holidays;
CREATE POLICY "holidays_write_hr" ON public.holidays
  FOR ALL USING (public.has_role('super_hr_admin') OR public.has_role('hr_manager'))
  WITH CHECK (public.has_role('super_hr_admin') OR public.has_role('hr_manager'));

DROP POLICY IF EXISTS "leave_balances_select_scoped" ON public.leave_balances;
CREATE POLICY "leave_balances_select_scoped" ON public.leave_balances
  FOR SELECT USING (
    employee_id = public.current_employee_id()
    OR public.has_role('super_hr_admin')
    OR public.has_role('hr_manager')
  );

DROP POLICY IF EXISTS "leave_balances_write_hr" ON public.leave_balances;
CREATE POLICY "leave_balances_write_hr" ON public.leave_balances
  FOR ALL USING (public.has_role('super_hr_admin') OR public.has_role('hr_manager'))
  WITH CHECK (public.has_role('super_hr_admin') OR public.has_role('hr_manager'));

DROP POLICY IF EXISTS "leave_requests_select_scoped" ON public.leave_requests;
CREATE POLICY "leave_requests_select_scoped" ON public.leave_requests
  FOR SELECT USING (
    employee_id = public.current_employee_id()
    OR EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = leave_requests.employee_id
        AND e.manager_id = public.current_employee_id()
    )
    OR public.has_role('super_hr_admin')
    OR public.has_role('hr_manager')
  );

DROP POLICY IF EXISTS "leave_requests_insert_self" ON public.leave_requests;
CREATE POLICY "leave_requests_insert_self" ON public.leave_requests
  FOR INSERT WITH CHECK (
    employee_id = public.current_employee_id()
    OR public.has_role('super_hr_admin')
    OR public.has_role('hr_manager')
  );

DROP POLICY IF EXISTS "leave_requests_update_approver" ON public.leave_requests;
CREATE POLICY "leave_requests_update_approver" ON public.leave_requests
  FOR UPDATE USING (
    EXISTS (
      SELECT 1 FROM public.employees e
      WHERE e.id = leave_requests.employee_id
        AND e.manager_id = public.current_employee_id()
    )
    OR public.has_role('super_hr_admin')
    OR public.has_role('hr_manager')
  );

-- support_access_grants (super_hr_admin only)
DROP POLICY IF EXISTS "support_grants_admin_only" ON public.support_access_grants;
CREATE POLICY "support_grants_admin_only" ON public.support_access_grants
  FOR ALL USING (public.has_role('super_hr_admin'))
  WITH CHECK (public.has_role('super_hr_admin'));

-- audit_logs (insert allowed for authenticated server/actions, read only admin/support_observer)
DROP POLICY IF EXISTS "audit_logs_insert_auth" ON public.audit_logs;
CREATE POLICY "audit_logs_insert_auth" ON public.audit_logs
  FOR INSERT WITH CHECK (auth.uid() IS NOT NULL);
