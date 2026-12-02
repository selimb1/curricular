import { NextResponse } from "next/server";
import { z } from "zod";
import { trackFunnelEvent } from "@/lib/analytics/funnel";
import { evaluateAtsRubric } from "@/lib/ats/rubric";
import { CanonicalCVSchema, TemplateIdSchema } from "@/lib/cv/schema";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const PatchCvSchema = z.object({
  title: z.string().min(1).max(120).optional(),
  template_id: TemplateIdSchema.optional(),
  parsed_json: CanonicalCVSchema.optional(),
});

export async function GET(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: cv, error } = await supabase
    .from("cvs")
    .select("*")
    .eq("id", id)
    .single();

  if (error || !cv) {
    return NextResponse.json({ error: "CV not found" }, { status: 404 });
  }

  const { data: latestScore } = await supabase
    .from("ats_scores")
    .select("*")
    .eq("cv_id", id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  return NextResponse.json({ cv, latestScore });
}

export async function PATCH(
  request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const body = await request.json();
  const parsedBody = PatchCvSchema.safeParse(body);
  if (!parsedBody.success) {
    return NextResponse.json(
      { error: "Invalid CV payload", details: parsedBody.error.flatten() },
      { status: 400 }
    );
  }

  const updates: Record<string, unknown> = {
    updated_at: new Date().toISOString(),
  };
  if (parsedBody.data.title) updates.title = parsedBody.data.title;
  if (parsedBody.data.template_id) updates.template_id = parsedBody.data.template_id;
  if (parsedBody.data.parsed_json) updates.parsed_json = parsedBody.data.parsed_json;

  const { data: updated, error } = await supabase
    .from("cvs")
    .update(updates)
    .eq("id", id)
    .select("*")
    .single();

  if (error || !updated) {
    return NextResponse.json({ error: "Failed to update CV" }, { status: 404 });
  }

  const canonical = CanonicalCVSchema.parse(updated.parsed_json);
  const ats = evaluateAtsRubric(canonical);

  await supabase.from("ats_scores").insert({
    user_id: user.id,
    cv_id: id,
    total_score: ats.totalScore,
    subscores: ats.subscores,
    diagnostics: { topFixes: ats.topFixes },
    rubric_version: ats.rubricVersion,
  });

  await trackFunnelEvent(supabase, {
    userId: user.id,
    eventName: "cv_edited",
    metadata: { totalScore: ats.totalScore },
  });

  return NextResponse.json({ cv: updated, ats });
}

export async function DELETE(
  _request: Request,
  context: { params: Promise<{ id: string }> }
) {
  const { id } = await context.params;
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const { data: existing } = await supabase
    .from("cvs")
    .select("source_file_path")
    .eq("id", id)
    .single();

  if (existing?.source_file_path) {
    await supabase.storage.from("cv-uploads").remove([existing.source_file_path]);
  }

  const { error } = await supabase.from("cvs").delete().eq("id", id);
  if (error) {
    return NextResponse.json({ error: "Failed to delete CV" }, { status: 500 });
  }

  return NextResponse.json({ deleted: true });
}
