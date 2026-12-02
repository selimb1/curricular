import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { CURATED_COMPANIES_SEED } from "@/lib/atlas/companies-seed";
import { ingestCompanyBoard, IngestionStore } from "@/lib/atlas/connectors";
import { buildDigestEmail } from "@/lib/atlas/email";
import {
  AtlasUserPreferences,
  generateUserDigest,
  passesHardConstraints,
  StoredAtlasPosting,
} from "@/lib/atlas/matcher";
import { parseRawTextToCanonicalCV } from "@/lib/cv/parser";
import { getAtlasDigestLimit } from "@/lib/entitlements";
import { MESSY_CV_FIXTURES } from "./fixtures/messy-cvs";

describe("Phase 4: Atlas Ingestion, Hard Constraints & Digest", () => {
  it("seeds at least 150 curated tech companies across Greenhouse, Lever, and Ashby", () => {
    expect(CURATED_COMPANIES_SEED.length).toBeGreaterThanOrEqual(150);
  });

  it("ingests idempotently and deactivates closed postings within one cycle", async () => {
    const db = new Map<string, { active: boolean; title: string }>();
    const store: IngestionStore = {
      async upsertPosting(_cid, p) {
        db.set(`${p.source}:${p.externalId}`, { active: true, title: p.title });
      },
      async deactivateMissingPostings(_company, source, activeIds) {
        let count = 0;
        const activeSet = new Set(activeIds);
        for (const [key, val] of db.entries()) {
          if (key.startsWith(`${source}:`) && val.active && !activeSet.has(key.split(":")[1])) {
            val.active = false;
            count += 1;
          }
        }
        return count;
      },
    };

    const mockFetchCycle1 = async () =>
      new Response(
        JSON.stringify({
          jobs: [
            { id: 101, title: "Senior Backend Engineer", location: { name: "Remote" }, content: "Go TypeScript PostgreSQL ".repeat(15) },
            { id: 102, title: "General Application", location: { name: "SF" }, content: "Short" },
          ],
        }),
        { status: 200 }
      );

    // Cycle 1: 2 postings ingested
    const r1 = await ingestCompanyBoard({
      companyId: "c1",
      companyName: "Stripe",
      atsType: "greenhouse",
      boardToken: "stripe",
      store,
      fetchFn: mockFetchCycle1 as unknown as typeof fetch,
    });
    expect(r1.upserted).toBe(2);
    expect(db.size).toBe(2);

    // Re-run Cycle 1: idempotent (still 2 rows)
    await ingestCompanyBoard({
      companyId: "c1",
      companyName: "Stripe",
      atsType: "greenhouse",
      boardToken: "stripe",
      store,
      fetchFn: mockFetchCycle1 as unknown as typeof fetch,
    });
    expect(db.size).toBe(2);

    // Cycle 2: job 102 closed -> deactivated immediately
    const mockFetchCycle2 = async () =>
      new Response(
        JSON.stringify({
          jobs: [
            { id: 101, title: "Senior Backend Engineer", location: { name: "Remote" }, content: "Go TypeScript PostgreSQL ".repeat(15) },
          ],
        }),
        { status: 200 }
      );
    const r2 = await ingestCompanyBoard({
      companyId: "c1",
      companyName: "Stripe",
      atsType: "greenhouse",
      boardToken: "stripe",
      store,
      fetchFn: mockFetchCycle2 as unknown as typeof fetch,
    });
    expect(r2.deactivated).toBe(1);
    expect(db.get("greenhouse:102")?.active).toBe(false);
    expect(db.get("greenhouse:101")?.active).toBe(true);
  });

  it("never violates hard constraints (location, remote, visa, comp floor, exclusions)", () => {
    const base: StoredAtlasPosting = {
      id: "p1",
      company: "Datadog",
      title: "Senior Engineer",
      location: "New York, NY",
      url: "https://example.com",
      descriptionText: "Go Kubernetes",
      extractedKeywords: ["go", "kubernetes"],
      isActive: true,
      remoteType: "onsite",
      compMin: 160000,
      compMax: 200000,
      visaSponsored: true,
      seniority: "senior",
      isLowConfidence: false,
      embedding: null,
    };

    const prefs: AtlasUserPreferences = {
      targetRoles: ["Senior Engineer"],
      seniority: ["senior"],
      locations: ["San Francisco"],
      remoteOnly: true,
      requiresVisaSponsorship: true,
      compFloorUsd: 180000,
      excludedCompanies: ["Meta"],
    };

    expect(passesHardConstraints(base, prefs)).toBe(false); // onsite violates remoteOnly
    expect(passesHardConstraints({ ...base, remoteType: "remote", company: "Meta" }, prefs)).toBe(false); // excluded
    expect(passesHardConstraints({ ...base, remoteType: "remote", visaSponsored: false }, prefs)).toBe(false); // no visa
    expect(passesHardConstraints({ ...base, remoteType: "remote", compMax: 150000 }, prefs)).toBe(false); // below compFloor
    expect(passesHardConstraints({ ...base, remoteType: "remote", isActive: false }, prefs)).toBe(false); // closed
    expect(passesHardConstraints({ ...base, remoteType: "remote" }, prefs)).toBe(true);
  });

  it("generates explainable digest respecting plan limits and unsubscribe links", async () => {
    const { cv } = parseRawTextToCanonicalCV(MESSY_CV_FIXTURES[0].content);
    const postings: StoredAtlasPosting[] = [
      {
        id: "job-1",
        company: "Vercel",
        title: "Senior Backend Engineer",
        location: "Remote",
        url: "https://vercel.com/jobs/1",
        descriptionText: "Build Go and TypeScript APIs with PostgreSQL and Redis.",
        extractedKeywords: ["go", "typescript", "postgresql", "redis"],
        isActive: true,
        remoteType: "remote",
        compMin: 180000,
        compMax: 220000,
        visaSponsored: true,
        seniority: "senior",
        isLowConfidence: false,
        embedding: null,
      },
    ];

    const digest = await generateUserDigest({
      userId: "u-atlas-1",
      plan: "pro",
      cv,
      prefs: {
        targetRoles: ["Backend Engineer"],
        seniority: ["senior"],
        locations: ["Remote"],
        remoteOnly: true,
        requiresVisaSponsorship: false,
        compFloorUsd: 150000,
        excludedCompanies: [],
      },
      postings,
      limit: getAtlasDigestLimit("pro", "active"),
    });

    expect(digest.items).toHaveLength(1);
    expect(digest.items[0].score).toBeGreaterThan(50);
    expect(digest.items[0].whyItMatches.length).toBeGreaterThan(10);

    const email = buildDigestEmail({
      recipientEmail: "alex@example.com",
      items: digest.items,
      appUrl: "https://curricumax.com",
      unsubscribeToken: "tok-123",
    });
    expect(email.unsubscribeUrl).toContain("tok-123");
    expect(email.html).toContain("Tailor CV to this role");

    expect(getAtlasDigestLimit("free", "active")).toBe(0);
    expect(getAtlasDigestLimit("pro", "active")).toBe(5);
    expect(getAtlasDigestLimit("premium", "active")).toBe(10);
  });

  it("enables RLS on Phase 4 tables in migration 004", () => {
    const sql = fs.readFileSync(
      path.resolve(__dirname, "../supabase/migrations/004_phase4_atlas.sql"),
      "utf-8"
    );
    for (const tbl of [
      "public.atlas_companies",
      "public.atlas_preferences",
      "public.atlas_digests",
      "public.atlas_feedback",
    ]) {
      expect(sql).toContain(`alter table ${tbl} enable row level security;`);
    }
  });
});
