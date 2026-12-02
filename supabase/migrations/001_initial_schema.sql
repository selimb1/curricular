-- Migration 001: Initial schema for Curricumax Phase 1
-- Enforces Row Level Security (RLS) on every table and private storage bucket.

create extension if not exists "pgcrypto";

-- 1. Profiles
create table if not exists public.profiles (
  user_id uuid primary key references auth.users(id) on delete cascade,
  email text not null,
  full_name text,
  target_roles text[] not null default '{}',
  plan text not null default 'free' check (plan in ('free', 'trial', 'pro', 'premium')),
  plan_status text not null default 'active',
  billing_customer_id text,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.profiles enable row level security;

create policy "Users can view own profile"
  on public.profiles for select
  using (auth.uid() = user_id);

create policy "Users can insert own profile"
  on public.profiles for insert
  with check (auth.uid() = user_id);

create policy "Users can update own profile"
  on public.profiles for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete own profile"
  on public.profiles for delete
  using (auth.uid() = user_id);

-- Auto-create profile row on signup
create or replace function public.handle_new_user()
returns trigger
language plpgsql
security definer set search_path = public
as $$
begin
  insert into public.profiles (user_id, email, full_name)
  values (
    new.id,
    coalesce(new.email, ''),
    coalesce(new.raw_user_meta_data ->> 'full_name', new.raw_user_meta_data ->> 'name', '')
  )
  on conflict (user_id) do nothing;
  return new;
end;
$$;

drop trigger if exists on_auth_user_created on auth.users;
create trigger on_auth_user_created
  after insert on auth.users
  for each row execute procedure public.handle_new_user();

-- 2. CVs
create table if not exists public.cvs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  title text not null default 'My CV',
  source_file_path text,
  source_mime_type text,
  parsed_json jsonb not null,
  achievement_bank jsonb not null default '[]'::jsonb,
  parse_warnings jsonb not null default '[]'::jsonb,
  template_id text not null default 'classic-ats',
  is_primary boolean not null default true,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_cvs_user_id on public.cvs(user_id);

alter table public.cvs enable row level security;

create policy "Users can view own CVs"
  on public.cvs for select
  using (auth.uid() = user_id);

create policy "Users can insert own CVs"
  on public.cvs for insert
  with check (auth.uid() = user_id);

create policy "Users can update own CVs"
  on public.cvs for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete own CVs"
  on public.cvs for delete
  using (auth.uid() = user_id);

-- 3. ATS Scores
create table if not exists public.ats_scores (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  cv_id uuid not null references public.cvs(id) on delete cascade,
  total_score int not null check (total_score >= 0 and total_score <= 100),
  subscores jsonb not null,
  diagnostics jsonb not null,
  qualitative_feedback jsonb,
  rubric_version text not null default 'v1.0',
  created_at timestamptz not null default now()
);

create index if not exists idx_ats_scores_user_cv on public.ats_scores(user_id, cv_id);

alter table public.ats_scores enable row level security;

create policy "Users can view own ATS scores"
  on public.ats_scores for select
  using (auth.uid() = user_id);

create policy "Users can insert own ATS scores"
  on public.ats_scores for insert
  with check (auth.uid() = user_id);

create policy "Users can delete own ATS scores"
  on public.ats_scores for delete
  using (auth.uid() = user_id);

-- 4. Usage Ledger (for token budgets & rate limiting)
create table if not exists public.usage_ledger (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  action text not null,
  model text not null,
  tokens_in int not null default 0,
  tokens_out int not null default 0,
  cost_usd numeric(10, 6) not null default 0,
  month_key text not null,
  created_at timestamptz not null default now()
);

create index if not exists idx_usage_ledger_user_month on public.usage_ledger(user_id, month_key);

alter table public.usage_ledger enable row level security;

create policy "Users can view own usage"
  on public.usage_ledger for select
  using (auth.uid() = user_id);

create policy "Users can insert own usage"
  on public.usage_ledger for insert
  with check (auth.uid() = user_id);

-- 5. Funnel Events
create table if not exists public.funnel_events (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  anon_id text,
  event_name text not null check (
    event_name in (
      'signup',
      'cv_uploaded',
      'score_viewed',
      'cv_edited',
      'export_done',
      'tailoring_previewed',
      'paywall_viewed',
      'checkout_started',
      'payment_succeeded'
    )
  ),
  metadata jsonb not null default '{}'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_funnel_events_user on public.funnel_events(user_id, event_name);

alter table public.funnel_events enable row level security;

create policy "Users can view own funnel events"
  on public.funnel_events for select
  using (auth.uid() = user_id);

create policy "Users can insert own funnel events"
  on public.funnel_events for insert
  with check (auth.uid() = user_id);

-- 6. Private Storage Bucket for CV Uploads
insert into storage.buckets (id, name, public, file_size_limit, allowed_mime_types)
values (
  'cv-uploads',
  'cv-uploads',
  false,
  5242880, -- 5 MB
  array[
    'application/pdf',
    'application/vnd.openxmlformats-officedocument.wordprocessingml.document'
  ]
)
on conflict (id) do nothing;

create policy "Users can upload own CV files"
  on storage.objects for insert
  with check (
    bucket_id = 'cv-uploads'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "Users can read own CV files"
  on storage.objects for select
  using (
    bucket_id = 'cv-uploads'
    and auth.uid()::text = (storage.foldername(name))[1]
  );

create policy "Users can delete own CV files"
  on storage.objects for delete
  using (
    bucket_id = 'cv-uploads'
    and auth.uid()::text = (storage.foldername(name))[1]
  );
