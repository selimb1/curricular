-- Migration 004: Phase 4 Atlas (Company Registry, Preferences, Digests, Feedback)

-- 1. Curated Company Registry (expanding to 700+ is a data insert, not a code change)
create table if not exists public.atlas_companies (
  id uuid primary key default gen_random_uuid(),
  name text not null,
  ats_type text not null check (ats_type in ('greenhouse', 'lever', 'ashby')),
  board_token text not null,
  active boolean not null default true,
  last_ingested_at timestamptz,
  created_at timestamptz not null default now(),
  unique (ats_type, board_token)
);

alter table public.atlas_companies enable row level security;

create policy "Authenticated users can view active atlas companies"
  on public.atlas_companies for select
  using (auth.role() = 'authenticated');

-- 2. Extend job_postings for idempotent ingestion, closed detection, hard constraints & embeddings
alter table public.job_postings
  add column if not exists company_id uuid references public.atlas_companies(id) on delete set null,
  add column if not exists url text not null default '',
  add column if not exists is_active boolean not null default true,
  add column if not exists last_seen_at timestamptz not null default now(),
  add column if not exists remote_type text not null default 'unknown' check (remote_type in ('remote', 'hybrid', 'onsite', 'unknown')),
  add column if not exists comp_min int,
  add column if not exists comp_max int,
  add column if not exists visa_sponsored boolean,
  add column if not exists seniority text not null default 'mid',
  add column if not exists is_low_confidence boolean not null default false,
  add column if not exists embedding jsonb;

create unique index if not exists idx_job_postings_source_external
  on public.job_postings(source, external_id)
  where external_id is not null;

create index if not exists idx_job_postings_active_atlas
  on public.job_postings(is_active, last_seen_at desc)
  where user_id is null;

-- 3. User Atlas Preferences
create table if not exists public.atlas_preferences (
  user_id uuid primary key references auth.users(id) on delete cascade,
  target_roles text[] not null default '{}',
  seniority text[] not null default '{"senior","mid"}',
  locations text[] not null default '{"United States","Remote"}',
  remote_only boolean not null default false,
  requires_visa_sponsorship boolean not null default false,
  comp_floor_usd int,
  excluded_companies text[] not null default '{}',
  email_digest_enabled boolean not null default true,
  unsubscribe_token uuid not null default gen_random_uuid(),
  updated_at timestamptz not null default now()
);

alter table public.atlas_preferences enable row level security;

create policy "Users can view own atlas preferences"
  on public.atlas_preferences for select
  using (auth.uid() = user_id);

create policy "Users can insert own atlas preferences"
  on public.atlas_preferences for insert
  with check (auth.uid() = user_id);

create policy "Users can update own atlas preferences"
  on public.atlas_preferences for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 4. Daily Digests
create table if not exists public.atlas_digests (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  digest_date date not null default current_date,
  items jsonb not null default '[]'::jsonb,
  emailed_at timestamptz,
  created_at timestamptz not null default now(),
  unique (user_id, digest_date)
);

alter table public.atlas_digests enable row level security;

create policy "Users can view own atlas digests"
  on public.atlas_digests for select
  using (auth.uid() = user_id);

-- 5. User Feedback Loop (save, dismiss, applied, not_relevant)
create table if not exists public.atlas_feedback (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  job_posting_id uuid not null references public.job_postings(id) on delete cascade,
  action text not null check (action in ('saved', 'dismissed', 'applied', 'not_relevant')),
  reason text not null default '',
  created_at timestamptz not null default now(),
  unique (user_id, job_posting_id)
);

alter table public.atlas_feedback enable row level security;

create policy "Users can view own atlas feedback"
  on public.atlas_feedback for select
  using (auth.uid() = user_id);

create policy "Users can insert own atlas feedback"
  on public.atlas_feedback for insert
  with check (auth.uid() = user_id);

create policy "Users can update own atlas feedback"
  on public.atlas_feedback for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
