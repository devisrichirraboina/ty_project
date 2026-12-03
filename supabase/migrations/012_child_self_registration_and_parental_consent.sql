-- ==============================================================================
-- Migration 012: Child Self-Registration, Profile Auto-Provisioning & Parental Consent
-- ==============================================================================
-- Task 1 & Consent Rules:
-- 1. Extend child_profiles schema:
--    - username (unique, case-insensitive index)
--    - status ('pending_parent_consent', 'active', 'inactive')
-- 2. Extend consents table:
--    - parent_email, code_hash, expires_at, attempts, status ('PENDING', 'APPROVED', 'DECLINED', 'EXPIRED')
-- 3. BEFORE INSERT Trigger on auth.users:
--    - When raw_user_meta_data ->> 'role' = 'child':
--      * Compute exact age from full date_of_birth (must be >= 10 and <= 18 on insert date)
--      * Reject with EXCEPTION if age < 10 or age > 18 or DOB missing/invalid
--      * Sets raw_app_meta_data.role = 'child'
--      * Sets raw_app_meta_data.status = 'active' (or 'pending_parent_consent')
-- 4. AFTER INSERT Trigger on auth.users:
--    - Security Definer: Automatically inserts into public.profiles AND public.child_profiles
--    - Never requires client INSERT policy for children
-- 5. Backfill:
--    - Creates missing public.profiles and public.child_profiles for existing child users
-- ==============================================================================

-- 1. EXTEND child_profiles TABLE
ALTER TABLE public.child_profiles
  ADD COLUMN IF NOT EXISTS username TEXT,
  ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active';

-- Note: Unique index on username is applied after deduplication in step 6

-- 2. EXTEND consents TABLE FOR PARENTAL CONSENT CODES
ALTER TABLE public.consents
  ADD COLUMN IF NOT EXISTS parent_email TEXT,
  ADD COLUMN IF NOT EXISTS code_hash TEXT,
  ADD COLUMN IF NOT EXISTS attempts INTEGER NOT NULL DEFAULT 0,
  ADD COLUMN IF NOT EXISTS expires_at TIMESTAMPTZ,
  ADD COLUMN IF NOT EXISTS verified_at TIMESTAMPTZ;

-- Drop check constraint on status if it exists and allow new states
ALTER TABLE public.consents DROP CONSTRAINT IF EXISTS consents_status_check;
ALTER TABLE public.consents ADD CONSTRAINT consents_status_check 
  CHECK (status IN ('PENDING', 'GRANTED', 'APPROVED', 'DECLINED', 'WITHDRAWN', 'EXPIRED'));

-- Enable Realtime for consents and child_profiles so child app detects parent approval immediately
DO $$
BEGIN
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.consents;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
  BEGIN
    ALTER PUBLICATION supabase_realtime ADD TABLE public.child_profiles;
  EXCEPTION WHEN OTHERS THEN NULL;
  END;
END $$;

-- 3. EXACT AGE CALCULATION HELPER (Server-side)
CREATE OR REPLACE FUNCTION public.calculate_age_from_dob(dob DATE)
RETURNS INTEGER
LANGUAGE plpgsql
IMMUTABLE
AS $$
DECLARE
  today DATE := CURRENT_DATE;
  calculated_age INTEGER;
BEGIN
  IF dob IS NULL THEN
    RETURN NULL;
  END IF;

  calculated_age := date_part('year', age(today, dob));
  RETURN calculated_age;
END;
$$;

-- 4. BEFORE INSERT TRIGGER ON auth.users (Role stamp & strict server age validation)
CREATE OR REPLACE FUNCTION public.handle_new_user_role()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  requested_role TEXT;
  assigned_role TEXT;
  assigned_status TEXT;
  user_dob_str TEXT;
  user_dob DATE;
  child_age INTEGER;
