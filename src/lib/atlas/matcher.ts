import { z } from "zod";
import { scoreJobMatch } from "@/lib/ats/job-match";
import { CanonicalCV } from "@/lib/cv/schema";
import { getLLMClient } from "@/lib/llm/client";
import { PlanTier } from "@/lib/llm/types";
import { computePostingEmbedding } from "./connectors";

export interface AtlasUserPreferences {
  targetRoles: string[];
  seniority: string[];
  locations: string[];
  remoteOnly: boolean;
  requiresVisaSponsorship: boolean;
  compFloorUsd: number | null;
  excludedCompanies: string[];
}

export interface StoredAtlasPosting {
  id: string;
  company: string;
  title: string;
  location: string;
  url: string;
  descriptionText: string;
  extractedKeywords: string[];
  isActive: boolean;
  remoteType: "remote" | "hybrid" | "onsite" | "unknown";
  compMin: number | null;
  compMax: number | null;
  visaSponsored: boolean | null;
  seniority: string;
  isLowConfidence: boolean;
  embedding: Record<string, number> | null;
}

export interface AtlasDigestItem {
  jobPostingId: string;
  company: string;
  title: string;
  location: string;
  url: string;
  score: number;
  whyItMatches: string;
  gaps: string[];
  relevantCvBullets: string[];
  isLowConfidence: boolean;
  compRange: string | null;
}

const AtlasRationaleSchema = z.object({
  whyItMatches: z.string(),
});

function cosineSimilarity(
  a: Record<string, number>,
  b: Record<string, number>
): number {
  let dot = 0;
  for (const [k, v] of Object.entries(a)) {
    if (b[k] !== undefined) {
      dot += v * b[k];
    }
  }
  return dot;
}

/**
 * Hard constraint filter: NEVER treats hard constraints as soft score penalties.
 * Any violation immediately excludes the posting.
 */
export function passesHardConstraints(
  posting: StoredAtlasPosting,
  prefs: AtlasUserPreferences
): boolean {
  if (!posting.isActive) return false;

  const companyLower = posting.company.toLowerCase();
  if (
    prefs.excludedCompanies.some(
      (ex) => ex.trim() && companyLower.includes(ex.trim().toLowerCase())
    )
  ) {
    return false;
  }

  if (prefs.remoteOnly && posting.remoteType !== "remote") {
    return false;
  }

  if (
    !prefs.remoteOnly &&
    prefs.locations.length > 0 &&
    posting.remoteType !== "remote"
  ) {
    const locLower = posting.location.toLowerCase();
    const matchesLoc = prefs.locations.some(
      (l) => l.trim() && locLower.includes(l.trim().toLowerCase())
    );
    if (!matchesLoc) return false;
  }

  if (prefs.requiresVisaSponsorship && posting.visaSponsored === false) {
    return false;
  }

  if (
    prefs.compFloorUsd !== null &&
    prefs.compFloorUsd > 0 &&
    posting.compMax !== null &&
    posting.compMax < prefs.compFloorUsd
  ) {
    return false;
  }

  return true;
}

function findRelevantCvBullets(
  cv: CanonicalCV,
  keywords: string[]
): string[] {
  const allBullets = cv.experience.flatMap((e) => e.bullets).filter(Boolean);
  const scored = allBullets.map((b) => {
    const lower = b.toLowerCase();
    const hits = keywords.filter((k) => lower.includes(k.toLowerCase())).length;
    return { bullet: b, hits };
  });
  return scored
    .filter((s) => s.hits > 0)
    .sort((a, b) => b.hits - a.hits)
    .slice(0, 2)
    .map((s) => s.bullet);
}

/**
 * Two-stage Atlas matching pipeline:
 * Stage 1: Hard constraints + precomputed posting embedding similarity (zero LLM calls on corpus).
 * Stage 2: Top-K deterministic score + concise rationale for the user's plan digest limit.
 */
