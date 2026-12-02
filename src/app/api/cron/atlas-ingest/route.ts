import { NextResponse } from "next/server";
import { CURATED_COMPANIES_SEED } from "@/lib/atlas/companies-seed";
import { ingestCompanyBoard, IngestionStore } from "@/lib/atlas/connectors";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const authHeader = request.headers.get("authorization");
  const cronSecret = process.env.CRON_SECRET;
  if (cronSecret && authHeader !== `Bearer ${cronSecret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createSupabaseAdminClient();

  // Seed curated company registry if empty
  const { count } = await admin
    .from("atlas_companies")
    .select("id", { count: "exact", head: true });

  if (!count || count === 0) {
    await admin.from("atlas_companies").upsert(
      CURATED_COMPANIES_SEED.map((c) => ({
        name: c.name,
        ats_type: c.atsType,
        board_token: c.boardToken,
        active: true,
      })),
      { onConflict: "ats_type,board_token" }
    );
  }

  const { data: companies } = await admin
    .from("atlas_companies")
    .select("id, name, ats_type, board_token")
    .eq("active", true)
    .order("last_ingested_at", { ascending: true, nullsFirst: true })
    .limit(40);

  const store: IngestionStore = {
    async upsertPosting(companyId, p) {
      await admin.from("job_postings").upsert(
        {
          user_id: null,
          company_id: companyId,
          source: p.source,
          external_id: p.externalId,
          company: p.company,
          title: p.title,
          location: p.location,
          url: p.url,
          description_text: p.descriptionText,
          extracted_keywords: p.extractedKeywords,
          is_active: true,
          last_seen_at: new Date().toISOString(),
          remote_type: p.remoteType,
          comp_min: p.compMin,
          comp_max: p.compMax,
          visa_sponsored: p.visaSponsored,
          seniority: p.seniority,
          is_low_confidence: p.isLowConfidence,
          embedding: p.embedding,
        },
        { onConflict: "source,external_id" }
      );
    },
    async deactivateMissingPostings(companyName, source, activeExternalIds) {
      const { data: activeRows } = await admin
        .from("job_postings")
        .select("id, external_id")
        .is("user_id", null)
        .eq("company", companyName)
        .eq("source", source)
        .eq("is_active", true);

      const activeSet = new Set(activeExternalIds);
      const toDeactivate = (activeRows ?? [])
        .filter((r) => r.external_id && !activeSet.has(r.external_id))
        .map((r) => r.id);

      if (toDeactivate.length > 0) {
        await admin
          .from("job_postings")
          .update({ is_active: false })
          .in("id", toDeactivate);
      }
      return toDeactivate.length;
    },
  };

  let totalUpserted = 0;
  let totalDeactivated = 0;

  for (const c of companies ?? []) {
    try {
      const res = await ingestCompanyBoard({
        companyId: c.id,
        companyName: c.name,
        atsType: c.ats_type,
        boardToken: c.board_token,
        store,
      });
      totalUpserted += res.upserted;
      totalDeactivated += res.deactivated;
      await admin
        .from("atlas_companies")
        .update({ last_ingested_at: new Date().toISOString() })
        .eq("id", c.id);
    } catch {
      // Skip failing board without halting batch
    }
  }

  return NextResponse.json({
    ok: true,
    companiesProcessed: companies?.length ?? 0,
    totalUpserted,
    totalDeactivated,
  });
}