BEGIN
  requested_role := lower(trim(coalesce(new.raw_user_meta_data ->> 'role', '')));
  user_dob_str := coalesce(new.raw_user_meta_data ->> 'date_of_birth', '');

  -- 1. Counselor
  IF requested_role = 'counselor' THEN
    assigned_role := 'counselor';
    assigned_status := 'pending';

  -- 2. Parent
  ELSIF requested_role = 'parent' THEN
    assigned_role := 'parent';
    assigned_status := 'active';

  -- 3. Child (Self-Registration or Provisioned)
  ELSIF requested_role = 'child' THEN
    IF user_dob_str = '' THEN
      RAISE EXCEPTION 'Date of birth is required for child registration.';
    END IF;

    BEGIN
      user_dob := user_dob_str::DATE;
    EXCEPTION WHEN OTHERS THEN
      RAISE EXCEPTION 'Invalid date of birth format. Must be YYYY-MM-DD.';
    END;

    -- Strict age calculation on server: must be between 10 and 18 inclusive
    child_age := public.calculate_age_from_dob(user_dob);

    IF child_age < 10 THEN
      RAISE EXCEPTION 'AlphaCare registration is restricted to ages 10 to 18. Age % is below the minimum age of 10.', child_age;
    ELSIF child_age > 18 THEN
      RAISE EXCEPTION 'AlphaCare child accounts are restricted to ages 10 to 18. Age % exceeds the maximum child age.', child_age;
    END IF;

    assigned_role := 'child';
    -- If parent email is provided, status is pending_parent_consent, otherwise active
    IF coalesce(new.raw_user_meta_data ->> 'parent_email', '') <> '' THEN
      assigned_status := 'pending_parent_consent';
    ELSE
      assigned_status := 'active';
    END IF;

  -- 4. Admin or Unauthorized
  ELSE
    IF requested_role = 'admin' THEN
      RAISE EXCEPTION 'Admin accounts cannot be created via self registration.';
    END IF;

    -- If created with existing app_metadata role, preserve it
    IF (new.raw_app_meta_data ->> 'role') = 'child' THEN
      assigned_role := 'child';
      assigned_status := 'active';
    ELSE
      assigned_role := 'parent';
      assigned_status := 'active';
    END IF;
  END IF;

  -- Stamp the trusted role and status into raw_app_meta_data
  new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object(
    'role', assigned_role,
    'status', assigned_status
  );

  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_set_role ON auth.users;
CREATE TRIGGER on_auth_user_created_set_role
  BEFORE INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user_role();

-- 5. AFTER INSERT TRIGGER ON auth.users (Automated Profile Provisioning)
CREATE OR REPLACE FUNCTION public.handle_new_user_profile()
RETURNS trigger
LANGUAGE plpgsql
SECURITY DEFINER
AS $$
DECLARE
  assigned_role TEXT;
  assigned_status TEXT;
  full_name_val TEXT;
  username_val TEXT;
  dob_val DATE;
  computed_age INTEGER;
