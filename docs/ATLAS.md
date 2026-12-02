# Curricumax Atlas — Architecture, Sources & Cost Model

## 1. Public ATS Sources & Compliance
Atlas ingests **only** official, keyless public job board JSON endpoints (no scraping of LinkedIn, Indeed, or gated sites):
- **Greenhouse:** `GET https://boards-api.greenhouse.io/v1/boards/{board_token}/jobs?content=true`
- **Lever:** `GET https://api.lever.co/v0/postings/{company}?mode=json`
- **Ashby:** `GET https://api.ashbyhq.com/posting-api/job-board/{jobBoardName}?includeCompensation=true`

**Company Registry:** `public.atlas_companies` starts with 160 curated companies (`src/lib/atlas/companies-seed.ts`). Expanding to 700+ companies is a pure SQL/data insert, zero code changes.
**Idempotency & Closed Postings:** `job_postings(source, external_id)` unique index prevents duplicates. Any posting absent from a company's live board response is marked `is_active = false` in the same cycle.
**Low-Confidence Flagging:** Short (<180 chars) or evergreen/talent-pool listings are flagged `is_low_confidence = true`.

## 2. Two-Stage Matching & Scoring Rubric
1. **Stage 1 (Zero-LLM Prefilter):**
   - **Hard Constraints** (`passesHardConstraints`): `isActive`, `excludedCompanies`, `remoteOnly`, `locations`, `requiresVisaSponsorship`, and `compFloorUsd`. Violations are strictly excluded (never soft-penalized).
   - **Precomputed Embeddings:** Sparse TF-IDF-normalized vector computed **once per posting** at ingestion (`computePostingEmbedding`), ranked by cosine similarity against the user's CV.
2. **Stage 2 (Top-K Scoring & Rationale):**
   - Deterministic `scoreJobMatch` (0–100: 60 pts keyword overlap, 25 pts role alignment, 15 pts bullet quantification).
   - Concise 1–2 sentence rationale + gaps + relevant CV bullets generated only for the top-K candidates matching the user's plan limit (`Free`: 0, `Trial`: 3, `Pro`: 5, `Premium`: 10).

## 3. Cost Model & Email Delivery
- **AI Cost / User / Day:** Stage 1 = **$0**. Stage 2 (5–10 roles × ~350 tokens in / ~80 tokens out on fast model) = **~$0.0005 – $0.0015 / user / day** (~$0.02–$0.04/mo), well within [PLAN.md](file:///Users/selimbarcat/Desktop/curricumax/docs/PLAN.md) margins.
- **Email Delivery:** Resend API with `List-Unsubscribe` header and 1-click `/api/atlas/unsubscribe?token=...` endpoint. Configure SPF/DKIM/DMARC on your sending domain in Resend before enabling production emails.
