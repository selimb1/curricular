-- Migration 003: Phase 3 Billing, Subscriptions, Webhook Idempotency, Feature Flags, and Funnel View

-- 1. Subscriptions
create table if not exists public.subscriptions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null unique references auth.users(id) on delete cascade,
  provider text not null default 'paddle',
  external_sub_id text unique,
  external_customer_id text,
  plan text not null default 'free' check (plan in ('free', 'trial', 'pro', 'premium')),
  billing_cycle text not null default 'monthly' check (billing_cycle in ('trial', 'monthly', 'annual')),
  status text not null default 'active' check (status in ('trialing', 'active', 'past_due', 'paused', 'canceled')),
  current_period_end timestamptz,
  last_event_occurred_at timestamptz,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_subscriptions_user on public.subscriptions(user_id);

alter table public.subscriptions enable row level security;

create policy "Users can view own subscription"
  on public.subscriptions for select
  using (auth.uid() = user_id);

-- 2. Webhook Events (Idempotency store; service role only)
create table if not exists public.webhook_events (
  event_id text primary key,
  provider text not null,
  event_type text not null,
  occurred_at timestamptz not null,
  processed_at timestamptz not null default now()
);

alter table public.webhook_events enable row level security;
-- No client-facing policies: only service role can read/write webhook_events.

-- 3. Feature Flags (A/B testing paywall copy & trial price)
create table if not exists public.feature_flags (
  flag_key text primary key,
  description text not null default '',
  variants jsonb not null default '["control", "variant_b"]'::jsonb,
  active boolean not null default true,
  updated_at timestamptz not null default now()
);

alter table public.feature_flags enable row level security;

create policy "Authenticated users can read feature flags"
  on public.feature_flags for select
  using (auth.role() = 'authenticated');

insert into public.feature_flags (flag_key, description, variants, active)
values
  ('paywall_copy_v1', 'A/B test paywall headline copy', '["value_anchor", "urgency_anchor"]'::jsonb, true),
  ('trial_price_v1', 'A/B test trial price display', '["$2.95", "$4.95"]'::jsonb, true)
on conflict (flag_key) do nothing;

-- 4. Update funnel_events check constraint to ensure 'paid' and all Phase 3 events are supported
alter table public.funnel_events drop constraint if exists funnel_events_event_name_check;
alter table public.funnel_events add constraint funnel_events_event_name_check check (
  event_name in (
    'signup',
    'cv_uploaded',
    'score_viewed',
    'cv_edited',
    'export_done',
    'tailoring_previewed',
    'tailoring_started',
    'paywall_viewed',
    'checkout_started',
    'payment_succeeded',
    'paid'
  )
);

-- 5. Conversion Funnel SQL View (step-by-step unique users & conversion rates)
create or replace view public.conversion_funnel_view as
with steps as (
  select
    count(distinct user_id) filter (where event_name = 'signup') as signups,
    count(distinct user_id) filter (where event_name = 'cv_uploaded') as cv_uploaded,
    count(distinct user_id) filter (where event_name = 'score_viewed') as score_viewed,
    count(distinct user_id) filter (where event_name in ('tailoring_started', 'tailoring_previewed')) as tailoring_started,
    count(distinct user_id) filter (where event_name = 'paywall_viewed') as paywall_viewed,
    count(distinct user_id) filter (where event_name = 'checkout_started') as checkout_started,
    count(distinct user_id) filter (where event_name in ('payment_succeeded', 'paid')) as paid
  from public.funnel_events
  where user_id is not null
)
select
  signups,
  cv_uploaded,
  score_viewed,
  tailoring_started,
  paywall_viewed,
  checkout_started,
  paid,
  round(100.0 * cv_uploaded / nullif(signups, 0), 2) as pct_signup_to_upload,
  round(100.0 * score_viewed / nullif(cv_uploaded, 0), 2) as pct_upload_to_score,
  round(100.0 * tailoring_started / nullif(score_viewed, 0), 2) as pct_score_to_tailor,
  round(100.0 * paywall_viewed / nullif(tailoring_started, 0), 2) as pct_tailor_to_paywall,
  round(100.0 * checkout_started / nullif(paywall_viewed, 0), 2) as pct_paywall_to_checkout,
  round(100.0 * paid / nullif(checkout_started, 0), 2) as pct_checkout_to_paid,
  round(100.0 * paid / nullif(signups, 0), 2) as pct_overall_conversion
from steps;
