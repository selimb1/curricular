-- Migration 002: Phase 2 schema (job_postings, tailoring_runs, cover_letters)
-- Enforces Row Level Security (RLS) on every table.

-- 1. Job Postings (user_id null = future Atlas public postings; non-null = user-pasted postings)
create table if not exists public.job_postings (
  id uuid primary key default gen_random_uuid(),
  user_id uuid references auth.users(id) on delete cascade,
  source text not null default 'paste' check (source in ('paste', 'greenhouse', 'lever', 'ashby')),
  external_id text,
  company text not null default '',
  title text not null default '',
  location text not null default '',
  description_text text not null,
  extracted_keywords jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now()
);

create index if not exists idx_job_postings_user on public.job_postings(user_id);

alter table public.job_postings enable row level security;

create policy "Users can view own or public job postings"
  on public.job_postings for select
  using (user_id is null or auth.uid() = user_id);

create policy "Users can insert own job postings"
  on public.job_postings for insert
  with check (auth.uid() = user_id);

create policy "Users can delete own job postings"
  on public.job_postings for delete
  using (auth.uid() = user_id);

-- 2. Tailoring Runs
create table if not exists public.tailoring_runs (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  cv_id uuid not null references public.cvs(id) on delete cascade,
  job_posting_id uuid not null references public.job_postings(id) on delete cascade,
  match_score int not null check (match_score >= 0 and match_score <= 100),
  matched_keywords jsonb not null default '[]'::jsonb,
  missing_keywords jsonb not null default '[]'::jsonb,
  tailored_json jsonb not null,
  missing_metrics jsonb not null default '[]'::jsonb,
  template_id text not null default 'classic-ats',
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_tailoring_runs_user on public.tailoring_runs(user_id, created_at desc);

alter table public.tailoring_runs enable row level security;

create policy "Users can view own tailoring runs"
  on public.tailoring_runs for select
  using (auth.uid() = user_id);

create policy "Users can insert own tailoring runs"
  on public.tailoring_runs for insert
  with check (auth.uid() = user_id);

create policy "Users can update own tailoring runs"
  on public.tailoring_runs for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete own tailoring runs"
  on public.tailoring_runs for delete
  using (auth.uid() = user_id);

-- 3. Cover Letters
create table if not exists public.cover_letters (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  tailoring_run_id uuid not null references public.tailoring_runs(id) on delete cascade,
  content_md text not null,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

create index if not exists idx_cover_letters_run on public.cover_letters(tailoring_run_id);

alter table public.cover_letters enable row level security;

create policy "Users can view own cover letters"
  on public.cover_letters for select
  using (auth.uid() = user_id);

create policy "Users can insert own cover letters"
  on public.cover_letters for insert
  with check (auth.uid() = user_id);

create policy "Users can update own cover letters"
  on public.cover_letters for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

create policy "Users can delete own cover letters"
  on public.cover_letters for delete
  using (auth.uid() = user_id);
