import { NextResponse } from "next/server";
import { getPaddleApiBaseUrl } from "@/lib/billing/paddle";
import { createSupabaseServerClient } from "@/lib/supabase/server";

/**
 * Generates a customer portal / self-serve cancellation link via Paddle API.
 * Cancelling must be as easy as subscribing (no dark patterns).
 */
export async function POST() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: sub } = await supabase
    .from("subscriptions")
    .select("external_customer_id, external_sub_id")
    .eq("user_id", user.id)
    .maybeSingle();

  if (!sub?.external_customer_id) {
    return NextResponse.json(
      { error: "No active billing customer found." },
      { status: 404 }
    );
  }

  const apiKey = process.env.PADDLE_API_KEY;
  if (!apiKey) {
    return NextResponse.json({
      portalUrl: "/pricing?portal=sandbox",
    });
  }

  const res = await fetch(
    `${getPaddleApiBaseUrl()}/customers/${sub.external_customer_id}/portal-sessions`,
    {
      method: "POST",
      headers: {
        Authorization: `Bearer ${apiKey}`,
        "Content-Type": "application/json",
      },
      body: JSON.stringify({
        subscription_ids: sub.external_sub_id ? [sub.external_sub_id] : [],
      }),
    }
  );

  if (!res.ok) {
    return NextResponse.json(
      { error: "Unable to open billing portal." },
      { status: 502 }
    );
  }

  const payload = (await res.json()) as {
    data?: { urls?: { general?: { overview?: string } } };
  };
  return NextResponse.json({
    portalUrl: payload.data?.urls?.general?.overview ?? "/pricing",
  });
}
