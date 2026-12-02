import crypto from "crypto";
import { PlanTier } from "@/lib/llm/types";
import { BillingCycle, resolvePlanFromPriceId } from "./plans";

export type SubscriptionStatus =
  | "trialing"
  | "active"
  | "past_due"
  | "paused"
  | "canceled";

export interface SubscriptionRecord {
  userId: string;
  externalSubId: string;
  externalCustomerId: string;
  plan: PlanTier;
  billingCycle: BillingCycle;
  status: SubscriptionStatus;
  currentPeriodEnd: string | null;
  lastEventOccurredAt: string | null;
}

export interface PaddleWebhookEvent {
  event_id: string;
  event_type: string;
  occurred_at: string;
  data: {
    id?: string;
    customer_id?: string;
    status?: string;
    custom_data?: { userId?: string; plan?: PlanTier; billingCycle?: BillingCycle };
    current_billing_period?: { ends_at?: string };
    items?: Array<{ price?: { id?: string } }>;
    action?: string;
  };
}

export interface BillingStore {
  hasProcessedWebhook(eventId: string): Promise<boolean>;
  markWebhookProcessed(event: {
    eventId: string;
    provider: string;
    eventType: string;
    occurredAt: string;
  }): Promise<void>;
  getSubscriptionByUserId(userId: string): Promise<SubscriptionRecord | null>;
  getSubscriptionByExternalId(
    externalSubId: string
  ): Promise<SubscriptionRecord | null>;
  upsertSubscription(record: SubscriptionRecord): Promise<void>;
  updateProfilePlan(
    userId: string,
    plan: PlanTier,
    status: SubscriptionStatus,
    customerId?: string
  ): Promise<void>;
  recordPaidFunnelEvent(userId: string, eventId: string): Promise<void>;
}

/**
 * Verifies Paddle's `Paddle-Signature` header (`ts=<unix>;h1=<hex_hmac>`).
 * Uses timing-safe comparison and rejects missing or malformed signatures.
 */
export function verifyPaddleSignature(
  rawBody: string,
  signatureHeader: string | null,
  secret: string,
  maxAgeSeconds = 300
): boolean {
  if (!signatureHeader || !secret) return false;

  const parts = Object.fromEntries(
    signatureHeader.split(";").map((part) => {
      const [k, v] = part.split("=");
      return [k?.trim(), v?.trim()];
    })
  );

  const ts = parts.ts;
  const h1 = parts.h1;
  if (!ts || !h1) return false;

  const tsNum = Number(ts);
  if (!Number.isFinite(tsNum)) return false;
  const nowSec = Math.floor(Date.now() / 1000);
  if (Math.abs(nowSec - tsNum) > maxAgeSeconds) return false;

  const signedPayload = `${ts}:${rawBody}`;
  const expected = crypto
    .createHmac("sha256", secret)
    .update(signedPayload)
    .digest("hex");

  const expectedBuf = Buffer.from(expected, "hex");
  const actualBuf = Buffer.from(h1, "hex");
  if (expectedBuf.length !== actualBuf.length) return false;
  return crypto.timingSafeEqual(expectedBuf, actualBuf);
}

function mapPaddleStatus(rawStatus: string | undefined): SubscriptionStatus {
  switch (rawStatus) {
    case "trialing":
      return "trialing";
    case "active":
      return "active";
    case "past_due":
      return "past_due";
    case "paused":
      return "paused";
    case "canceled":
      return "canceled";
    default:
      return "active";
  }
}

/**
 * Idempotent, out-of-order-safe Paddle webhook lifecycle handler.
 */
