import crypto from "crypto";
import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import {
  BillingStore,
  PaddleWebhookEvent,
  processPaddleWebhookEvent,
  SubscriptionRecord,
  verifyPaddleSignature,
} from "@/lib/billing/paddle";
import { canExport, canTailor } from "@/lib/entitlements";
import { getPaywallExperiment } from "@/lib/feature-flags";

function createInMemoryBillingStore(): BillingStore & {
  subs: Map<string, SubscriptionRecord>;
  paidEvents: string[];
} {
  const processed = new Set<string>();
  const subs = new Map<string, SubscriptionRecord>();
  const paidEvents: string[] = [];

  return {
    subs,
    paidEvents,
    async hasProcessedWebhook(eventId) {
      return processed.has(eventId);
    },
    async markWebhookProcessed(ev) {
      processed.add(ev.eventId);
    },
    async getSubscriptionByUserId(userId) {
      return subs.get(userId) ?? null;
    },
    async getSubscriptionByExternalId(extId) {
      for (const s of subs.values()) {
        if (s.externalSubId === extId) return s;
      }
      return null;
    },
    async upsertSubscription(record) {
      subs.set(record.userId, record);
    },
    async updateProfilePlan() {
      // No-op in memory store
    },
    async recordPaidFunnelEvent(_userId, eventId) {
      paidEvents.push(eventId);
    },
  };
}

describe("Phase 3: Billing Lifecycle, Idempotency, Entitlements & Funnel", () => {
  it("verifies Paddle HMAC-SHA256 signatures and rejects tampered payloads", () => {
    const secret = "pdl_ntfset_test_secret";
    const body = JSON.stringify({ event_id: "evt_1" });
    const ts = Math.floor(Date.now() / 1000).toString();
    const h1 = crypto
      .createHmac("sha256", secret)
      .update(`${ts}:${body}`)
      .digest("hex");

    expect(verifyPaddleSignature(body, `ts=${ts};h1=${h1}`, secret)).toBe(true);
    expect(verifyPaddleSignature(body + " ", `ts=${ts};h1=${h1}`, secret)).toBe(false);
    expect(verifyPaddleSignature(body, null, secret)).toBe(false);
  });

  it("handles subscribe, upgrade, downgrade, past_due, cancel, refund, replay, and out-of-order events", async () => {
    const store = createInMemoryBillingStore();
    const userId = "user-billing-1";

    // 1. Subscribe (Trial -> Pro)
    const evSubscribe: PaddleWebhookEvent = {
      event_id: "evt_sub_1",
      event_type: "subscription.activated",
      occurred_at: "2026-12-01T10:00:00Z",
      data: {
        id: "sub_123",
        customer_id: "ctm_123",
        status: "active",
        custom_data: { userId, plan: "pro", billingCycle: "monthly" },
      },
    };
    const r1 = await processPaddleWebhookEvent(store, evSubscribe);
    expect(r1.status).toBe("processed");
    expect(store.subs.get(userId)?.plan).toBe("pro");
    expect(store.subs.get(userId)?.status).toBe("active");
    expect(canTailor({ id: userId, plan: "pro", status: "active" })).toBe(true);

    // 2. Replay exact same webhook -> duplicate, changes nothing
    const rReplay = await processPaddleWebhookEvent(store, evSubscribe);
    expect(rReplay.status).toBe("duplicate");
    expect(store.paidEvents).toHaveLength(1);

    // 3. Upgrade to Premium
    const rUpgrade = await processPaddleWebhookEvent(store, {
      event_id: "evt_upg_2",
      event_type: "subscription.updated",
      occurred_at: "2026-12-02T10:00:00Z",
      data: {
        id: "sub_123",
        status: "active",
        custom_data: { userId, plan: "premium", billingCycle: "annual" },
      },
    });
    expect(rUpgrade.status).toBe("processed");
    expect(store.subs.get(userId)?.plan).toBe("premium");

    // 4. Out-of-order stale event -> ignored_stale, keeps premium
    const rStale = await processPaddleWebhookEvent(store, {
      event_id: "evt_stale_0",
      event_type: "subscription.updated",
      occurred_at: "2026-11-30T10:00:00Z",
      data: {
        id: "sub_123",
        status: "active",
        custom_data: { userId, plan: "trial", billingCycle: "trial" },
      },
    });
    expect(rStale.status).toBe("ignored_stale");
    expect(store.subs.get(userId)?.plan).toBe("premium");

    // 5. Downgrade back to Pro
    await processPaddleWebhookEvent(store, {
      event_id: "evt_dng_3",
      event_type: "subscription.updated",
      occurred_at: "2026-12-03T10:00:00Z",
      data: {
        id: "sub_123",
        status: "active",
        custom_data: { userId, plan: "pro", billingCycle: "monthly" },
      },
    });
    expect(store.subs.get(userId)?.plan).toBe("pro");

    // 6. Failed payment / dunning -> past_due blocks entitlements
    await processPaddleWebhookEvent(store, {
      event_id: "evt_past_4",
      event_type: "subscription.past_due",
      occurred_at: "2026-12-04T10:00:00Z",
      data: { id: "sub_123", status: "past_due" },
    });
    expect(store.subs.get(userId)?.status).toBe("past_due");
    expect(canExport({ id: userId, plan: "pro", status: "past_due" })).toBe(false);
    expect(canTailor({ id: userId, plan: "pro", status: "past_due" })).toBe(false);

    // 7. Cancel -> reverts to free
    await processPaddleWebhookEvent(store, {
      event_id: "evt_can_5",
      event_type: "subscription.canceled",
      occurred_at: "2026-12-05T10:00:00Z",
      data: { id: "sub_123", status: "canceled" },
    });
    expect(store.subs.get(userId)?.plan).toBe("free");
    expect(store.subs.get(userId)?.status).toBe("canceled");

    // 8. Refund -> reverts to free / canceled
    await processPaddleWebhookEvent(store, {
      event_id: "evt_ref_6",
      event_type: "adjustment.created",
      occurred_at: "2026-12-06T10:00:00Z",
      data: { id: "sub_123", action: "refund" },
    });
    expect(store.subs.get(userId)?.plan).toBe("free");
    expect(store.subs.get(userId)?.status).toBe("canceled");
  });

  it("rejects free users on paid actions (canExport and canTailor)", () => {
    expect(canExport({ id: "free-user", plan: "free", status: "active" })).toBe(false);
    expect(canTailor({ id: "free-user", plan: "free", status: "active" })).toBe(false);
    expect(canTailor({ id: "trial-user", plan: "trial", status: "trialing", tailorsUsedThisMonth: 3 })).toBe(false);
    expect(canTailor({ id: "trial-user", plan: "trial", status: "trialing", tailorsUsedThisMonth: 1 })).toBe(true);
  });

  it("assigns deterministic A/B paywall experiment variants", () => {
    const a = getPaywallExperiment("user-abc");
    const b = getPaywallExperiment("user-abc");
    expect(a).toEqual(b);
  });

  it("includes RLS and conversion_funnel_view in migration 003", () => {
    const sql = fs.readFileSync(
      path.resolve(__dirname, "../supabase/migrations/003_phase3_billing.sql"),
      "utf-8"
    );
    expect(sql).toContain("alter table public.subscriptions enable row level security;");
    expect(sql).toContain("alter table public.webhook_events enable row level security;");
    expect(sql).toContain("create or replace view public.conversion_funnel_view");
  });
});
