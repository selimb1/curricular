import type { SupabaseClient } from "@supabase/supabase-js";

export type FunnelEventName =
  | "signup"
  | "cv_uploaded"
  | "score_viewed"
  | "cv_edited"
  | "export_done"
  | "tailoring_previewed"
  | "paywall_viewed"
  | "checkout_started"
  | "payment_succeeded";

/**
 * Records a funnel instrumentation event without ever logging CV content.
 */
export async function trackFunnelEvent(
  supabase: SupabaseClient,
  params: {
    userId: string;
    eventName: FunnelEventName;
    metadata?: Record<string, string | number | boolean>;
  }
): Promise<void> {
  try {
    await supabase.from("funnel_events").insert({
      user_id: params.userId,
      event_name: params.eventName,
      metadata: params.metadata ?? {},
    });
  } catch {
    // Funnel tracking must never block the primary user flow
  }
}