BEGIN
  assigned_role := coalesce(new.raw_app_meta_data ->> 'role', 'parent');
  assigned_status := coalesce(new.raw_app_meta_data ->> 'status', 'active');
  full_name_val := coalesce(new.raw_user_meta_data ->> 'name', new.raw_user_meta_data ->> 'full_name', 'User');
  username_val := coalesce(new.raw_user_meta_data ->> 'username', split_part(coalesce(new.email, 'user'), '@', 1));

  -- 1. Insert central profiles row
  INSERT INTO public.profiles (id, role, full_name, phone, status)
  VALUES (
    new.id,
    assigned_role,
    full_name_val,
    coalesce(new.raw_user_meta_data ->> 'phone', ''),
    CASE 
      WHEN assigned_status = 'pending_parent_consent' THEN 'pending'
      ELSE assigned_status 
    END
  )
  ON CONFLICT (id) DO UPDATE SET
    role = excluded.role,
    full_name = CASE WHEN excluded.full_name <> '' THEN excluded.full_name ELSE profiles.full_name END,
    status = excluded.status,
    updated_at = now();

  -- 2. Role-specific profile table creation
  IF assigned_role = 'child' THEN
    IF (new.raw_user_meta_data ->> 'date_of_birth') IS NOT NULL AND (new.raw_user_meta_data ->> 'date_of_birth') <> '' THEN
      BEGIN
        dob_val := (new.raw_user_meta_data ->> 'date_of_birth')::DATE;
        computed_age := public.calculate_age_from_dob(dob_val);
      EXCEPTION WHEN OTHERS THEN
        dob_val := NULL;
        computed_age := coalesce((new.raw_user_meta_data ->> 'age')::INTEGER, 13);
      END;
    ELSE
      computed_age := coalesce((new.raw_user_meta_data ->> 'age')::INTEGER, 13);
    END IF;

    INSERT INTO public.child_profiles (
      user_id,
      parent_id,
      name,
      username,
      date_of_birth,
      age,
      status,
      is_active
    )
    VALUES (
      new.id,
      NULL,
      full_name_val,
      username_val,
      dob_val,
      computed_age,
      assigned_status,
      TRUE
    )
    ON CONFLICT (user_id) DO UPDATE SET
      name = excluded.name,
      username = coalesce(child_profiles.username, excluded.username),
      date_of_birth = coalesce(child_profiles.date_of_birth, excluded.date_of_birth),
      age = coalesce(child_profiles.age, excluded.age),
      status = excluded.status;

  ELSIF assigned_role = 'parent' THEN
    INSERT INTO public.parent_profiles (user_id, full_name, phone)
    VALUES (new.id, full_name_val, coalesce(new.raw_user_meta_data ->> 'phone', ''))
    ON CONFLICT (user_id) DO NOTHING;

  ELSIF assigned_role = 'counselor' THEN
    INSERT INTO public.counselor_profiles (
      user_id, full_name, phone, qualification, specialization, experience, application_status
    )
    VALUES (
      new.id,
      full_name_val,
      coalesce(new.raw_user_meta_data ->> 'phone', ''),
      coalesce(new.raw_user_meta_data ->> 'qualification', ''),
      coalesce(new.raw_user_meta_data ->> 'specialization', ''),
      coalesce(new.raw_user_meta_data ->> 'experience', ''),
      'pending'
    )
    ON CONFLICT (user_id) DO NOTHING;
  END IF;

  RETURN new;
END;
$$;

DROP TRIGGER IF EXISTS on_auth_user_created_profile ON auth.users;
CREATE TRIGGER on_auth_user_created_profile
  AFTER INSERT ON auth.users
  FOR EACH ROW EXECUTE FUNCTION public.handle_new_user_profile();

-- 6. BACKFILL EXISTING CHILD USERS WITH SAFE USERNAME UNIQUENESS
DO $$
DECLARE
  r RECORD;
  c_dob DATE;
  c_age INTEGER;
  c_name TEXT;
  base_username TEXT;
  candidate_username TEXT;
  suffix INTEGER;
