-- HR360 Centralized Currency Configuration
ALTER TABLE public.company_settings
  ADD COLUMN IF NOT EXISTS currency_symbol text NOT NULL DEFAULT 'OMR',
  ADD COLUMN IF NOT EXISTS currency_decimal_places integer NOT NULL DEFAULT 3;

UPDATE public.company_settings
SET
  currency_symbol = CASE UPPER(TRIM(default_currency))
    WHEN 'INR' THEN '₹'
    WHEN 'USD' THEN '$'
    WHEN 'EUR' THEN '€'
    WHEN 'GBP' THEN '£'
    ELSE UPPER(TRIM(default_currency))
  END,
  currency_decimal_places = CASE
    WHEN UPPER(TRIM(default_currency)) IN ('OMR', 'BHD', 'KWD', 'JOD', 'IQD') THEN 3
    ELSE 2
  END;
