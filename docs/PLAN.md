# Curricumax — Phase 0 Technical & Product Plan

## 1. Architecture Overview (Single-Operator, Modular Monolith)

```text
+-----------------------------------------------------------------------+
|                        Next.js (App Router, Vercel)                   |
|  UI (React)  |  API Routes / Server Actions  |  MCP Server (Phase 5)  |
+------+--------------------+-----------------------------+-------------+
       |                    |                             |
       v                    v                             v
+--------------+   +------------------+         +-----------------------+
| Supabase     |   | Core Domain      |         | Export Engine         |
| - Auth       |   | - CV Parser      |         | - HTML->PDF (headless)|
|   (Google/MS)|   | - ATS Rubric     |         | - DOCX (docx lib)     |
| - Postgres   |   | - Tailor Engine  |         +-----------------------+
|   (RLS on    |   | - Funnel Tracker |
|    all tbls) |   +--------+---------+
| - Storage    |            |
+--------------+            v
                   +------------------+         +-----------------------+
                   | LLM Gateway      |         | External Connectors   |
                   | - Provider-agnost|         | - Greenhouse/Lever/   |
                   | - Zod schemas    |         |   Ashby public APIs   |
                   | - Cache + Budget |         | - Billing Adapter     |
                   +------------------+         +-----------------------+
```

**Core Guardrails:**
- **Prompt Injection Isolation:** Untrusted text (CVs, job postings) is wrapped in XML/delimiter boundaries (`<untrusted_cv>`, `<untrusted_jd>`) inside user messages only, never concatenated into system prompts. All outputs are parsed via strict Zod schemas.
- **CV Honesty:** Tailoring prompts forbid inventing metrics; missing numbers emit `[ADD METRIC: <hint>]` and prompt user input.
- **Privacy & Security:** RLS on every table from migration `001`. Zero CV content in logs. Zero model training (API tier with zero-retention). Working data export (JSON/ZIP) and cascade account deletion.

---

## 2. Database Schema (Supabase Postgres + RLS)

Every table includes `id uuid PK`, `user_id uuid FK -> auth.users(id) ON DELETE CASCADE` (except `job_postings` & `webhook_events`), `created_at timestamptz`, and RLS policies (`auth.uid() = user_id`).

- `profiles`: `user_id (PK)`, `email`, `full_name`, `target_roles text[]`, `plan text ('free'|'pro'|'premium')`, `plan_status`, `billing_customer_id`, `updated_at`.
- `cvs`: `id`, `user_id`, `title`, `source_file_path`, `parsed_json jsonb` (structured sections/bullets), `achievement_bank jsonb` (verified metrics), `is_primary bool`.
- `ats_scores`: `id`, `user_id`, `cv_id`, `job_posting_id nullable`, `total_score int (0-100)`, `subscores jsonb` (`sections`, `keywords`, `formatting`, `bullet_quality`), `diagnostics jsonb`, `rubric_version text`.
- `job_postings`: `id`, `user_id nullable` (null = Atlas public), `source text ('paste'|'greenhouse'|'lever'|'ashby')`, `external_id`, `company`, `title`, `location`, `description_text`, `extracted_keywords jsonb`. *(RLS: public read for Atlas rows, owner-only for pasted rows).*
- `tailoring_runs`: `id`, `user_id`, `cv_id`, `job_posting_id`, `tailored_json jsonb`, `missing_metrics jsonb`, `template_id text`.
- `cover_letters`: `id`, `user_id`, `tailoring_run_id`, `content_md text`.
- `usage_ledger`: `id`, `user_id`, `action text`, `model text`, `tokens_in int`, `tokens_out int`, `cost_usd numeric(10,6)`, `month_key text`.
- `funnel_events`: `id`, `user_id nullable`, `anon_id`, `event_name text`, `metadata jsonb`.
- `subscriptions` & `webhook_events`: `provider`, `external_sub_id`, `status`, `current_period_end`; `webhook_events(event_id PK, provider, processed_at)` for idempotency.
- *Phases 4–5 (schema added when needed):* `atlas_digests`, `interview_sessions`.

---

## 3. Technical Decisions & Rejected Alternatives

| Decision | Chosen Approach | Rejected Alternative & Why |
| :--- | :--- | :--- |
| **App Stack** | Next.js (App Router) on Vercel + Supabase | Separate Python/FastAPI backend: adds deployment/CORS/auth overhead for a solo operator. |
| **LLM Layer** | Internal `LLMClient` interface + Zod schemas + Redis/DB response cache | Direct OpenAI/Anthropic SDK calls in routes: vendor lock-in and unvalidated JSON outputs. |
| **ATS Scoring** | Deterministic rubric (sections 25, formatting 20, keywords 30, bullet quality 25) + NLP/stemming; LLM used only for semantic bullet/skill extraction into fixed schema | Pure LLM "give a score 0-100": non-reproducible, unexplainable, fails Warning 2. |
| **PDF/DOCX Export** | React-rendered ATS templates -> PDF (Chromium/Puppeteer or `@react-pdf/renderer`) + `docx` npm package | LaTeX server: heavy container dependency; external PDF APIs: extra per-page cost & data leakage. |
| **Job Discovery (Atlas)** | Official public JSON endpoints: Greenhouse (`boards-api.greenhouse.io/v1/boards/{token}/jobs`), Lever (`api.lever.co/v0/postings/{company}`), Ashby (`api.ashbyhq.com/posting-api/job-board/{name}`) | Scraping LinkedIn/Indeed: violates ToS and Warning 3; brittle anti-bot blocks. |
| **Payments (Argentina)** | **Merchant of Record (Paddle / Lemon Squeezy / Polar.sh)** — handles global VAT/sales tax without a US LLC (verify 2026 Argentina payout onboarding before Phase 3) | Direct Argentine Stripe: verified **not supported** by Stripe in 2026. US LLC + Stripe: deferred. |

