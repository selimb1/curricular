import { NextResponse } from "next/server";
import { z } from "zod";
import { trackFunnelEvent } from "@/lib/analytics/funnel";
import { SubscriptionStatus } from "@/lib/billing/paddle";
import { CanonicalCVSchema } from "@/lib/cv/schema";
import { canAccessInterviewPrep } from "@/lib/entitlements";
import { generateInterviewPrep } from "@/lib/interview/prep";
import { PlanTier } from "@/lib/llm/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const PrepSchema = z.object({
  cvId: z.string().uuid(),
  roleTitle: z.string().min(2).max(120),
  company: z.string().max(120).default(""),
  level: z.enum(["junior", "mid", "senior", "staff"]).default("senior"),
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
    await trackFunnelEvent(supabase, {
      userId: user.id,
      eventName: "paywall_viewed",
      metadata: { trigger: "interview_prep" },
    });
    return NextResponse.json(
      {
        error: "Upgrade to Premium to unlock Interview Prep & Negotiation.",
        code: "PAYWALL_REQUIRED",
        paywallUrl: "/pricing",
      },
      { status: 402 }
    );
  }

  const body = await request.json();
  const parsed = PrepSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid interview prep request" }, { status: 400 });
  }

  const { data: cvRow } = await supabase
    .from("cvs")
    .select("id, parsed_json")
    .eq("id", parsed.data.cvId)
    .single();
  if (!cvRow) return NextResponse.json({ error: "CV not found" }, { status: 404 });

  const cv = CanonicalCVSchema.parse(cvRow.parsed_json);
  const prep = generateInterviewPrep({
    cv,
    roleTitle: parsed.data.roleTitle,
    company: parsed.data.company,
    level: parsed.data.level,
  });

  const { data: session } = await supabase
    .from("interview_sessions")
    .insert({
      user_id: user.id,
      cv_id: cvRow.id,
      role_title: prep.roleTitle,
      company: prep.company,
      level: prep.level,
      behavioral_stories: prep.starStories,
      coding_plan: prep.codingPlan,
      system_design: prep.systemDesign,
    })
    .select("id")
    .single();

  return NextResponse.json({ sessionId: session?.id, prep });
}
