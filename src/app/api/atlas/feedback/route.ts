import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const FeedbackSchema = z.object({
  jobPostingId: z.string().uuid(),
  action: z.enum(["saved", "dismissed", "applied", "not_relevant"]),
  reason: z.string().max(240).optional(),
});

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const parsed = FeedbackSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid feedback payload" }, { status: 400 });
  }

  const { error } = await supabase.from("atlas_feedback").upsert(
    {
      user_id: user.id,
      job_posting_id: parsed.data.jobPostingId,
      action: parsed.data.action,
      reason: parsed.data.reason ?? "",
    },
    { onConflict: "user_id,job_posting_id" }
  );

  if (error) {
    return NextResponse.json({ error: "Failed to save feedback" }, { status: 500 });
  }
  return NextResponse.json({ ok: true });
}
