# Curricumax — Production Incident & Operations Runbook

## 1. Health & Observability
- **Uptime Endpoint:** `GET /api/health` (expected `200 OK`, `{"ok": true, ...}`).
- **Cost & Spend Dashboard:** `GET /api/admin/costs` with `Authorization: Bearer $ADMIN_API_SECRET` returns daily/monthly LLM spend, active users, avg cost/user, and kill-switch state.
- **Structured Logs:** All logs use `logStructured()` which redacts `cv`, `parsed_json`, `rawText`, `description_text`, and auth tokens.

## 2. Emergency LLM Kill Switch
- **Automatic Trigger:** Trips immediately when `globalDailySpendUsd >= LLM_GLOBAL_DAILY_CAP_USD` (default `$25/day`) or per-user spend exceeds `LLM_USER_DAILY_CAP_USD` (default `$1.50/day`).
- **Manual Trigger:** Set `LLM_KILL_SWITCH=true` in Vercel Environment Variables and redeploy (or toggle in runtime config). Deterministic ATS scoring and PDF/DOCX exports continue working normally while LLM calls are paused.

## 3. Rollback Procedure
- **App Rollback (Vercel):** Vercel Dashboard → Deployments → select previous known-good deployment → **Promote to Production** (< 30 seconds).
- **Database Rollback (Supabase):** Apply forward-fix SQL migration; never edit applied migrations (`001`–`005`) in place.

## 4. Postgres Backup & Restore Procedure (Supabase)
1. **Scheduled Backups:** Enable Supabase Daily Backups (or Point-in-Time Recovery on Pro).
2. **Manual Logical Backup:**
   ```bash
   pg_dump "$SUPABASE_DB_URL" --format=custom --no-owner --file="backup-$(date +%F).dump"
   ```
3. **Restore Drill (to staging DB):**
   ```bash
   pg_restore --dbname="$STAGING_DB_URL" --clean --if-exists --no-owner backup-YYYY-MM-DD.dump
   ```
   Verify row counts on `profiles`, `cvs`, `subscriptions`, and re-run `tests/rls.test.ts`.

## 5. Escalation Contacts
- **Primary On-Call:** Founder (`@selimbarcat`)
- **Providers:** Vercel Status (`vercel-status.com`), Supabase Status (`status.supabase.com`), Paddle Status (`status.paddle.com`).
