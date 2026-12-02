import { NextResponse } from "next/server";
import { trackFunnelEvent } from "@/lib/analytics/funnel";
import { generateUserDigest, StoredAtlasPosting } from "@/lib/atlas/matcher";
import { SubscriptionStatus } from "@/lib/billing/paddle";
import { CanonicalCVSchema } from "@/lib/cv/schema";
import { getAtlasDigestLimit } from "@/lib/entitlements";
import { PlanTier } from "@/lib/llm/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const [{ data: sub }, { data: profile }] = await Promise.all([
    supabase
      .from("subscriptions")
      .select("plan, status")
      .eq("user_id", user.id)
      .maybeSingle(),
    supabase
      .from("profiles")
      .select("plan, plan_status")
      .eq("user_id", user.id)
      .maybeSingle(),
  ]);

  const plan = ((sub?.plan ?? profile?.plan ?? "free") as PlanTier);
  const status = ((sub?.status ?? profile?.plan_status ?? "active") as SubscriptionStatus);
  const limit = getAtlasDigestLimit(plan, status);

  if (limit <= 0) {
    await trackFunnelEvent(supabase, {
      userId: user.id,
      eventName: "paywall_viewed",
      metadata: { trigger: "atlas_digest" },
    });
    return NextResponse.json(
      {
        error: "Upgrade to Trial, Pro, or Premium to unlock your daily Atlas digest.",
        code: "PAYWALL_REQUIRED",
        paywallUrl: "/pricing",
      },
      { status: 402 }
    );
  }

  const today = new Date().toISOString().slice(0, 10);
  const { data: existingDigest } = await supabase
    .from("atlas_digests")
    .select("*")
    .eq("user_id", user.id)
    .eq("digest_date", today)
    .maybeSingle();

  if (existingDigest) {
    return NextResponse.json({ digest: existingDigest, limit });
  }

  const { data: cvRow } = await supabase
    .from("cvs")
    .select("parsed_json")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  if (!cvRow) {
    return NextResponse.json(
      { error: "Upload a CV first to generate your Atlas digest." },
      { status: 400 }
    );
  }

  const { data: prefsRow } = await supabase
    .from("atlas_preferences")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  const { data: postingRows } = await supabase
    .from("job_postings")
    .select("*")
    .is("user_id", null)
    .eq("is_active", true)
    .order("last_seen_at", { ascending: false })
    .limit(200);

  const postings: StoredAtlasPosting[] = (postingRows ?? []).map((r) => ({
    id: r.id,
    company: r.company,
    title: r.title,
    location: r.location,
    url: r.url ?? "",
    descriptionText: r.description_text,
    extractedKeywords: Array.isArray(r.extracted_keywords) ? r.extracted_keywords : [],
    isActive: Boolean(r.is_active),
    remoteType: r.remote_type ?? "unknown",
    compMin: r.comp_min ?? null,
    compMax: r.comp_max ?? null,
    visaSponsored: r.visa_sponsored ?? null,
    seniority: r.seniority ?? "mid",
    isLowConfidence: Boolean(r.is_low_confidence),
    embedding: r.embedding ?? null,
  }));

  const digestResult = await generateUserDigest({
    userId: user.id,
    plan,
    cv: CanonicalCVSchema.parse(cvRow.parsed_json),
    prefs: {
      targetRoles: prefsRow?.target_roles ?? [],
      seniority: prefsRow?.seniority ?? ["senior", "mid"],
      locations: prefsRow?.locations ?? ["United States", "Remote"],
      remoteOnly: prefsRow?.remote_only ?? false,
      requiresVisaSponsorship: prefsRow?.requires_visa_sponsorship ?? false,
      compFloorUsd: prefsRow?.comp_floor_usd ?? null,
      excludedCompanies: prefsRow?.excluded_companies ?? [],
    },
    postings,
    limit,
  });

  if (digestResult.totalTokensIn > 0 || digestResult.totalTokensOut > 0) {
    await supabase.from("usage_ledger").insert({
      user_id: user.id,
      action: "atlas_daily_digest",
      model: process.env.LLM_PROVIDER === "openai" ? "gpt-4o-mini" : "deterministic-v1",
      tokens_in: digestResult.totalTokensIn,
      tokens_out: digestResult.totalTokensOut,
      cost_usd: digestResult.totalCostUsd,
      month_key: today.slice(0, 7),
    });
  }

  const { data: saved } = await supabase
    .from("atlas_digests")
    .upsert(
      {
        user_id: user.id,
        digest_date: today,
        items: digestResult.items,
      },
      { onConflict: "user_id,digest_date" }
    )
    .select("*")
    .single();

  return NextResponse.json({ digest: saved, limit });
}
