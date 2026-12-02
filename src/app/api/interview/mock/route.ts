import { NextResponse } from "next/server";
import { z } from "zod";
import { evaluateMockAnswer } from "@/lib/interview/prep";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const MockSchema = z.object({
  question: z.string().min(5).max(500),
  answer: z.string().min(10).max(5000),
});

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const parsed = MockSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid mock answer" }, { status: 400 });
  }

  const feedback = evaluateMockAnswer(parsed.data);
  return NextResponse.json({ feedback });
}
