-- HR360 Employee Registration & Onboarding Fields
ALTER TABLE public.employees
  ADD COLUMN IF NOT EXISTS date_of_birth date,
  ADD COLUMN IF NOT EXISTS gender text,
  ADD COLUMN IF NOT EXISTS nationality text,
  ADD COLUMN IF NOT EXISTS personal_email text,
  ADD COLUMN IF NOT EXISTS emergency_contact_name text,
  ADD COLUMN IF NOT EXISTS emergency_contact_phone text,
  ADD COLUMN IF NOT EXISTS residential_address text,
  ADD COLUMN IF NOT EXISTS employment_type text NOT NULL DEFAULT 'full_time',
  ADD COLUMN IF NOT EXISTS work_location text,
  ADD COLUMN IF NOT EXISTS account_status text NOT NULL DEFAULT 'none',
  ADD COLUMN IF NOT EXISTS skills text,
  ADD COLUMN IF NOT EXISTS qualifications text,
  ADD COLUMN IF NOT EXISTS previous_experience text,
  ADD COLUMN IF NOT EXISTS notes text,
  ADD COLUMN IF NOT EXISTS hr_remarks text;

ALTER TABLE public.employees DROP CONSTRAINT IF EXISTS employees_employment_status_check;
ALTER TABLE public.employees
  ADD CONSTRAINT employees_employment_status_check
  CHECK (employment_status IN ('active', 'probation', 'on_leave', 'suspended', 'terminated'));

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'employees_employment_type_check'
  ) THEN
    ALTER TABLE public.employees
      ADD CONSTRAINT employees_employment_type_check
      CHECK (employment_type IN ('full_time', 'part_time', 'contract', 'temporary'));
  END IF;
END $$;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint WHERE conname = 'employees_account_status_check'
  ) THEN
    ALTER TABLE public.employees
      ADD CONSTRAINT employees_account_status_check
      CHECK (account_status IN ('none', 'active', 'pending_invitation'));
  END IF;
END $$;
