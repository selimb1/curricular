import { NextResponse } from "next/server";
import { trackFunnelEvent } from "@/lib/analytics/funnel";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const { searchParams, origin } = new URL(request.url);
  const code = searchParams.get("code");
  const next = searchParams.get("next") ?? "/dashboard";

  if (code) {
    const supabase = await createSupabaseServerClient();
    const { data, error } = await supabase.auth.exchangeCodeForSession(code);
    if (!error && data.user) {
      const { count } = await supabase
        .from("funnel_events")
        .select("id", { count: "exact", head: true })
        .eq("user_id", data.user.id)
        .eq("event_name", "signup");

      if (!count || count === 0) {
        await trackFunnelEvent(supabase, {
          userId: data.user.id,
          eventName: "signup",
          metadata: {
            provider: String(data.user.app_metadata?.provider ?? "oauth"),
          },
        });
      }
      return NextResponse.redirect(`${origin}${next}`);
    }
  }

  return NextResponse.redirect(`${origin}/?error=auth_callback_failed`);
}
