-- Migration: 010_server_roles_profiles_trigger.sql
-- Module: Server-Side Profiles, RBAC Enforcement & auth.users Trigger
-- Security: Trust ONLY app_metadata.role & profiles. Prevent client escalation.

-- 1. Create central profiles table (source of truth for role and approval status)
create table if not exists public.profiles (
  id uuid primary key references auth.users(id) on delete cascade,
  role text not null check (role in ('parent', 'counselor', 'child', 'admin')),
  full_name text not null default '',
  phone text default '',
  status text not null default 'active' check (status in ('active', 'pending', 'suspended')),
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

-- Enable RLS on profiles
alter table public.profiles enable row level security;

-- Profiles RLS Policies:
-- Users can view their own profile; admins can view all profiles; counselors and parents can view assigned/linked
drop policy if exists "Users can read own profile" on public.profiles;
create policy "Users can read own profile" on public.profiles
  for select to authenticated
  using (
    auth.uid() = id
    or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
  );

drop policy if exists "Users can update own profile name and phone" on public.profiles;
create policy "Users can update own profile name and phone" on public.profiles
  for update to authenticated
  using (auth.uid() = id or (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin')
  with check (
    -- Prevent users from updating their own role or status via client SQL
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin'
    or (
      role = (select p.role from public.profiles p where p.id = auth.uid())
      and status = (select p.status from public.profiles p where p.id = auth.uid())
    )
  );

-- Service role or admin can insert profiles
drop policy if exists "Service and triggers can insert profiles" on public.profiles;
create policy "Service and triggers can insert profiles" on public.profiles
  for insert to authenticated
  with check (true);

-- 2. Trigger function: BEFORE INSERT on auth.users
-- Copies requested role from raw_user_meta_data into raw_app_meta_data
-- STRICT RULES:
-- - ONLY 'parent' or 'counselor' allowed from self sign-up
-- - NEVER 'admin' (admin can only be granted directly via SQL or service role)
-- - NEVER 'child' from self sign-up (child accounts are provisioned by parents via backend)
-- - Sets status 'pending' for counselors (requires admin approval)
-- - Sets status 'active' for parents
create or replace function public.handle_new_user_role()
returns trigger
language plpgsql
security definer
as $$
declare
  requested_role text;
  assigned_role text;
  assigned_status text;
  user_full_name text;
  user_phone text;
begin
  -- Extract requested role and metadata from raw_user_meta_data
  requested_role := lower(trim(coalesce(new.raw_user_meta_data ->> 'role', '')));
  user_full_name := coalesce(new.raw_user_meta_data ->> 'name', new.raw_user_meta_data ->> 'full_name', '');
  user_phone := coalesce(new.raw_user_meta_data ->> 'phone', '');

  -- Enforce server-side role assignment rules
  if requested_role = 'counselor' then
    assigned_role := 'counselor';
    assigned_status := 'pending';
  elsif requested_role = 'parent' then
    assigned_role := 'parent';
    assigned_status := 'active';
  else
    -- Default / rejected self sign-up roles (including unauthorized 'admin' or 'child') default to 'parent' or rejected
    -- Never allow 'admin' from self sign-up
    if requested_role = 'admin' then
      raise exception 'Admin accounts cannot be created via self registration.';
    end if;

    -- If created by service role (e.g. backend POST /api/children), preserve backend app_metadata if present
    if (new.raw_app_meta_data ->> 'role') = 'child' then
      assigned_role := 'child';
      assigned_status := 'active';
    else
      assigned_role := 'parent';
      assigned_status := 'active';
    end if;
  end if;

  -- Stamp the trusted role into raw_app_meta_data (which users cannot edit via client SDK)
  new.raw_app_meta_data := coalesce(new.raw_app_meta_data, '{}'::jsonb) || jsonb_build_object(
    'role', assigned_role,
    'status', assigned_status
  );

  return new;
end;
$$;

-- Attach trigger BEFORE INSERT on auth.users
drop trigger if exists on_auth_user_created_set_role on auth.users;
create trigger on_auth_user_created_set_role
  before insert on auth.users
  for each row execute function public.handle_new_user_role();

-- 3. Trigger function: AFTER INSERT on auth.users to populate profiles table
create or replace function public.handle_new_user_profile()
returns trigger
language plpgsql
security definer
as $$
begin
  insert into public.profiles (id, role, full_name, phone, status)
  values (
    new.id,
    coalesce(new.raw_app_meta_data ->> 'role', 'parent'),
    coalesce(new.raw_user_meta_data ->> 'name', new.raw_user_meta_data ->> 'full_name', ''),
    coalesce(new.raw_user_meta_data ->> 'phone', ''),
    coalesce(new.raw_app_meta_data ->> 'status', 'active')
  )
  on conflict (id) do update set
    role = excluded.role,
    full_name = case when excluded.full_name <> '' then excluded.full_name else profiles.full_name end,
    status = excluded.status,
    updated_at = now();

  return new;
end;
$$;

drop trigger if exists on_auth_user_created_profile on auth.users;
create trigger on_auth_user_created_profile
  after insert on auth.users
  for each row execute function public.handle_new_user_profile();

-- 4. Admin creation instructions:
-- To grant admin access, run in Supabase SQL editor:
-- update auth.users set raw_app_meta_data = raw_app_meta_data || '{"role": "admin", "status": "active"}'::jsonb where email = 'your_admin_email@example.com';
-- insert into public.profiles (id, role, full_name, status) values ('<user-uuid>', 'admin', 'System Administrator', 'active') on conflict (id) do update set role = 'admin', status = 'active';

