# Curricumax — Billing Runbook (Paddle Merchant of Record)

## 1. Architecture & Tax Handling
- **Provider:** Paddle Billing (`PADDLE_ENV=sandbox` for test mode).
- **Taxes (VAT / Sales Tax):** Paddle acts as the **Merchant of Record (MoR)**, calculating, collecting, and remitting global VAT/sales tax automatically. No US LLC or manual tax registration is required in Phase 3.
- **No Hardcoded IDs:** All product/price IDs live in `.env.local` (`PADDLE_PRICE_*`).

## 2. Webhook Events Handled (`POST /api/billing/webhook`)
Every webhook is verified via `Paddle-Signature` (`ts=...;h1=...` HMAC-SHA256), deduplicated in `public.webhook_events`, and guarded against out-of-order delivery via `last_event_occurred_at`.

| Event Type | Entitlement Effect |
| :--- | :--- |
| `subscription.created` / `subscription.activated` | Sets `plan` (`trial`/`pro`/`premium`) and `status = 'active'` or `'trialing'`. Records `paid` funnel event. |
| `subscription.updated` | Updates `plan` & `billing_cycle` on upgrades/downgrades and `current_period_end`. |
| `subscription.past_due` | Sets `status = 'past_due'`; server-side `canExport`/`canTailor` immediately block paid actions until payment recovers. |
| `subscription.canceled` | Sets `status = 'canceled'` and reverts `plan = 'free'`. |
| `transaction.completed` | Confirms payment, sets `status = 'active'`, records `paid` funnel event. |
| `adjustment.created` (`action = 'refund'`) | Reverts `plan = 'free'` and `status = 'canceled'`. |

## 3. Failure Modes & Recovery
1. **Invalid Signature (`401`):** Check `PADDLE_WEBHOOK_SECRET` matches the sandbox webhook destination secret and server clock skew is < 300s.
2. **Duplicate Delivery:** `webhook_events.event_id` PK causes `processPaddleWebhookEvent` to return `{ status: "duplicate" }` with zero state mutation.
3. **Out-of-Order Delivery:** Events with `occurred_at < subscriptions.last_event_occurred_at` return `{ status: "ignored_stale" }` without overwriting newer state.
4. **Argentina Payouts:** Before switching `PADDLE_ENV=production`, verify payout method (Payoneer / USD wire) in the Paddle seller dashboard.
