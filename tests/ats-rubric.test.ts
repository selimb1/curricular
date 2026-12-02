import { describe, expect, it } from "vitest";
import { evaluateAtsRubric } from "@/lib/ats/rubric";
import { parseRawTextToCanonicalCV } from "@/lib/cv/parser";
import { canExport } from "@/lib/entitlements";
import { MESSY_CV_FIXTURES } from "./fixtures/messy-cvs";

describe("Deterministic ATS Rubric v1", () => {
  it("returns the exact same score when the same CV is scored twice", () => {
    const { cv, warnings } = parseRawTextToCanonicalCV(MESSY_CV_FIXTURES[0].content);
    const first = evaluateAtsRubric(cv, warnings);
    const second = evaluateAtsRubric(cv, warnings);

    expect(first).toEqual(second);
    expect(first.totalScore).toBeGreaterThan(70);
    expect(first.subscores).toHaveLength(5);
  });

  it("always explains why and how to fix when a subscore is below maximum", () => {
    const { cv, warnings } = parseRawTextToCanonicalCV(MESSY_CV_FIXTURES[2].content);
    const result = evaluateAtsRubric(cv, warnings);

    for (const sub of result.subscores) {
      expect(sub.reasons.length).toBeGreaterThan(0);
      if (sub.score < sub.maxScore) {
        expect(sub.fixes.length).toBeGreaterThan(0);
      }
    }
  });

  it("penalizes scanned/multi-column parse warnings deterministically", () => {
    const { cv } = parseRawTextToCanonicalCV(MESSY_CV_FIXTURES[0].content);
    const clean = evaluateAtsRubric(cv, []);
    const multiCol = evaluateAtsRubric(cv, [
      {
        code: "MULTI_COLUMN_LAYOUT",
        severity: "warning",
        message: "Multi-column layout",
        action: "Use single-column",
      },
    ]);

    expect(multiCol.totalScore).toBeLessThan(clean.totalScore);
  });

  it("enforces paid entitlements on canExport in Phase 3", () => {
    expect(canExport({ id: "user-123", plan: "free" })).toBe(false);
    expect(canExport({ id: "user-123", plan: "pro", status: "active" })).toBe(true);
    expect(canExport(null)).toBe(false);
  });
});
