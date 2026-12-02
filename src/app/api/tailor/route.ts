import { NextResponse } from "next/server";
import { z } from "zod";
import { trackFunnelEvent } from "@/lib/analytics/funnel";
import { scoreJobMatch } from "@/lib/ats/job-match";
import { CanonicalCVSchema } from "@/lib/cv/schema";
import { checkServerEntitlement } from "@/lib/entitlements";
import { parsePastedJobPosting } from "@/lib/jobs/parser";
import { checkEndpointRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { runTailoringAndCoverLetter } from "@/lib/tailor/engine";

const TailorRequestSchema = z.object({
  cvId: z.string().uuid(),
  title: z.string().max(120).optional(),
  company: z.string().max(120).optional(),
  location: z.string().max(120).optional(),
  descriptionText: z.string().min(30).max(25_000),
});

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!checkEndpointRateLimit(`tailor:${user.id}`, 15, 60_000).allowed) {
    return NextResponse.json(
      { error: "Rate limit exceeded. Please wait a minute." },
      { status: 429 }
    );
  }

  const entitlement = await checkServerEntitlement(supabase, user.id, "tailor");
  const plan = entitlement.plan;

  if (!entitlement.allowed) {
    await trackFunnelEvent(supabase, {
      userId: user.id,
      eventName: "paywall_viewed",
      metadata: { trigger: "tailor" },
    });
    return NextResponse.json(
      {
        error: entitlement.reason ?? "Upgrade required to tailor your CV.",
        code: "PAYWALL_REQUIRED",
        paywallUrl: "/pricing",
      },
      { status: 402 }
    );
  }

  const body = await request.json();
  const parsedBody = TailorRequestSchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Please paste a valid job description (at least 30 characters)." },
      { status: 400 }
    );
  }

  const { data: cvRow, error: cvError } = await supabase
    .from("cvs")
    .select("id, parsed_json, template_id")
    .eq("id", parsedBody.data.cvId)
    .single();

  if (cvError || !cvRow) {
    return NextResponse.json({ error: "CV not found." }, { status: 404 });
  }

  const cv = CanonicalCVSchema.parse(cvRow.parsed_json);
  const parsedJob = parsePastedJobPosting({
    title: parsedBody.data.title,
    company: parsedBody.data.company,
    location: parsedBody.data.location,
    descriptionText: parsedBody.data.descriptionText,
  });

  const match = scoreJobMatch(cv, parsedJob);

  const { data: jobRow, error: jobError } = await supabase
    .from("job_postings")
    .insert({
      user_id: user.id,
      source: "paste",
      company: parsedJob.company,
      title: parsedJob.title,
      location: parsedJob.location,
      description_text: parsedJob.descriptionText,
      extracted_keywords: parsedJob.extractedKeywords,
    })
    .select("id, title, company")
    .single();

  if (jobError || !jobRow) {
    return NextResponse.json(
      { error: "Failed to save job posting." },
      { status: 500 }
    );
  }

  const result = await runTailoringAndCoverLetter({
    userId: user.id,
    plan,
    cv,
    job: parsedJob,
    matchedKeywords: match.matchedKeywords,
    missingKeywords: match.missingKeywords,
  });

  const { data: runRow, error: runError } = await supabase
    .from("tailoring_runs")
    .insert({
      user_id: user.id,
      cv_id: cvRow.id,
      job_posting_id: jobRow.id,
      match_score: match.matchScore,
      matched_keywords: match.matchedKeywords,
      missing_keywords: match.missingKeywords,
      tailored_json: result.tailoredCv,
      missing_metrics: result.missingMetrics,
      template_id: cvRow.template_id,
    })
    .select("id, match_score, matched_keywords, missing_keywords, tailored_json, missing_metrics")
    .single();

  if (runError || !runRow) {
    return NextResponse.json(
      { error: "Failed to save tailoring run." },
      { status: 500 }
    );
  }

  await supabase.from("cover_letters").insert({
    user_id: user.id,
    tailoring_run_id: runRow.id,
    content_md: result.coverLetterMd,
  });

  await supabase.from("usage_ledger").insert({
    user_id: user.id,
    action: "cv_tailoring_and_cover_letter",
    model: process.env.LLM_PROVIDER === "openai" ? "gpt-4o-mini" : "deterministic-v1",
    tokens_in: result.totalTokensIn,
    tokens_out: result.totalTokensOut,
    cost_usd: result.totalCostUsd,
    month_key: new Date().toISOString().slice(0, 7),
  });

  await trackFunnelEvent(supabase, {
    userId: user.id,
    eventName: "tailoring_previewed",
    metadata: {
      matchScore: match.matchScore,
      missingMetricsCount: result.missingMetrics.length,
    },
  });

  return NextResponse.json({
    tailoringRunId: runRow.id,
    job: jobRow,
    match,
    tailoredCv: result.tailoredCv,
    missingMetrics: result.missingMetrics,
    coverLetterMd: result.coverLetterMd,
  });
}
