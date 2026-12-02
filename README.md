# Curricumax

AI job-search copilot for tech professionals (software engineers, designers, PMs, ML).

## Phase 1, 2 & 3 Scope

- **Auth:** Google & Microsoft (Azure/Entra ID) OAuth via Supabase Auth, auto-created `profiles` row, Row Level Security (RLS) on every table.
- **CV Import & Parsing:** Hardened PDF/DOCX upload (5 MB max, magic-byte sniffing, private `cv-uploads` bucket), scanned/multi-column PDF detection, graceful fallback to manual editing.
- **Explainable ATS Score v1:** Deterministic 5-part rubric (`parseability`, `section_completeness`, `formatting_risks`, `bullet_quality`, `keyword_hygiene`) with exact reasons and fixes.
- **Job Tailoring & Cover Letters (Phase 2):** Paste a job posting for deterministic match scoring (`0-100`), keyword gap diff, honest bullet rewriting with `[ADD METRIC]` placeholders (persisted to `achievement_bank`), and tailored cover letter generation.
- **Billing, Paywall & Funnel (Phase 3):** Paddle Merchant of Record (sandbox/test mode) with Free, 7-Day Trial, Pro, and Premium plans, server-side `canExport`/`canTailor` enforcement, idempotent/out-of-order-safe webhooks, `/pricing`, A/B paywall flags, and `conversion_funnel_view`. See `docs/BILLING.md` and `docs/FUNNEL_QUERIES.sql`.
- **Atlas Daily Digest (Phase 4):** 160+ curated tech companies (Greenhouse, Lever, Ashby public JSON endpoints), idempotent cron ingestion, hard-constraint filtering, two-stage matching, email digest with unsubscribe, and 1-click "Tailor CV to this role". See `docs/ATLAS.md`.
- **Interview Prep, Negotiation & MCP Server (Phase 5):** Grounded STAR stories, coding & system design prep, mock interview feedback, source-cited offer negotiation, and Streamable HTTP MCP server (`/api/mcp`) with OAuth Bearer scopes for ChatGPT, Claude, and Codex. See `docs/MCP.md`.
- **ATS-Safe Templates & Export:** 3 single-column templates (`Classic ATS`, `Modern Clean`, `Technical Compact`) exporting selectable-text PDF and DOCX.
- **Privacy & Funnel:** Data export (`/api/account/export`), account deletion (`/api/account/delete`), and funnel event tracking (`signup`, `cv_uploaded`, `score_viewed`, `cv_edited`, `tailoring_previewed`, `export_done`).

## Local Setup

1. Copy `.env.example` to `.env.local` and fill in your Supabase URL, anon key, and service role key:
   ```bash
   cp .env.example .env.local
   ```
2. Apply the SQL migration in `supabase/migrations/001_initial_schema.sql` to your Supabase project (via Supabase SQL Editor or `supabase db push`).
3. Enable **Google** and **Azure (Microsoft)** OAuth providers in Supabase Auth with callback URL `http://localhost:3000/auth/callback`.
4. Install dependencies and start the dev server:
   ```bash
   npm install
   npm run dev
   ```

## Verification Commands

```bash
npm test       # Vitest suite (20 messy CV fixtures, ATS rubric, PDF/DOCX export, RLS checks)
npm run typecheck
npm run build
```
