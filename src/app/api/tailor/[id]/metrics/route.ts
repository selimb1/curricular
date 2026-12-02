import { NextResponse } from "next/server";
import { z } from "zod";
import { CanonicalCVSchema } from "@/lib/cv/schema";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { MissingMetricItemSchema } from "@/lib/tailor/engine";

const FillMetricSchema = z.object({
  metricId: z.string(),
  value: z.string().min(1).max(120),
});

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
  const parsed = FillMetricSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid metric value." }, { status: 400 });
  }

  const { data: run, error } = await supabase
    .from("tailoring_runs")
    .select("id, cv_id, tailored_json, missing_metrics")
    .eq("id", id)
    .single();

  if (error || !run) {
    return NextResponse.json({ error: "Tailoring run not found." }, { status: 404 });
  }

  const missingMetrics = z.array(MissingMetricItemSchema).parse(run.missing_metrics);
  const target = missingMetrics.find((m) => m.id === parsed.data.metricId);
  if (!target) {
    return NextResponse.json({ error: "Metric placeholder not found." }, { status: 404 });
  }

  const tailoredCv = CanonicalCVSchema.parse(run.tailored_json);
  const updatedCv = {
    ...tailoredCv,
    experience: tailoredCv.experience.map((exp) => {
      if (exp.id !== target.experienceId) return exp;
      const bullets = [...exp.bullets];
      const current = bullets[target.bulletIndex] ?? "";
      bullets[target.bulletIndex] = current.replace(
        /\(?\[ADD METRIC[^\]]*\]\)?/gi,
        parsed.data.value.trim()
      );
      return { ...exp, bullets };
    }),
  };

  const remainingMetrics = missingMetrics.filter(
    (m) => m.id !== parsed.data.metricId
  );

  await supabase
    .from("tailoring_runs")
    .update({
      tailored_json: updatedCv,
      missing_metrics: remainingMetrics,
      updated_at: new Date().toISOString(),
    })
    .eq("id", id);

  // Persist verified metric to the user's Achievement Bank on cvs
  const { data: cvRow } = await supabase
    .from("cvs")
    .select("achievement_bank")
    .eq("id", run.cv_id)
    .single();

  const bank = Array.isArray(cvRow?.achievement_bank)
    ? cvRow.achievement_bank
    : [];
  bank.push({
    experienceId: target.experienceId,
    originalBullet: target.originalBullet,
    verifiedMetric: parsed.data.value.trim(),
    recordedAt: new Date().toISOString(),
  });

  await supabase
    .from("cvs")
    .update({ achievement_bank: bank, updated_at: new Date().toISOString() })
    .eq("id", run.cv_id);

  return NextResponse.json({
    tailoredCv: updatedCv,
    missingMetrics: remainingMetrics,
  });
}
