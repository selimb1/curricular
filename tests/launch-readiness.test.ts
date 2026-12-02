import fs from "fs";
import path from "path";
import { describe, expect, it } from "vitest";
import { evaluateAtsRubric } from "@/lib/ats/rubric";
import { processPaddleWebhookEvent, BillingStore, SubscriptionRecord } from "@/lib/billing/paddle";
import { parseRawTextToCanonicalCV } from "@/lib/cv/parser";
import { canExport, canTailor } from "@/lib/entitlements";
import { exportCvToPdf } from "@/lib/export/pdf";
import { getLLMClient } from "@/lib/llm/client";
import {
  getKillSwitchState,
  LLMKillSwitchError,
  recordLLMSpend,
  resetKillSwitchForTesting,
} from "@/lib/llm/kill-switch";
import { QualitativeFeedbackSchema } from "@/lib/llm/types";
import { logStructured } from "@/lib/observability/logger";
import { checkEndpointRateLimit } from "@/lib/security/rate-limit";
import { runTailoringAndCoverLetter } from "@/lib/tailor/engine";
import { parsePastedJobPosting } from "@/lib/jobs/parser";
import { scoreJobMatch } from "@/lib/ats/job-match";
import { MESSY_CV_FIXTURES } from "./fixtures/messy-cvs";

describe("Launch Readiness: Kill Switch, Redaction, Rate Limits, RLS Audit, E2E & Load", () => {
  it("triggers automatic LLM kill switch when global daily spend cap is exceeded", async () => {
    resetKillSwitchForTesting();
    process.env.LLM_GLOBAL_DAILY_CAP_USD = "0.50";
    recordLLMSpend("u-heavy", 0.55);

    expect(getKillSwitchState().active).toBe(true);

    const llm = getLLMClient();
    await expect(
      llm.generateStructured({
        userId: "u-next",
        plan: "pro",
        action: "test_after_kill",
        systemPrompt: "Test",
        untrustedInputs: { cv_json: "{}" },
        schema: QualitativeFeedbackSchema,
        schemaName: "QualitativeFeedback",
      })
    ).rejects.toThrow(LLMKillSwitchError);

    resetKillSwitchForTesting();
    delete process.env.LLM_GLOBAL_DAILY_CAP_USD;
  });

  it("redacts CV content and secrets from structured logs", () => {
    const line = logStructured("info", "cv_uploaded", {
      userId: "u-1",
      cv: "SECRET CV CONTENT",
      parsed_json: { secret: "should not appear" },
      authorization: "Bearer secret-token",
    });
    expect(line).not.toContain("SECRET CV CONTENT");
    expect(line).not.toContain("should not appear");
    expect(line).not.toContain("secret-token");
    expect(line).toContain("[REDACTED]");
  });

  it("enforces per-endpoint rate limits", () => {
    const key = `test-rl-${Date.now()}`;
    for (let i = 0; i < 5; i++) {
      expect(checkEndpointRateLimit(key, 5, 60_000).allowed).toBe(true);
    }
    expect(checkEndpointRateLimit(key, 5, 60_000).allowed).toBe(false);
  });

  it("RLS audit: every table across migrations 001-005 has RLS enabled", () => {
    const migrationsDir = path.resolve(__dirname, "../supabase/migrations");
    const allSql = fs
      .readdirSync(migrationsDir)
      .sort()
      .map((f) => fs.readFileSync(path.join(migrationsDir, f), "utf-8"))
      .join("\n");

    const allTables = [
      "public.profiles",
      "public.cvs",
      "public.ats_scores",
      "public.usage_ledger",
      "public.funnel_events",
      "public.job_postings",
      "public.tailoring_runs",
      "public.cover_letters",
      "public.subscriptions",
      "public.webhook_events",
      "public.feature_flags",
      "public.atlas_companies",
      "public.atlas_preferences",
      "public.atlas_digests",
      "public.atlas_feedback",
      "public.interview_sessions",
      "public.negotiation_offers",
      "public.mcp_oauth_tokens",
    ];

    for (const tbl of allTables) {
      expect(allSql).toContain(`alter table ${tbl} enable row level security;`);
    }
    expect(allSql).toContain("'cv-uploads'");
  });

  it("E2E critical path: upload/parse -> ATS score -> paywall blocks free -> webhook upgrades -> tailor -> export PDF", async () => {
    resetKillSwitchForTesting();
    const { cv, warnings } = parseRawTextToCanonicalCV(MESSY_CV_FIXTURES[0].content);
    const ats = evaluateAtsRubric(cv, warnings);
    expect(ats.totalScore).toBeGreaterThan(70);

    const userId = "e2e-user-1";
    // Free user is blocked from tailor & export
    expect(canTailor({ id: userId, plan: "free", status: "active" })).toBe(false);
    expect(canExport({ id: userId, plan: "free", status: "active" })).toBe(false);

    // Webhook upgrades user to Pro
    const subs = new Map<string, SubscriptionRecord>();
    const processed = new Set<string>();
    const store: BillingStore = {
      async hasProcessedWebhook(id) { return processed.has(id); },
      async markWebhookProcessed(ev) { processed.add(ev.eventId); },
      async getSubscriptionByUserId(uid) { return subs.get(uid) ?? null; },
      async getSubscriptionByExternalId() { return null; },
      async upsertSubscription(rec) { subs.set(rec.userId, rec); },
      async updateProfilePlan() {},
      async recordPaidFunnelEvent() {},
    };

    await processPaddleWebhookEvent(store, {
      event_id: "evt_e2e_1",
      event_type: "subscription.activated",
      occurred_at: new Date().toISOString(),
      data: {
        id: "sub_e2e",
        customer_id: "ctm_e2e",
        status: "active",
        custom_data: { userId, plan: "pro", billingCycle: "monthly" },
      },
    });

    const activeSub = subs.get(userId);
    expect(activeSub?.plan).toBe("pro");
    expect(canTailor({ id: userId, plan: activeSub!.plan, status: activeSub!.status })).toBe(true);
    expect(canExport({ id: userId, plan: activeSub!.plan, status: activeSub!.status })).toBe(true);

    // Tailor & export
    const job = parsePastedJobPosting({
      title: "Senior Backend Engineer",
      company: "Vercel",
      descriptionText: "Looking for Go, TypeScript, PostgreSQL, Redis, Kubernetes.",
    });
    const match = scoreJobMatch(cv, job);
    const tailored = await runTailoringAndCoverLetter({
      userId,
      plan: "pro",
      cv,
      job,
      matchedKeywords: match.matchedKeywords,
      missingKeywords: match.missingKeywords,
    });
    const pdf = await exportCvToPdf(tailored.tailoredCv, "classic-ats");
    expect(pdf.subarray(0, 5).toString("ascii")).toBe("%PDF-");
  });

  it("basic load test: scores 200 CVs under 500ms", () => {
    const { cv, warnings } = parseRawTextToCanonicalCV(MESSY_CV_FIXTURES[0].content);
    const start = performance.now();
    for (let i = 0; i < 200; i++) {
      evaluateAtsRubric(cv, warnings);
    }
    const elapsedMs = performance.now() - start;
    expect(elapsedMs).toBeLessThan(500);
  });
});
