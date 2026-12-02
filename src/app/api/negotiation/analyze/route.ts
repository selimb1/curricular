import { NextResponse } from "next/server";
import { z } from "zod";
import { SubscriptionStatus } from "@/lib/billing/paddle";
import { canAccessInterviewPrep } from "@/lib/entitlements";
import { PlanTier } from "@/lib/llm/types";
import { analyzeOffer } from "@/lib/negotiation/analyzer";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const OfferSchema = z.object({
  company: z.string().min(1).max(120),
  roleTitle: z.string().min(1).max(120),
  baseSalary: z.number().int().min(1),
  equityAnnual: z.number().int().min(0).default(0),
  bonusAnnual: z.number().int().min(0).default(0),
  currency: z.string().max(8).default("USD"),
  userMarketRange: z
    .object({
      low: z.number().int().min(0),
      mid: z.number().int().min(0),
      high: z.number().int().min(0),
      sourceLabel: z.string().max(120).optional(),
    })
    .nullable()
    .optional(),
});

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [{ data: sub }, { data: profile }] = await Promise.all([
    supabase.from("subscriptions").select("plan, status").eq("user_id", user.id).maybeSingle(),
    supabase.from("profiles").select("plan, plan_status").eq("user_id", user.id).maybeSingle(),
  ]);
  const plan = ((sub?.plan ?? profile?.plan ?? "free") as PlanTier);
  const status = ((sub?.status ?? profile?.plan_status ?? "active") as SubscriptionStatus);

  if (!canAccessInterviewPrep({ id: user.id, plan, status })) {
    return NextResponse.json(
      {
        error: "Upgrade to Premium to unlock Offer Negotiation.",
        code: "PAYWALL_REQUIRED",
        paywallUrl: "/pricing",
      },
      { status: 402 }
    );
  }

  const body = await request.json();
  const parsed = OfferSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid offer payload" }, { status: 400 });
  }

  const analysis = analyzeOffer(parsed.data);

  await supabase.from("negotiation_offers").insert({
    user_id: user.id,
    company: parsed.data.company,
    role_title: parsed.data.roleTitle,
    base_salary: parsed.data.baseSalary,
    equity_annual: parsed.data.equityAnnual,
    bonus_annual: parsed.data.bonusAnnual,
    currency: analysis.currency,
    market_benchmarks: analysis.benchmarks,
    strategy_md: analysis.strategyMd,
    counter_email_draft: analysis.counterEmailDraft,
  });

  return NextResponse.json({ analysis });
}
