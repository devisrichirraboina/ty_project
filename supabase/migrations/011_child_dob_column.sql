-- ============================================================
-- Migration 011: Add Date of Birth, Grade, and Status to child_profiles
-- ============================================================

-- 1. Add date_of_birth column
ALTER TABLE public.child_profiles
ADD COLUMN IF NOT EXISTS date_of_birth DATE;

-- 2. Add grade/class column
ALTER TABLE public.child_profiles
ADD COLUMN IF NOT EXISTS grade TEXT;


-- 3. Add preferred language column
ALTER TABLE public.child_profiles
ADD COLUMN IF NOT EXISTS preferred_language TEXT DEFAULT 'en';

-- 4. Add optional gender column
ALTER TABLE public.child_profiles
ADD COLUMN IF NOT EXISTS gender TEXT;


-- 5. Add active status flag for deactivation support
ALTER TABLE public.child_profiles
ADD COLUMN IF NOT EXISTS is_active BOOLEAN DEFAULT TRUE;

-- 6. Add comment documenting Synopsis M1/M2 rule:
-- Age is strictly derived from date_of_birth and must be between 10 and 18 years.
-- Full date_of_birth is kept private and NEVER exposed directly in the child app.
COMMENT ON COLUMN public.child_profiles.date_of_birth IS 'Private child DOB used to derive age (10-18 range enforced); never shown in child app';