BEGIN
  FOR r IN (
    SELECT u.id, u.email, u.raw_user_meta_data, u.raw_app_meta_data
    FROM auth.users u
    WHERE (u.raw_user_meta_data ->> 'role') = 'child'
       OR (u.raw_app_meta_data ->> 'role') = 'child'
       OR u.email LIKE '%@child.alphacare.internal'
    ORDER BY u.created_at ASC
  ) LOOP
    c_name := coalesce(r.raw_user_meta_data ->> 'name', r.raw_user_meta_data ->> 'full_name', split_part(r.email, '@', 1));
    base_username := lower(trim(coalesce(r.raw_user_meta_data ->> 'username', split_part(r.email, '@', 1))));
    
    -- Clean base username to alphanumeric
    base_username := regexp_replace(base_username, '[^a-z0-9_]', '', 'g');
    IF base_username = '' THEN
      base_username := 'child_' || substr(r.id::text, 1, 6);
    END IF;

    -- Check if child_profiles already has this user
    SELECT username INTO candidate_username
    FROM public.child_profiles
    WHERE user_id = r.id;

    -- If no username or not matching, find a conflict-free unique username
    IF candidate_username IS NULL OR candidate_username = '' THEN
      candidate_username := base_username;
      suffix := 1;
      WHILE EXISTS (
        SELECT 1 FROM public.child_profiles 
        WHERE lower(trim(username)) = lower(trim(candidate_username)) 
          AND user_id <> r.id
      ) LOOP
        candidate_username := base_username || '_' || suffix::text;
        suffix := suffix + 1;
      END LOOP;
    END IF;

    IF (r.raw_user_meta_data ->> 'date_of_birth') IS NOT NULL AND (r.raw_user_meta_data ->> 'date_of_birth') <> '' THEN
      BEGIN
        c_dob := (r.raw_user_meta_data ->> 'date_of_birth')::DATE;
        c_age := public.calculate_age_from_dob(c_dob);
      EXCEPTION WHEN OTHERS THEN
        c_dob := NULL;
        c_age := 13;
      END;
    ELSE
      c_dob := NULL;
      c_age := 13;
    END IF;

    -- Ensure app_metadata has role: child
    UPDATE auth.users
    SET raw_app_meta_data = coalesce(raw_app_meta_data, '{}'::jsonb) || jsonb_build_object('role', 'child', 'status', 'active')
    WHERE id = r.id;

    -- Ensure profiles row exists
    INSERT INTO public.profiles (id, role, full_name, status)
    VALUES (r.id, 'child', c_name, 'active')
    ON CONFLICT (id) DO UPDATE SET role = 'child', status = 'active';

    -- Ensure child_profiles row exists with unique candidate_username
    INSERT INTO public.child_profiles (user_id, parent_id, name, username, date_of_birth, age, status, is_active)
    VALUES (r.id, NULL, c_name, candidate_username, c_dob, c_age, 'active', TRUE)
    ON CONFLICT (user_id) DO UPDATE SET
      username = coalesce(child_profiles.username, candidate_username),
      date_of_birth = coalesce(child_profiles.date_of_birth, excluded.date_of_birth),
      age = coalesce(child_profiles.age, excluded.age),
      status = 'active';
  END LOOP;
END $$;

-- 7. CLEAN UP ANY HISTORICAL PRE-EXISTING DUPLICATES BEFORE CREATING UNIQUE INDEX
DO $$
DECLARE
  dup RECORD;
  dup_user RECORD;
  counter INTEGER;
BEGIN
  FOR dup IN (
    SELECT lower(trim(username)) AS uname, COUNT(*) 
    FROM public.child_profiles 
    WHERE username IS NOT NULL AND trim(username) <> ''
    GROUP BY lower(trim(username)) 
    HAVING COUNT(*) > 1
  ) LOOP
    counter := 1;
    FOR dup_user IN (
      SELECT id, user_id, username 
      FROM public.child_profiles 
      WHERE lower(trim(username)) = dup.uname 
      ORDER BY created_at ASC NULLS LAST, id ASC
    ) LOOP
      IF counter > 1 THEN
        UPDATE public.child_profiles
        SET username = dup.uname || '_' || counter::text
        WHERE id = dup_user.id;
      END IF;
      counter := counter + 1;
    END LOOP;
  END LOOP;
END $$;

-- 8. APPLY UNIQUE CASE-INSENSITIVE INDEX ON USERNAME
DROP INDEX IF EXISTS idx_child_profiles_username_lower;
CREATE UNIQUE INDEX idx_child_profiles_username_lower
  ON public.child_profiles (LOWER(TRIM(username)))
  WHERE username IS NOT NULL;

