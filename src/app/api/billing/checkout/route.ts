import { NextResponse } from "next/server";
import { z } from "zod";
import { trackFunnelEvent } from "@/lib/analytics/funnel";
import { createPaddleCheckoutSession } from "@/lib/billing/paddle";
import { getPriceIdFromEnv } from "@/lib/billing/plans";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const CheckoutRequestSchema = z.object({
  plan: z.enum(["trial", "pro", "premium"]),
  billingCycle: z.enum(["trial", "monthly", "annual"]),
});

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const parsed = CheckoutRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid plan selection." }, { status: 400 });
  }

  const priceId =
    getPriceIdFromEnv(parsed.data.plan, parsed.data.billingCycle) ??
    `sandbox_price_${parsed.data.plan}_${parsed.data.billingCycle}`;
  const origin = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

  const session = await createPaddleCheckoutSession({
    userId: user.id,
    email: user.email ?? "",
    priceId,
    plan: parsed.data.plan,
    billingCycle: parsed.data.billingCycle,
    successUrl: `${origin}/dashboard`,
  });

  await trackFunnelEvent(supabase, {
    userId: user.id,
    eventName: "checkout_started",
    metadata: {
      plan: parsed.data.plan,
      billingCycle: parsed.data.billingCycle,
    },
  });

  return NextResponse.json(session);
}
