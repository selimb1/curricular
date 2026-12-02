import { NextResponse } from "next/server";
import {
  BillingStore,
  PaddleWebhookEvent,
  processPaddleWebhookEvent,
  verifyPaddleSignature,
} from "@/lib/billing/paddle";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

function createSupabaseBillingStore(): BillingStore {
  const admin = createSupabaseAdminClient();

  return {
    async hasProcessedWebhook(eventId) {
      const { data } = await admin
        .from("webhook_events")
        .select("event_id")
        .eq("event_id", eventId)
        .maybeSingle();
      return Boolean(data);
    },
    async markWebhookProcessed(event) {
      await admin.from("webhook_events").insert({
        event_id: event.eventId,
        provider: event.provider,
        event_type: event.eventType,
        occurred_at: event.occurredAt,
      });
    },
    async getSubscriptionByUserId(userId) {
      const { data } = await admin
        .from("subscriptions")
        .select("*")
        .eq("user_id", userId)
        .maybeSingle();
      if (!data) return null;
      return {
        userId: data.user_id,
        externalSubId: data.external_sub_id ?? "",
        externalCustomerId: data.external_customer_id ?? "",
        plan: data.plan,
        billingCycle: data.billing_cycle,
        status: data.status,
        currentPeriodEnd: data.current_period_end,
        lastEventOccurredAt: data.last_event_occurred_at,
      };
    },
    async getSubscriptionByExternalId(externalSubId) {
      const { data } = await admin
        .from("subscriptions")
        .select("*")
        .eq("external_sub_id", externalSubId)
        .maybeSingle();
      if (!data) return null;
      return {
        userId: data.user_id,
        externalSubId: data.external_sub_id ?? "",
        externalCustomerId: data.external_customer_id ?? "",
        plan: data.plan,
        billingCycle: data.billing_cycle,
        status: data.status,
        currentPeriodEnd: data.current_period_end,
        lastEventOccurredAt: data.last_event_occurred_at,
      };
    },
    async upsertSubscription(record) {
      await admin.from("subscriptions").upsert(
        {
          user_id: record.userId,
          provider: "paddle",
          external_sub_id: record.externalSubId,
          external_customer_id: record.externalCustomerId,
          plan: record.plan,
          billing_cycle: record.billingCycle,
          status: record.status,
          current_period_end: record.currentPeriodEnd,
          last_event_occurred_at: record.lastEventOccurredAt,
          updated_at: new Date().toISOString(),
        },
        { onConflict: "user_id" }
      );
    },
    async updateProfilePlan(userId, plan, status, customerId) {
      await admin
        .from("profiles")
        .update({
          plan,
          plan_status: status,
          billing_customer_id: customerId ?? null,
          updated_at: new Date().toISOString(),
        })
        .eq("user_id", userId);
    },
    async recordPaidFunnelEvent(userId, eventId) {
      await admin.from("funnel_events").insert({
        user_id: userId,
        event_name: "paid",
        metadata: { eventId },
      });
    },
  };
}

export async function POST(request: Request) {
  const rawBody = await request.text();
  const sig = request.headers.get("paddle-signature");
  const secret = process.env.PADDLE_WEBHOOK_SECRET ?? "";

  if (!verifyPaddleSignature(rawBody, sig, secret)) {
    return NextResponse.json({ error: "Invalid signature" }, { status: 401 });
  }

  const event = JSON.parse(rawBody) as PaddleWebhookEvent;
  const store = createSupabaseBillingStore();
  const result = await processPaddleWebhookEvent(store, event);

  return NextResponse.json({ ok: true, ...result });
}
