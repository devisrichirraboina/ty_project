-- Migration: 008_harden_rls_and_counselor_approvals.sql
-- Module: Complete Least-Privilege RLS Hardening & Multi-Device Counselor Approvals

-- 1. Helper function for verifying server-side admin role
create or replace function public.is_admin()
returns boolean
language sql
security definer
stable
as $$
  select coalesce(
    (auth.jwt() -> 'app_metadata' ->> 'role') = 'admin',
    false
  );
$$;

-- 2. Create counselor_applications table to replace local storage approval flow
create table if not exists public.counselor_applications (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  full_name text not null,
  email text,
  phone text,
  qualification text,
  specialization text,
  experience text,
  application_status text not null default 'pending' check (application_status in ('pending', 'approved', 'rejected')),
  reviewed_by uuid references auth.users(id) on delete set null,
  reviewed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id)
);

-- Enable RLS across all tables
alter table public.counselor_applications enable row level security;
alter table public.notifications enable row level security;
alter table public.child_profiles enable row level security;
alter table public.parent_profiles enable row level security;
alter table public.counselor_profiles enable row level security;
alter table public.counselor_child_assignments enable row level security;
alter table public.questionnaire_responses enable row level security;
alter table public.wellness_activities enable row level security;
alter table public.wellness_activity_logs enable row level security;

-- 3. RLS Policies for counselor_applications
drop policy if exists "Counselors can view and create their own application" on public.counselor_applications;
create policy "Counselors can view and create their own application" on public.counselor_applications
for all to authenticated
using (auth.uid() = user_id or public.is_admin())
with check (auth.uid() = user_id or public.is_admin());

-- 4. Harden Notifications RLS (Fix open with check true)
drop policy if exists "Authenticated users can create notifications" on public.notifications;
drop policy if exists "System and verified participants can create notifications" on public.notifications;
create policy "System and verified participants can create notifications" on public.notifications
for insert to authenticated
with check (
  public.is_admin()
  or auth.uid() = recipient_id
  or exists (
    select 1 from public.child_profiles cp
    where cp.parent_id = auth.uid() and cp.user_id = notifications.recipient_id
  )
  or exists (
    select 1 from public.counselor_child_assignments cca
    where cca.counselor_id = auth.uid() and cca.child_id = notifications.recipient_id and cca.status = 'active'
  )
);

-- 5. Harden Counselor Profiles & Admin Oversight (Strict app_metadata check)
drop policy if exists "Admins manage counselor profiles" on public.counselor_profiles;
create policy "Admins manage counselor profiles" on public.counselor_profiles
for all to authenticated
using (public.is_admin() or auth.uid() = user_id)
with check (public.is_admin() or auth.uid() = user_id);

-- 6. Child Profiles Access Control
drop policy if exists "Parents view their child profiles" on public.child_profiles;
create policy "Parents view their child profiles" on public.child_profiles
for select to authenticated
using (
  auth.uid() = user_id
  or auth.uid() = parent_id
  or public.is_admin()
  or exists (
    select 1 from public.counselor_child_assignments cca
    where cca.counselor_id = auth.uid() and cca.child_id = child_profiles.user_id and cca.status = 'active'
  )
);