export async function generateUserDigest(params: {
  userId: string;
  plan: PlanTier;
  cv: CanonicalCV;
  prefs: AtlasUserPreferences;
  postings: StoredAtlasPosting[];
  limit: number;
}): Promise<{
  items: AtlasDigestItem[];
  totalTokensIn: number;
  totalTokensOut: number;
  totalCostUsd: number;
}> {
  if (params.limit <= 0) {
    return { items: [], totalTokensIn: 0, totalTokensOut: 0, totalCostUsd: 0 };
  }

  const cvText = [
    params.cv.summary,
    ...params.cv.skills,
    ...params.cv.experience.flatMap((e) => [e.role, ...e.bullets]),
    ...params.prefs.targetRoles,
  ].join(" ");
  const cvEmbedding = computePostingEmbedding(cvText);

  // Stage 1: Hard constraints + embedding cosine similarity
  const stage1 = params.postings
    .filter((p) => passesHardConstraints(p, params.prefs))
    .map((p) => {
      const emb =
        p.embedding ?? computePostingEmbedding(`${p.title} ${p.descriptionText}`);
      const sim = cosineSimilarity(cvEmbedding, emb);
      return { posting: p, sim };
    })
    .sort((a, b) => b.sim - a.sim)
    .slice(0, Math.min(15, params.limit * 2));

  // Stage 2: Top-K deterministic scoring + qualitative rationale
  const llm = getLLMClient();
  let totalTokensIn = 0;
  let totalTokensOut = 0;
  let totalCostUsd = 0;

  const scoredCandidates = stage1.map(({ posting }) => {
    const match = scoreJobMatch(params.cv, {
      title: posting.title,
      company: posting.company,
      location: posting.location,
      descriptionText: posting.descriptionText,
      extractedKeywords: posting.extractedKeywords,
    });
    return { posting, match };
  });

  scoredCandidates.sort((a, b) => b.match.matchScore - a.match.matchScore);
  const topCandidates = scoredCandidates.slice(0, params.limit);

  const items: AtlasDigestItem[] = [];
  for (const { posting, match } of topCandidates) {
    const relevantBullets = findRelevantCvBullets(
      params.cv,
      posting.extractedKeywords
    );
    let whyItMatches = `Matches ${match.matchedKeywords.length} key skills (${match.matchedKeywords.slice(0, 4).join(", ") || "role alignment"}).`;

    try {
      const llmRes = await llm.generateStructured({
        userId: params.userId,
        plan: params.plan,
        action: "atlas_digest_rationale",
        systemPrompt:
          "Summarize in 1-2 sentences why this role matches the candidate's CV based strictly on overlapping skills and experience. Never invent facts.",
        untrustedInputs: {
          role: `${posting.title} at ${posting.company}`,
          matched_keywords: match.matchedKeywords.join(", "),
          missing_keywords: match.missingKeywords.join(", "),
        },
        schema: AtlasRationaleSchema,
        schemaName: "AtlasRationale",
        maxOutputTokens: 120,
      });
      if (llmRes.data.whyItMatches) {
        whyItMatches = llmRes.data.whyItMatches;
      }
      totalTokensIn += llmRes.usage.tokensIn;
      totalTokensOut += llmRes.usage.tokensOut;
      totalCostUsd += llmRes.usage.costUsd;
    } catch {
      // Deterministic rationale fallback already populated
    }

    const compRange =
      posting.compMin && posting.compMax
        ? `$${Math.round(posting.compMin / 1000)}k–$${Math.round(posting.compMax / 1000)}k`
        : posting.compMin
          ? `$${Math.round(posting.compMin / 1000)}k+`
          : null;

    items.push({
      jobPostingId: posting.id,
      company: posting.company,
      title: posting.title,
      location: posting.location,
      url: posting.url,
      score: match.matchScore,
      whyItMatches,
      gaps: match.missingKeywords.slice(0, 6),
      relevantCvBullets: relevantBullets,
      isLowConfidence: posting.isLowConfidence,
      compRange,
    });
  }

  return { items, totalTokensIn, totalTokensOut, totalCostUsd };
}
