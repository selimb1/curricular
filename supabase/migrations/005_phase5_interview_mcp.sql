-- Migration 005: Phase 5 Interview Prep, Negotiation, and MCP OAuth Tokens

-- 1. Interview Prep Sessions
create table if not exists public.interview_sessions (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  cv_id uuid references public.cvs(id) on delete set null,
  role_title text not null,
  company text not null default '',
  level text not null default 'senior',
  behavioral_stories jsonb not null default '[]'::jsonb,
  coding_plan jsonb not null default '{}'::jsonb,
  system_design jsonb not null default '{}'::jsonb,
  mock_messages jsonb not null default '[]'::jsonb,
  created_at timestamptz not null default now(),
  updated_at timestamptz not null default now()
);

alter table public.interview_sessions enable row level security;

create policy "Users can view own interview sessions"
  on public.interview_sessions for select
  using (auth.uid() = user_id);

create policy "Users can insert own interview sessions"
  on public.interview_sessions for insert
  with check (auth.uid() = user_id);

create policy "Users can update own interview sessions"
  on public.interview_sessions for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);

-- 2. Negotiation Offers
create table if not exists public.negotiation_offers (
  id uuid primary key default gen_random_uuid(),
  user_id uuid not null references auth.users(id) on delete cascade,
  company text not null,
  role_title text not null,
  base_salary int not null,
  equity_annual int not null default 0,
  bonus_annual int not null default 0,
  currency text not null default 'USD',
  market_benchmarks jsonb not null default '[]'::jsonb,
  strategy_md text not null default '',
  counter_email_draft text not null default '',
  created_at timestamptz not null default now()
);

alter table public.negotiation_offers enable row level security;

create policy "Users can view own negotiation offers"
  on public.negotiation_offers for select
  using (auth.uid() = user_id);

create policy "Users can insert own negotiation offers"
  on public.negotiation_offers for insert
  with check (auth.uid() = user_id);

-- 3. MCP OAuth Tokens (hashed bearer tokens with per-user scopes)
create table if not exists public.mcp_oauth_tokens (
  token_hash text primary key,
  user_id uuid not null references auth.users(id) on delete cascade,
  client_name text not null default 'mcp-client',
  scopes text[] not null default '{"cv:read","atlas:read"}',
  expires_at timestamptz not null,
  revoked_at timestamptz,
  created_at timestamptz not null default now()
);

create index if not exists idx_mcp_tokens_user on public.mcp_oauth_tokens(user_id);

alter table public.mcp_oauth_tokens enable row level security;

create policy "Users can view own MCP tokens"
  on public.mcp_oauth_tokens for select
  using (auth.uid() = user_id);

create policy "Users can insert own MCP tokens"
  on public.mcp_oauth_tokens for insert
  with check (auth.uid() = user_id);

create policy "Users can update own MCP tokens"
  on public.mcp_oauth_tokens for update
  using (auth.uid() = user_id)
  with check (auth.uid() = user_id);
