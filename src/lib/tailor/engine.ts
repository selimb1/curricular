import { z } from "zod";
import { CanonicalCV } from "@/lib/cv/schema";
import { ParsedJobPosting } from "@/lib/jobs/parser";
import { getLLMClient } from "@/lib/llm/client";
import { PlanTier } from "@/lib/llm/types";

export const MissingMetricItemSchema = z.object({
  id: z.string(),
  experienceId: z.string(),
  bulletIndex: z.number().int().min(0),
  originalBullet: z.string(),
  tailoredBullet: z.string(),
  question: z.string(),
});

export type MissingMetricItem = z.infer<typeof MissingMetricItemSchema>;

export const TailoringOutputSchema = z.object({
  tailoredSummary: z.string(),
  tailoredExperience: z.array(
    z.object({
      id: z.string(),
      bullets: z.array(z.string()),
    })
  ),
  missingMetrics: z.array(MissingMetricItemSchema),
});

export type TailoringOutput = z.infer<typeof TailoringOutputSchema>;

export const CoverLetterSchema = z.object({
  contentMarkdown: z.string(),
});

export type CoverLetterOutput = z.infer<typeof CoverLetterSchema>;

const METRIC_RE =
  /(\d+(\.\d+)?%|\$\d+[\d,.]*[kmbKMB]?|\b\d+[kKmMbB+]\b|\b\d+x\b|\b\d+\s*(ms|s|sec|minutes|hours|days|users|engineers|requests|rps|qps|deployments)\b)/i;

/**
 * Extracts all numeric tokens from text so we can verify the LLM never
 * invented new metrics that were not present in the original CV.
 */
function extractNumbers(text: string): Set<string> {
  const matches = text.match(/\d+(?:[.,]\d+)?/g) ?? [];
  return new Set(matches);
}

/**
 * Enforces CV honesty:
 * - Strips any hallucinated numbers not present in the original bullet.
 * - Inserts a visible [ADD METRIC: ...] placeholder when a bullet lacks metrics.
 */
export function enforceHonestyOnBullet(
  originalBullet: string,
  candidateBullet: string
): { bullet: string; needsMetric: boolean; question: string } {
  const origNums = extractNumbers(originalBullet);
  const candNums = extractNumbers(candidateBullet);

  let safeBullet = candidateBullet.trim();
  for (const num of candNums) {
    if (!origNums.has(num)) {
      // Remove/neutralize unverified number so we never fabricate metrics
      safeBullet = safeBullet.replace(num, "[ADD METRIC]");
    }
  }

  const hasOriginalMetric = METRIC_RE.test(originalBullet);
  const hasPlaceholder = safeBullet.includes("[ADD METRIC");

  if (!hasOriginalMetric && !hasPlaceholder) {
    const hint = "measurable impact, %, $, or latency/scale";
    safeBullet = `${safeBullet.replace(/\.$/, "")} ([ADD METRIC: ${hint}]).`;
    return {
      bullet: safeBullet,
      needsMetric: true,
      question: `What was the measurable outcome for: "${originalBullet}"? (e.g., % faster, $ saved, users impacted)`,
    };
  }

  if (hasPlaceholder) {
    return {
      bullet: safeBullet,
      needsMetric: true,
      question: `What real number should replace [ADD METRIC] in: "${originalBullet}"?`,
    };
  }

  return { bullet: safeBullet, needsMetric: false, question: "" };
}

export async function runTailoringAndCoverLetter(params: {
  userId: string;
  plan: PlanTier;
  cv: CanonicalCV;
  job: ParsedJobPosting;
  matchedKeywords: string[];
  missingKeywords: string[];
}): Promise<{
  tailoredCv: CanonicalCV;
  missingMetrics: MissingMetricItem[];
  coverLetterMd: string;
  totalTokensIn: number;
  totalTokensOut: number;
  totalCostUsd: number;
}> {
  const llm = getLLMClient();

  const tailorRes = await llm.generateStructured({
    userId: params.userId,
    plan: params.plan,
    action: "cv_tailoring",
    systemPrompt:
      "You are an honest, precision-focused tech career copilot. Rewrite CV summary and experience bullets to align with the target role's terminology. STRICT RULE: NEVER invent achievements, metrics, percentages, or tools not present in the candidate's CV. If a bullet lacks a measurable metric, include [ADD METRIC: what to measure] and add an entry to missingMetrics.",
    untrustedInputs: {
      cv_json: JSON.stringify(params.cv),
      job_posting: `${params.job.title} at ${params.job.company}\n${params.job.descriptionText}`,
      missing_keywords: params.missingKeywords.join(", "),
    },
    schema: TailoringOutputSchema,
    schemaName: "TailoringOutput",
    maxOutputTokens: 1200,
  });

  const coverRes = await llm.generateStructured({
    userId: params.userId,
    plan: params.plan,
    action: "cover_letter",
    systemPrompt:
      "Write a concise, 3-paragraph cover letter in Markdown tailored to the target role using ONLY facts and achievements present in the candidate's CV. Never fabricate metrics or experience.",
    untrustedInputs: {
      cv_json: JSON.stringify(params.cv),
      job_posting: `${params.job.title} at ${params.job.company}\n${params.job.descriptionText}`,
    },
    schema: CoverLetterSchema,
    schemaName: "CoverLetterOutput",
    maxOutputTokens: 700,
  });

  // Apply deterministic honesty guard over every returned bullet
  const missingMetrics: MissingMetricItem[] = [];
  const tailoredExpMap = new Map(
    tailorRes.data.tailoredExperience.map((e) => [e.id, e.bullets])
  );

  const tailoredExperience = params.cv.experience.map((origExp) => {
    const candidateBullets = tailoredExpMap.get(origExp.id) ?? origExp.bullets;
    const safeBullets = origExp.bullets.map((origBullet, idx) => {
      const candidate = candidateBullets[idx] ?? origBullet;
      const checked = enforceHonestyOnBullet(origBullet, candidate);
      if (checked.needsMetric) {
        missingMetrics.push({
          id: `${origExp.id}-b-${idx}`,
          experienceId: origExp.id,
          bulletIndex: idx,
          originalBullet: origBullet,
          tailoredBullet: checked.bullet,
          question: checked.question,
        });
      }
      return checked.bullet;
    });
    return { ...origExp, bullets: safeBullets };
  });

  const tailoredCv: CanonicalCV = {
    ...params.cv,
    summary: tailorRes.data.tailoredSummary || params.cv.summary,
    experience: tailoredExperience,
  };

  return {
    tailoredCv,
    missingMetrics,
    coverLetterMd: coverRes.data.contentMarkdown,
    totalTokensIn: tailorRes.usage.tokensIn + coverRes.usage.tokensIn,
    totalTokensOut: tailorRes.usage.tokensOut + coverRes.usage.tokensOut,
    totalCostUsd: tailorRes.usage.costUsd + coverRes.usage.costUsd,
  };
}
