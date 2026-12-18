-- HR360 Client Database — Phase 3 Production Hardening
-- Version: 20261216000004

-- 1. Enforce private Storage bucket for HR documents
INSERT INTO storage.buckets (id, name, public)
VALUES ('hr-documents', 'hr-documents', false)
ON CONFLICT (id) DO UPDATE SET public = false;

-- 2. Prevent mutations on locked (approved/paid) payroll_records at DB level
CREATE OR REPLACE FUNCTION public.prevent_locked_payroll_mutation()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
SET search_path = public
AS $$
DECLARE
  period_status text;
BEGIN
  SELECT status INTO period_status
  FROM public.payroll_periods
  WHERE id = COALESCE(NEW.payroll_period_id, OLD.payroll_period_id);

  IF period_status IN ('approved', 'paid') THEN
    RAISE EXCEPTION 'Payroll period is locked (%) and cannot be modified', period_status;
  END IF;
  RETURN NEW;
END;
$$;

DROP TRIGGER IF EXISTS trg_prevent_locked_payroll_mutation ON public.payroll_records;
CREATE TRIGGER trg_prevent_locked_payroll_mutation
  BEFORE INSERT OR UPDATE OR DELETE ON public.payroll_records
  FOR EACH ROW
  EXECUTE FUNCTION public.prevent_locked_payroll_mutation();

-- 3. Add operator_key_fingerprint to support_access_grants for cryptographic identity binding
ALTER TABLE public.support_access_grants
  ADD COLUMN IF NOT EXISTS operator_key_fingerprint text;
