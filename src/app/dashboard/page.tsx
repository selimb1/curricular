import { redirect } from "next/navigation";
import { CvWorkspace } from "@/components/CvWorkspace";
import { AtsScoreResult } from "@/lib/ats/rubric";
import { CanonicalCVSchema, ParseWarning, TemplateIdSchema } from "@/lib/cv/schema";
import { QualitativeFeedback } from "@/lib/llm/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function DashboardPage() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    redirect("/login");
  }

  const { data: cvRow } = await supabase
    .from("cvs")
    .select("id, parsed_json, parse_warnings, template_id")
    .eq("user_id", user.id)
    .order("created_at", { ascending: false })
    .limit(1)
    .maybeSingle();

  let initialAts: AtsScoreResult | null = null;
  let initialFeedback: QualitativeFeedback | null = null;

  if (cvRow) {
    const { data: scoreRow } = await supabase
      .from("ats_scores")
      .select("total_score, subscores, diagnostics, qualitative_feedback, rubric_version")
      .eq("cv_id", cvRow.id)
      .order("created_at", { ascending: false })
      .limit(1)
      .maybeSingle();

    if (scoreRow) {
      initialAts = {
        rubricVersion: scoreRow.rubric_version,
        totalScore: scoreRow.total_score,
        subscores: scoreRow.subscores,
        topFixes: scoreRow.diagnostics?.topFixes ?? [],
      };
      initialFeedback = scoreRow.qualitative_feedback ?? null;
    }
  }

  return (
    <CvWorkspace
      userEmail={user.email ?? ""}
      initialCvId={cvRow?.id ?? null}
      initialCv={cvRow ? CanonicalCVSchema.parse(cvRow.parsed_json) : null}
      initialWarnings={(cvRow?.parse_warnings as ParseWarning[]) ?? []}
      initialTemplateId={
        cvRow ? TemplateIdSchema.parse(cvRow.template_id) : "classic-ats"
      }
      initialAts={initialAts}
      initialFeedback={initialFeedback}
    />
  );
}
