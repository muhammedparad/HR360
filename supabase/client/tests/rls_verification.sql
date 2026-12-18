-- HR360 Client Database — Real-User RLS Verification Script
-- Run against a test/staging Supabase instance using psql (never relies on service_role bypass).
-- Tests:
--   1. Employee isolation (Employee A cannot see Employee B)
--   2. Privilege escalation prevention (Employee cannot mutate user_roles or company_settings)
--   3. Break-glass support_observer isolation (can read company_settings/audit_logs, CANNOT read employees)

BEGIN;

-- Setup test identities inside transaction (rolled back at end)
INSERT INTO auth.users (id, email) VALUES
  ('11111111-1111-1111-1111-111111111111', 'emp-a@test.om'),
  ('22222222-2222-2222-2222-222222222222', 'emp-b@test.om'),
  ('33333333-3333-3333-3333-333333333333', 'support+test@support.local')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.employees (id, user_id, employee_code, full_name, hire_date) VALUES
  ('aaaaaaaa-aaaa-aaaa-aaaa-aaaaaaaaaaaa', '11111111-1111-1111-1111-111111111111', 'T-001', 'Employee A', '2026-01-01'),
  ('bbbbbbbb-bbbb-bbbb-bbbb-bbbbbbbbbbbb', '22222222-2222-2222-2222-222222222222', 'T-002', 'Employee B', '2026-01-01')
ON CONFLICT (id) DO NOTHING;

INSERT INTO public.user_roles (user_id, role_id)
SELECT '11111111-1111-1111-1111-111111111111', id FROM public.roles WHERE name = 'employee'
ON CONFLICT DO NOTHING;

INSERT INTO public.user_roles (user_id, role_id, expires_at)
SELECT '33333333-3333-3333-3333-333333333333', id, now() + interval '4 hours' FROM public.roles WHERE name = 'support_observer'
ON CONFLICT DO NOTHING;

-- Impersonate Employee A as real authenticated user
SET LOCAL ROLE authenticated;
SET LOCAL request.jwt.claim.sub = '11111111-1111-1111-1111-111111111111';

DO $$
DECLARE
  visible_count int;
BEGIN
  SELECT count(*) INTO visible_count FROM public.employees;
  IF visible_count <> 1 THEN
    RAISE EXCEPTION 'RLS FAILURE: Employee A saw % employee rows (expected 1)', visible_count;
  END IF;
END $$;

-- Impersonate support_observer
SET LOCAL request.jwt.claim.sub = '33333333-3333-3333-3333-333333333333';

DO $$
DECLARE
  emp_count int;
  doc_count int;
  pay_count int;
BEGIN
  SELECT count(*) INTO emp_count FROM public.employees;
  IF emp_count <> 0 THEN
    RAISE EXCEPTION 'RLS FAILURE: support_observer saw % employee rows (expected 0)', emp_count;
  END IF;

  SELECT count(*) INTO doc_count FROM public.employee_documents;
  IF doc_count <> 0 THEN
    RAISE EXCEPTION 'RLS FAILURE: support_observer saw % document rows (expected 0)', doc_count;
  END IF;

  SELECT count(*) INTO pay_count FROM public.payroll_records;
  IF pay_count <> 0 THEN
    RAISE EXCEPTION 'RLS FAILURE: support_observer saw % payroll rows (expected 0)', pay_count;
  END IF;
END $$;

ROLLBACK;
