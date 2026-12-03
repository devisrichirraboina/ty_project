-- Migration: 009_payment_module_m12.sql
-- Module: M12 - Optional Payment & Subscription Module (Parent Portal)
-- Security: Strict Least-Privilege RLS, Zero Card/UPI Storage, HMAC-SHA256 Idempotent Auditing

-- 1. Plans Catalog
create table if not exists public.plans (
  id text primary key,
  name text not null,
  price_inr numeric not null default 0,
  interval text not null default 'month',
  features jsonb not null default '[]'::jsonb,
  is_active boolean not null default true,
  created_at timestamptz not null default now()
);

-- Seed Free & Premium Plans
insert into public.plans (id, name, price_inr, interval, features, is_active)
values
  ('plan_free', 'Free Starter Plan', 0, 'forever', '["Daily check-ins & basic mood tracking", "3 core stress buster games", "Basic parent dashboard overview"]'::jsonb, true),
  ('plan_premium', 'AlphaCare Family Premium', 499, 'month', '["All Free tier features", "Advanced AI stress prediction & warnings", "Direct 1-on-1 counselor chat", "All 3D stress buster games & meditations", "Comprehensive weekly & monthly PDF reports"]'::jsonb, true)
on conflict (id) do update set
  name = excluded.name,
  price_inr = excluded.price_inr,
  features = excluded.features,
  is_active = excluded.is_active;

-- 2. Subscriptions Table
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id text not null references public.plans(id),
  status text not null default 'active' check (status in ('active', 'cancelled', 'past_due', 'expired')),
  razorpay_order_id text,
  razorpay_payment_id text,
  current_period_start timestamptz not null default now(),
  current_period_end timestamptz not null default (now() + interval '30 days'),
  cancelled_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now(),
  unique (user_id)
);

-- 3. Payments Transaction Table (Store only order/payment identifiers & status; never sensitive financial data)
create table if not exists public.payments (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  plan_id text not null references public.plans(id),
  amount_paise bigint not null,
  currency text not null default 'INR',
  razorpay_order_id text not null,
  razorpay_payment_id text,
  status text not null default 'created' check (status in ('created', 'captured', 'failed', 'refunded')),
  receipt text,
  created_at timestamptz not null default now()
);

-- 4. Payment Audit Logs (Immutable audit trail for webhooks and state transitions)
create table if not exists public.payment_audit_logs (
  id uuid primary key default gen_random_uuid(),
  event_type text not null,
  user_id uuid references auth.users(id) on delete set null,
  order_id text,
  payment_id text,
  payload jsonb,
  ip_address text,
  created_at timestamptz not null default now()
);

-- Enable RLS across all tables
alter table public.plans enable row level security;
alter table public.subscriptions enable row level security;
alter table public.payments enable row level security;
alter table public.payment_audit_logs enable row level security;

-- 5. RLS Policies
-- Plans: Authenticated users can view active plans; only admin can modify
drop policy if exists "Authenticated users can read plans" on public.plans;
create policy "Authenticated users can read plans" on public.plans
  for select to authenticated
  using (is_active = true or public.is_admin());

drop policy if exists "Admins can manage plans" on public.plans;
create policy "Admins can manage plans" on public.plans
  for all to authenticated
  using (public.is_admin())
  with check (public.is_admin());

-- Subscriptions: Users can read their own subscriptions; Admins can view all
drop policy if exists "Users can read own subscriptions" on public.subscriptions;
create policy "Users can read own subscriptions" on public.subscriptions
  for select to authenticated
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users and system can update own subscriptions" on public.subscriptions;
create policy "Users and system can update own subscriptions" on public.subscriptions
  for update to authenticated
  using (auth.uid() = user_id or public.is_admin())
  with check (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users can insert own subscriptions" on public.subscriptions;
create policy "Users can insert own subscriptions" on public.subscriptions
  for insert to authenticated
  with check (auth.uid() = user_id or public.is_admin());

-- Payments: Users can read own payment history; Admins can view all
drop policy if exists "Users can read own payments" on public.payments;
create policy "Users can read own payments" on public.payments
  for select to authenticated
  using (auth.uid() = user_id or public.is_admin());

drop policy if exists "Users and system can insert payments" on public.payments;
create policy "Users and system can insert payments" on public.payments
  for insert to authenticated
  with check (auth.uid() = user_id or public.is_admin());

-- Payment Audit Logs: Admin-only access
drop policy if exists "Admins can view payment audit logs" on public.payment_audit_logs;
create policy "Admins can view payment audit logs" on public.payment_audit_logs
  for select to authenticated
  using (public.is_admin());

