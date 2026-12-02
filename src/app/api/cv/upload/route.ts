import crypto from "crypto";
import { NextResponse } from "next/server";
import { trackFunnelEvent } from "@/lib/analytics/funnel";
import { evaluateAtsRubric } from "@/lib/ats/rubric";
import { parseCvFile } from "@/lib/cv/parser";
import { validateCvUpload } from "@/lib/cv/upload-guard";
import { getLLMClient } from "@/lib/llm/client";
import { PlanTier, QualitativeFeedbackSchema } from "@/lib/llm/types";
import { checkEndpointRateLimit } from "@/lib/security/rate-limit";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  if (!checkEndpointRateLimit(`upload:${user.id}`, 10, 60_000).allowed) {
    return NextResponse.json(
      { error: "Too many uploads. Please wait a minute." },
      { status: 429 }
    );
  }

  const formData = await request.formData();
  const file = formData.get("file");
  if (!(file instanceof File)) {
    return NextResponse.json({ error: "Missing CV file." }, { status: 400 });
  }

  const buffer = Buffer.from(await file.arrayBuffer());
  const validation = validateCvUpload(buffer, file.name);
  if (!validation.ok) {
    return NextResponse.json({ error: validation.error }, { status: 400 });
  }

  const storagePath = `${user.id}/${crypto.randomUUID()}-${validation.sanitizedFilename}`;
  const { error: uploadError } = await supabase.storage
    .from("cv-uploads")
    .upload(storagePath, buffer, {
      contentType: validation.mimeType,
      upsert: false,
    });

  if (uploadError) {
    return NextResponse.json(
      { error: "Failed to store uploaded file securely." },
      { status: 500 }
    );
  }

  const parsed = await parseCvFile(buffer, validation.mimeType);
  const ats = evaluateAtsRubric(parsed.cv, parsed.warnings);

  const { data: profile } = await supabase
    .from("profiles")
    .select("plan")
    .eq("user_id", user.id)
    .single();
  const plan = (profile?.plan as PlanTier | undefined) ?? "free";

  let qualitativeFeedback = null;
  try {
    const llm = getLLMClient();
    const llmRes = await llm.generateStructured({
      userId: user.id,
      plan,
      action: "ats_qualitative_feedback",
      systemPrompt:
        "You are an expert technical recruiter. Provide concise, actionable qualitative CV feedback. Never invent metrics or achievements.",
      untrustedInputs: {
        cv_json: JSON.stringify(parsed.cv),
      },
      schema: QualitativeFeedbackSchema,
      schemaName: "QualitativeFeedback",
    });
    qualitativeFeedback = llmRes.data;

    await supabase.from("usage_ledger").insert({
      user_id: user.id,
      action: "ats_qualitative_feedback",
      model: llmRes.usage.model,
      tokens_in: llmRes.usage.tokensIn,
      tokens_out: llmRes.usage.tokensOut,
      cost_usd: llmRes.usage.costUsd,
      month_key: new Date().toISOString().slice(0, 7),
    });
  } catch {
    // Qualitative feedback is optional; deterministic ATS score always succeeds
  }

  const { data: cvRow, error: cvError } = await supabase
    .from("cvs")
    .insert({
      user_id: user.id,
      title: parsed.cv.contact.fullName
        ? `${parsed.cv.contact.fullName} — CV`
        : validation.sanitizedFilename,
      source_file_path: storagePath,
      source_mime_type: validation.mimeType,
      parsed_json: parsed.cv,
      parse_warnings: parsed.warnings,
      template_id: "classic-ats",
      is_primary: true,
    })
    .select("id, title, parsed_json, parse_warnings, template_id, created_at")
    .single();

  if (cvError || !cvRow) {
    return NextResponse.json(
      { error: "Failed to save parsed CV." },
      { status: 500 }
    );
  }

  await supabase.from("ats_scores").insert({
    user_id: user.id,
    cv_id: cvRow.id,
    total_score: ats.totalScore,
    subscores: ats.subscores,
    diagnostics: { topFixes: ats.topFixes },
    qualitative_feedback: qualitativeFeedback,
    rubric_version: ats.rubricVersion,
  });

  await Promise.all([
    trackFunnelEvent(supabase, {
      userId: user.id,
      eventName: "cv_uploaded",
      metadata: {
        mimeType: validation.mimeType,
        degradedToManual: parsed.degradedToManual,
      },
    }),
    trackFunnelEvent(supabase, {
      userId: user.id,
      eventName: "score_viewed",
      metadata: { totalScore: ats.totalScore },
    }),
  ]);

  return NextResponse.json({
    cv: cvRow,
    ats,
    qualitativeFeedback,
    degradedToManual: parsed.degradedToManual,
  });
}
