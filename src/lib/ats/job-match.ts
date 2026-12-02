import { CanonicalCV } from "@/lib/cv/schema";
import { ParsedJobPosting } from "@/lib/jobs/parser";

export interface JobMatchResult {
  matchScore: number;
  matchedKeywords: string[];
  missingKeywords: string[];
  subscores: {
    keywordOverlap: { score: number; maxScore: number };
    roleAlignment: { score: number; maxScore: number };
    quantification: { score: number; maxScore: number };
  };
}

const QUANTIFIED_RE =
  /(\d+(\.\d+)?%|\$\d+[\d,.]*[kmbKMB]?|\b\d+[kKmMbB+]\b|\b\d+x\b|\b\d+\s*(ms|s|sec|minutes|hours|days|users|engineers|requests|rps|qps|deployments)\b)/i;

/**
 * Deterministic job-match scorer (0-100).
 * Same CV + same job posting always produces the exact same match score.
 */
export function scoreJobMatch(
  cv: CanonicalCV,
  job: ParsedJobPosting
): JobMatchResult {
  const cvCorpus = [
    cv.summary,
    ...cv.skills,
    ...cv.experience.flatMap((e) => [e.role, e.company, ...e.bullets]),
    ...cv.projects.flatMap((p) => [p.name, p.description, ...p.bullets]),
  ]
    .join(" ")
    .toLowerCase();

  const keywords = job.extractedKeywords;
  const matchedKeywords: string[] = [];
  const missingKeywords: string[] = [];

  for (const kw of keywords) {
    if (cvCorpus.includes(kw.toLowerCase())) {
      matchedKeywords.push(kw);
    } else {
      missingKeywords.push(kw);
    }
  }

  const kwRatio =
    keywords.length > 0 ? matchedKeywords.length / keywords.length : 0.5;
  const keywordOverlapScore = Math.round(kwRatio * 60);

  // Role alignment (0-25)
  const titleTokens = job.title
    .toLowerCase()
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 3 && !["and", "the", "for", "with"].includes(t));
  const roleCorpus = [
    cv.summary,
    ...cv.experience.map((e) => e.role),
  ]
    .join(" ")
    .toLowerCase();
  const titleHits = titleTokens.filter((t) => roleCorpus.includes(t)).length;
  const roleRatio =
    titleTokens.length > 0 ? Math.min(1, titleHits / Math.max(1, titleTokens.length * 0.6)) : 0.5;
  const roleAlignmentScore = Math.round(roleRatio * 25);

  // Quantification (0-15)
  const allBullets = cv.experience.flatMap((e) => e.bullets).filter((b) => b.trim());
  const quantCount = allBullets.filter((b) => QUANTIFIED_RE.test(b)).length;
  const quantRatio =
    allBullets.length > 0 ? Math.min(1, (quantCount / allBullets.length) / 0.5) : 0;
  const quantificationScore = Math.round(quantRatio * 15);

  const matchScore = Math.min(
    100,
    keywordOverlapScore + roleAlignmentScore + quantificationScore
  );

  return {
    matchScore,
    matchedKeywords,
    missingKeywords,
    subscores: {
      keywordOverlap: { score: keywordOverlapScore, maxScore: 60 },
      roleAlignment: { score: roleAlignmentScore, maxScore: 25 },
      quantification: { score: quantificationScore, maxScore: 15 },
    },
  };
}