---

## 4. Differentiation Wedge & Conversion Strategy

**Market Lesson:** A near-identical competitor reached 16–25k users (~29k CVs) but only ~$1–1.6k MRR (~0.3% conversion). Acquisition works; generic "AI CV builder" monetization fails.

**Defensible Wedge — Truthful Career Graph + Closed-Loop Copilot:**
1. **Verified Achievement Bank:** Every `[ADD METRIC]` the user fills in is saved to their persistent profile, making *future* tailoring faster and measurably better (switching cost).
2. **Reproducible Recruiter Rubric:** Transparent 4-part ATS audit + exact keyword gap diff against real ATS board data, shown **before** the paywall.
3. **Full-Cycle Continuity:** Atlas daily shortlist → 1-click tailored CV + cover letter → interview prep anchored on the exact tailored CV & JD → MCP server for Claude/ChatGPT/Codex.

**Paywall & Funnel Targets (Instrumented from Phase 1):**
- **Events:** `signup` → `cv_uploaded` → `score_viewed` → `tailoring_previewed` → `paywall_viewed` → `checkout_started` → `payment_succeeded`.
- **Value-First Flow:** Free users get CV parse + full explainable ATS score + 1 tailored bullet preview. Paywall triggers on **full CV tailoring, cover letter generation, clean PDF/DOCX export, and Atlas**.
- **Targets:** Activation (`signup` → `score_viewed` <10m): **≥60%** | Tailoring intent: **≥45%** | Free-to-Paid: **4–7%** (vs ~0.3% benchmark) | Paid Trial-to-Pro: **≥40%**.

---

## 5. Estimated AI Cost per User / Month

Assumptions: Tiered routing (fast/cheap model e.g. ~$0.15/1M in, $0.60/1M out for parsing/keyword extraction; frontier/mid model e.g. ~$2.50/1M in, $10/1M out for tailoring/cover letters/interview prep) + prompt/output caching.

| Tier | Monthly Usage Cap | Est. Tokens (In / Out) | Est. AI Cost / User / Mo | Gross Margin (at target price) |
| :--- | :--- | :--- | :--- | :--- |
| **Free** | 1 CV parse, 2 ATS scores, 1 preview | ~25k / ~6k (fast model) | **~$0.01 – $0.03** | N/A (CAC/funnel cost) |
| **Trial ($2.95)** | 3 tailorings, 3 cover letters, 3 exports | ~60k / ~18k (mixed) | **~$0.15 – $0.25** | ~85%+ (after ~10% payment fees) |
| **Pro ($29/mo)** | 30 tailorings, 30 cover letters, Atlas | ~450k / ~120k (mixed) | **~$1.20 – $2.00** | **~88–92%** |
| **Premium ($49/mo)** | 100 tailorings, 15 interview preps, MCP | ~1.4M / ~400k (mixed) | **~$4.00 – $6.50** | **~82–88%** |

---

## 6. Key Risks & Mitigations

1. **Argentina Billing Friction:** Stripe is unavailable locally. *Mitigation:* Use a Merchant of Record (MoR) or US LLC + Stripe; finalize before Phase 3.
2. **Low Free-to-Paid Conversion:** Users take free score and leave. *Mitigation:* Instrument funnel from Phase 1; gate full tailoring & clean export; test $2.95 trial vs direct Pro.
3. **PDF Rendering vs. ATS Parseability:** Fancy layouts break ATS parsers. *Mitigation:* Single-column, standard-font templates validated against our own parser.
4. **Prompt Injection in Pasted JDs/CVs:** Malicious text hijacks output. *Mitigation:* Strict delimiter isolation + Zod schema validation + output sanitization.

---

## 7. Open Questions (Require Your Decision)

1. **Billing Path (Warning 8):** Do you prefer a **Merchant of Record** (e.g., Paddle, Lemon Squeezy, or Polar.sh — note: we must verify their current 2026 Argentina payout onboarding before Phase 3) or setting up a **US LLC + Stripe**?
2. **Initial Market & Pricing:** Confirm English-only (US/remote) for MVP, and whether Phase 3 launches with **$2.95 7-day trial → $29/mo Pro** (annual $12/mo) + **$49/mo Premium**, or simpler 2-tier (Free + Pro).
3. **LLM Provider:** Any preference for default primary/fast models behind our `LLMClient` interface (e.g., Anthropic Claude / OpenAI / Gemini)?
4. **Microsoft Auth:** Standard personal + work Microsoft Entra ID (`common` tenant) via Supabase OAuth is fine, or do you need specific tenant restrictions?
5. **PDF Export Engine on Vercel:** Vercel serverless functions have size limits for headless Chromium (`@sparticuz/chromium`). Confirm if `@react-pdf/renderer` (fast, zero-browser, deterministic) is acceptable for Phase 1 ATS templates, with Chromium as fallback only if needed.