export async function processPaddleWebhookEvent(
  store: BillingStore,
  event: PaddleWebhookEvent
): Promise<{ status: "processed" | "duplicate" | "ignored_stale" | "ignored" }> {
  if (await store.hasProcessedWebhook(event.event_id)) {
    return { status: "duplicate" };
  }

  const externalSubId = event.data.id ?? "";
  let userId = event.data.custom_data?.userId;
  let existing = userId
    ? await store.getSubscriptionByUserId(userId)
    : null;

  if (!userId && externalSubId) {
    existing = await store.getSubscriptionByExternalId(externalSubId);
    userId = existing?.userId;
  }

  if (!userId) {
    await store.markWebhookProcessed({
      eventId: event.event_id,
      provider: "paddle",
      eventType: event.event_type,
      occurredAt: event.occurred_at,
    });
    return { status: "ignored" };
  }

  // Out-of-order guard: ignore events older than last_event_occurred_at
  if (
    existing?.lastEventOccurredAt &&
    new Date(event.occurred_at).getTime() <
      new Date(existing.lastEventOccurredAt).getTime()
  ) {
    await store.markWebhookProcessed({
      eventId: event.event_id,
      provider: "paddle",
      eventType: event.event_type,
      occurredAt: event.occurred_at,
    });
    return { status: "ignored_stale" };
  }

  const priceId = event.data.items?.[0]?.price?.id;
  const resolved = priceId
    ? resolvePlanFromPriceId(priceId)
    : {
        plan: event.data.custom_data?.plan ?? existing?.plan ?? "pro",
        billingCycle:
          event.data.custom_data?.billingCycle ??
          existing?.billingCycle ??
          "monthly",
      };

  let nextPlan: PlanTier = resolved.plan;
  let nextStatus: SubscriptionStatus = mapPaddleStatus(event.data.status);

  if (event.event_type === "subscription.past_due") {
    nextStatus = "past_due";
  } else if (event.event_type === "subscription.canceled") {
    nextStatus = "canceled";
    nextPlan = "free";
  } else if (
    event.event_type === "adjustment.created" &&
    event.data.action === "refund"
  ) {
    nextStatus = "canceled";
    nextPlan = "free";
  } else if (
    event.event_type === "transaction.completed" ||
    event.event_type === "subscription.activated"
  ) {
    if (nextStatus !== "trialing") nextStatus = "active";
    await store.recordPaidFunnelEvent(userId, event.event_id);
  }

  const record: SubscriptionRecord = {
    userId,
    externalSubId: externalSubId || existing?.externalSubId || "",
    externalCustomerId:
      event.data.customer_id ?? existing?.externalCustomerId ?? "",
    plan: nextPlan,
    billingCycle: resolved.billingCycle,
    status: nextStatus,
    currentPeriodEnd:
      event.data.current_billing_period?.ends_at ??
      existing?.currentPeriodEnd ??
      null,
    lastEventOccurredAt: event.occurred_at,
  };

  await store.upsertSubscription(record);
  await store.updateProfilePlan(
    userId,
    nextPlan,
    nextStatus,
    record.externalCustomerId
  );

  await store.markWebhookProcessed({
    eventId: event.event_id,
    provider: "paddle",
    eventType: event.event_type,
    occurredAt: event.occurred_at,
  });

  return { status: "processed" };
}

export function getPaddleApiBaseUrl(): string {
  return process.env.PADDLE_ENV === "production"
    ? "https://api.paddle.com"
    : "https://sandbox-api.paddle.com";
}

export async function createPaddleCheckoutSession(params: {
  userId: string;
  email: string;
  priceId: string;
  plan: Exclude<PlanTier, "free">;
  billingCycle: BillingCycle;
  successUrl: string;
}): Promise<{ checkoutUrl: string; transactionId: string }> {
  const apiKey = process.env.PADDLE_API_KEY;
  if (!apiKey) {
    // Sandbox fallback URL when PADDLE_API_KEY is not configured in local dev
    return {
      transactionId: `txn_sandbox_${Date.now()}`,
      checkoutUrl: `${params.successUrl}?sandbox_checkout=1&plan=${params.plan}&cycle=${params.billingCycle}`,
    };
  }

  const res = await fetch(`${getPaddleApiBaseUrl()}/transactions`, {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      items: [{ price_id: params.priceId, quantity: 1 }],
      custom_data: {
        userId: params.userId,
        plan: params.plan,
        billingCycle: params.billingCycle,
      },
      checkout: { url: params.successUrl },
    }),
  });

  if (!res.ok) {
    throw new Error(`Paddle checkout creation failed (HTTP ${res.status})`);
  }

  const payload = (await res.json()) as {
    data?: { id?: string; checkout?: { url?: string } };
  };
  return {
    transactionId: payload.data?.id ?? "",
    checkoutUrl: payload.data?.checkout?.url ?? params.successUrl,
  };
}
