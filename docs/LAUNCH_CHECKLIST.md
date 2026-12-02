# Curricumax — Evidence-Based Go/No-Go Launch Checklist

**Current Recommendation:** **NO-GO for public production** until the 4 live-environment items marked `Not done` below are executed against your cloud Supabase, Vercel, and Paddle accounts. **Codebase is launch-ready.**

| Area | Item | Status | Evidence |
| :--- | :--- | :--- | :--- |
| **Landing & SEO** | Honest copy (no fake testimonials/logos), OpenGraph/Twitter metadata, `sitemap.xml`, `robots.txt` | **Done** | Verified in `src/app/layout.tsx`, `src/app/page.tsx`, `src/app/sitemap.ts`, `src/app/robots.ts`, built in `next build` (24/24 routes). |
| **Legal Drafts** | Draft Terms, Privacy Policy, Cookie Notice, Subprocessor List | **Done** | `docs/LEGAL_DRAFTS.md` created with explicit lawyer-review items and zero compliance overclaims. |
| **Legal Sign-Off** | Formal review by legal counsel (AR/US/EU jurisdiction) | **Not done** | Requires lawyer review of `docs/LEGAL_DRAFTS.md` before public launch. |
| **Observability** | Structured JSON logs with CV/secret redaction, `/api/health`, `/api/admin/costs` | **Done** | `tests/launch-readiness.test.ts` (`redacts CV content and secrets from structured logs` passed; output showed `[REDACTED]`); `next build` compiled `/api/health` & `/api/admin/costs`. |
| **Cost Guardrails** | Global & per-user LLM spend caps + automatic kill switch | **Done** | `tests/launch-readiness.test.ts` (`triggers automatic LLM kill switch...` passed; threw `LLMKillSwitchError` and logged `critical` alert). |
| **Abuse Prevention** | Per-endpoint rate limits + magic-byte upload guard | **Done** | `tests/launch-readiness.test.ts` (`enforces per-endpoint rate limits` passed) + `tests/cv-parser.test.ts` (rejects fake/oversized uploads). |
| **RLS Security Audit** | RLS enabled on all 18 tables (`001`–`005`) + private `cv-uploads` bucket | **Done** | `tests/launch-readiness.test.ts` (`RLS audit: every table across migrations 001-005 has RLS enabled` passed) + `tests/rls.test.ts` (2/2 passed). |
| **Dependency & Secrets** | Zero known prod vulnerabilities & zero hardcoded secrets | **Done** | `npm audit --omit=dev` → `found 0 vulnerabilities`; `grep -rnE` scan → `NO_SECRETS_FOUND`. |
| **Automated E2E & Load** | Critical path E2E (parse → score → paywall → webhook → tailor → PDF) + 200-CV load test | **Done (in-memory)** | `tests/launch-readiness.test.ts`: E2E passed; 200-CV rubric load test passed `< 500ms`. |
| **Live Production E2E** | E2E against deployed Vercel + live Supabase OAuth + Paddle Sandbox | **Not done** | Requires `.env.local` / Vercel env vars, migrations `001`–`005` applied, and live browser/webhook run. |
| **Backups & Restore** | Documented `pg_dump` / `pg_restore` procedure | **Done (docs)** | Documented in `docs/RUNBOOK.md`. |
| **Tested DB Restore** | Timed `pg_restore` executed against staging Supabase DB | **Not done** | Must be executed and timed once Supabase project is provisioned. |
| **Transactional Emails** | Welcome, receipt, failed payment, onboarding templates + Resend adapter | **Done (code)** | `src/lib/email/transactional.ts` compiled; requires `RESEND_API_KEY` + SPF/DKIM/DMARC DNS verification for live delivery. |
| **Paddle AR Payouts** | Seller onboarding & Argentina payout verification in Paddle | **Not done** | Must be verified in Paddle dashboard before switching `PADDLE_ENV=production`. |
| **In-Memory Rate/Kill State** | Rate limits & kill switch reset on cold start across serverless instances | **Risk accepted** | Acceptable for initial launch; move to Upstash Redis when traffic scales beyond single-instance bursts. |
