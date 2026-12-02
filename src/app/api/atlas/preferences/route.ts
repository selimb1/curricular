import { NextResponse } from "next/server";
import { z } from "zod";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const PreferencesSchema = z.object({
  targetRoles: z.array(z.string()).max(10).default([]),
  seniority: z.array(z.string()).max(6).default(["senior", "mid"]),
  locations: z.array(z.string()).max(10).default(["United States", "Remote"]),
  remoteOnly: z.boolean().default(false),
  requiresVisaSponsorship: z.boolean().default(false),
  compFloorUsd: z.number().int().min(0).max(1_000_000).nullable().default(null),
  excludedCompanies: z.array(z.string()).max(50).default([]),
  emailDigestEnabled: z.boolean().default(true),
});

export async function GET() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const { data } = await supabase
    .from("atlas_preferences")
    .select("*")
    .eq("user_id", user.id)
    .maybeSingle();

  return NextResponse.json({ preferences: data });
}

export async function PUT(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json();
  const parsed = PreferencesSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid preferences" }, { status: 400 });
  }

  const p = parsed.data;
  const { data, error } = await supabase
    .from("atlas_preferences")
    .upsert(
      {
        user_id: user.id,
        target_roles: p.targetRoles,
        seniority: p.seniority,
        locations: p.locations,
        remote_only: p.remoteOnly,
        requires_visa_sponsorship: p.requiresVisaSponsorship,
        comp_floor_usd: p.compFloorUsd,
        excluded_companies: p.excludedCompanies,
        email_digest_enabled: p.emailDigestEnabled,
        updated_at: new Date().toISOString(),
      },
      { onConflict: "user_id" }
    )
    .select("*")
    .single();

  if (error) {
    return NextResponse.json({ error: "Failed to save preferences" }, { status: 500 });
  }
  return NextResponse.json({ preferences: data });
}
