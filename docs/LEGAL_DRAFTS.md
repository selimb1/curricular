# Curricumax — Legal Document Drafts (FOR LAWYER REVIEW ONLY)

> **IMPORTANT:** These are initial drafts for legal counsel review. They do **not** constitute legal advice and do **not** represent certified GDPR, CCPA, or SOC 2 compliance.

## 1. Terms of Service (Draft)
- **Service:** Curricumax provides automated CV parsing, deterministic ATS scoring, job-matching digests, interview preparation, and offer negotiation guidance.
- **No Guarantees & Disclaimers:** Curricumax does not guarantee job interviews or offers. Negotiation analysis and salary benchmarks are informational only and are **not** legal, tax, or financial advice.
- **Acceptable Use:** Users may not upload third-party CVs without authorization, attempt prompt-injection attacks, or automate free-tier account creation.
- **Billing & Cancellation:** Subscriptions are processed by our Merchant of Record (Paddle) and may be cancelled in 1 click via the billing portal before the next renewal period.
- **Lawyer Review Needed:** Governing law/jurisdiction (Argentina vs. Delaware/US), limitation of liability caps, and arbitration/dispute resolution clauses.

## 2. Privacy Policy (Draft)
- **Data Collected:** Account email/name (Google/Microsoft OAuth), uploaded CV files (stored in private encrypted storage), parsed CV JSON, job descriptions pasted by the user, and anonymized product funnel events.
- **No Model Training:** User CV data is never used to train foundation models.
- **User Rights:** Users can export all their data (`/api/account/export`) or permanently delete their account and files (`/api/account/delete`).
- **Lawyer Review Needed:** GDPR/UK-GDPR lawful basis & DPO/representative requirements if serving EU/UK users; CCPA/CPRA notices for California residents; Argentina Ley 25.326 data-transfer wording.

## 3. Cookie Notice (Draft)
- **Essential Cookies Only:** Supabase Auth session cookies (`sb-*`) strictly necessary for authentication and CSRF protection. No third-party ad-tracking cookies are used.

## 4. Subprocessor List (Draft)
| Subprocessor | Purpose | Data Processed |
| :--- | :--- | :--- |
| **Vercel** | Application hosting & serverless compute | HTTP requests, session cookies |
| **Supabase** | Auth, Postgres database, private file storage | Account metadata, CVs, scores |
| **Paddle** | Merchant of Record billing & tax remittance | Billing email, payment method, tax region |
| **OpenAI / LLM API** | Zero-retention structured text generation (when enabled) | Framed CV/JD snippets (no training) |
| **Resend** | Transactional & Atlas digest emails | Recipient email, digest summary |
