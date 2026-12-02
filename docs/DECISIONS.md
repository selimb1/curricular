# Curricumax — Architecture & Engineering Decisions Log

## Phase 1 Decisions

1. **PDF Export Engine (`@react-pdf/renderer`)**
   - *Decision:* Use `@react-pdf/renderer` for Phase 1 ATS-friendly PDF generation.
   - *Rationale:* Runs in Vercel serverless functions without headless Chromium (`@sparticuz/chromium` size/cold-start overhead), produces deterministic single-column layout with selectable/extractable text and proper reading order.
   - *Reversible:* Yes, behind `src/lib/export/pdf.ts`.

2. **CV Parsing (`unpdf` + `mammoth`)**
   - *Decision:* Use `unpdf` for PDF text extraction (zero native canvas dependencies, works in Node/Next.js) and `mammoth` for DOCX text extraction.
   - *Rationale:* Lightweight, pure JS/TS, avoids `pdf-parse` test-file quirks and native binary issues on Vercel. Multi-column and scanned/image PDFs are detected via character density, page-count vs text-length heuristics, and horizontal spacing anomalies, surfacing a clear warning and graceful fallback to manual entry.

3. **LLM Gateway (`src/lib/llm/`)**
   - *Decision:* Implement provider-agnostic `LLMClient` interface with Zod schema validation, per-user/plan monthly token budget checks, in-memory/DB response caching, and a `DeterministicFallbackLLMClient` when no API key is configured.
   - *Rationale:* Enforces Standing Rule 3 from day one while keeping Phase 1 local dev and CI tests runnable without external API keys.

4. **Test Runner (`vitest`)**
   - *Decision:* Use Vitest for unit and integration tests (20-CV fixture suite, deterministic ATS rubric, PDF text extractability, and RLS policy verification).

5. **Microsoft Auth Tenant**
   - *Decision:* Configure Supabase Azure/Microsoft OAuth for `common` tenant (personal + work/school Entra ID accounts).

6. **Payment Provider Strategy (Founder Decision)**
   - *Decision:* Use **Paddle Billing (Merchant of Record)** in sandbox/test mode, behind `src/lib/billing/paddle.ts`. Handles global VAT/sales tax automatically without a US LLC.
   - *Note on Argentina Payouts:* Paddle onboarding/payouts (Payoneer/wire) must be completed in the Paddle dashboard before switching `PADDLE_ENV` from `sandbox` to `production`.
   - *Phase Order:* Execute **Phase 2** (CV tailoring + cover letter + `canTailor`) first, then **Phase 3** (Billing/Paywall).
