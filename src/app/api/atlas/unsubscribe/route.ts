import { NextResponse } from "next/server";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { searchParams } = new URL(request.url);
  const token = searchParams.get("token");
  if (!token) {
    return new NextResponse("Missing unsubscribe token.", { status: 400 });
  }

  const admin = createSupabaseAdminClient();
  const { error } = await admin
    .from("atlas_preferences")
    .update({ email_digest_enabled: false, updated_at: new Date().toISOString() })
    .eq("unsubscribe_token", token);

  if (error) {
    return new NextResponse("Invalid or expired unsubscribe token.", { status: 400 });
  }

  return new NextResponse(
    "You have been unsubscribed from Curricumax Atlas daily digest emails.",
    { status: 200, headers: { "Content-Type": "text/plain" } }
  );
}
