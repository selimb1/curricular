import { NextResponse } from "next/server";
import {
  createSupabaseAdminClient,
  createSupabaseServerClient,
} from "@/lib/supabase/server";

export async function DELETE() {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();

  if (!user) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  // Delete user's uploaded files in private storage bucket
  const { data: files } = await supabase.storage
    .from("cv-uploads")
    .list(user.id);
  if (files && files.length > 0) {
    const paths = files.map((f) => `${user.id}/${f.name}`);
    await supabase.storage.from("cv-uploads").remove(paths);
  }

  // Delete auth user via admin client (cascades to profiles, cvs, ats_scores, usage_ledger, funnel_events)
  const admin = createSupabaseAdminClient();
  const { error } = await admin.auth.admin.deleteUser(user.id);
  if (error) {
    return NextResponse.json(
      { error: "Failed to delete account." },
      { status: 500 }
    );
  }

  await supabase.auth.signOut();
  return NextResponse.json({ deleted: true });
}
