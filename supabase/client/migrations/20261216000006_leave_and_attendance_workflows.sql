-- HR360 Leave & Attendance Workflow Enhancements
-- Adds audit/creator metadata for direct leave recording & on-behalf entries,
-- and adds attendance verification statuses & correction audit fields.

ALTER TABLE public.leave_requests
  ADD COLUMN IF NOT EXISTS created_by_user_id uuid REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS entry_type text NOT NULL DEFAULT 'request';

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'leave_requests_entry_type_check'
  ) THEN
    ALTER TABLE public.leave_requests
      ADD CONSTRAINT leave_requests_entry_type_check
      CHECK (entry_type IN ('request', 'direct_record', 'hr_entry'));
  END IF;
END $$;

ALTER TABLE public.attendance_records
  ADD COLUMN IF NOT EXISTS verification_status text NOT NULL DEFAULT 'pending_verification',
  ADD COLUMN IF NOT EXISTS verified_by uuid REFERENCES public.employees(id),
  ADD COLUMN IF NOT EXISTS verified_at timestamptz,
  ADD COLUMN IF NOT EXISTS verification_notes text,
  ADD COLUMN IF NOT EXISTS correction_reason text,
  ADD COLUMN IF NOT EXISTS corrected_by uuid REFERENCES auth.users(id),
  ADD COLUMN IF NOT EXISTS corrected_at timestamptz;

DO $$
BEGIN
  IF NOT EXISTS (
    SELECT 1 FROM pg_constraint
    WHERE conname = 'attendance_records_verification_status_check'
  ) THEN
    ALTER TABLE public.attendance_records
      ADD CONSTRAINT attendance_records_verification_status_check
      CHECK (verification_status IN ('pending_verification', 'verified', 'correction_required', 'rejected'));
  END IF;
END $$;
