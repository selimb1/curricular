import { NextResponse } from "next/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const [profile, cvs, scores, funnel] = await Promise.all([
    supabase.from("profiles").select("*").eq("user_id", user.id).maybeSingle(),
    supabase.from("cvs").select("*").eq("user_id", user.id),
    supabase.from("ats_scores").select("*").eq("user_id", user.id),
    supabase.from("funnel_events").select("*").eq("user_id", user.id),
  ]);

  const exportPayload = {
    exportedAt: new Date().toISOString(),
    user: { id: user.id, email: user.email },
    profile: profile.data,
    cvs: cvs.data ?? [],
    atsScores: scores.data ?? [],
    funnelEvents: funnel.data ?? [],
  };

  return new NextResponse(JSON.stringify(exportPayload, null, 2), {
    status: 200,
    headers: {
      "Content-Type": "application/json",
      "Content-Disposition": 'attachment; filename="curricumax-data-export.json"',
    },
  });
}
