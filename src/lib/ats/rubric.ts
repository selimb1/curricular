import { CanonicalCV, ParseWarning } from "@/lib/cv/schema";

export const ATS_RUBRIC_VERSION = "v1.0";

export interface SubscoreDetail {
  key:
    | "parseability"
    | "section_completeness"
    | "formatting_risks"
    | "bullet_quality"
    | "keyword_hygiene";
  label: string;
  score: number;
  maxScore: number;
  status: "strong" | "needs_work" | "critical";
  reasons: string[];
  fixes: string[];
}

export interface AtsScoreResult {
  rubricVersion: string;
  totalScore: number;
  subscores: SubscoreDetail[];
  topFixes: string[];
}

const ACTION_VERBS = new Set([
  "accelerated",
  "architected",
  "automated",
  "built",
  "created",
  "decreased",
  "delivered",
  "designed",
  "developed",
  "drove",
  "engineered",
  "established",
  "expanded",
  "implemented",
  "improved",
  "increased",
  "launched",
  "led",
  "mentored",
  "migrated",
  "optimized",
  "orchestrated",
  "reduced",
  "refactored",
  "scaled",
  "shipped",
  "spearheaded",
  "streamlined",
]);

const QUANTIFIED_RE =
  /(\d+(\.\d+)?%|\$\d+[\d,.]*[kmbKMB]?|\b\d+[kKmMbB+]\b|\b\d+x\b|\b\d+\s*(ms|s|sec|minutes|hours|days|users|engineers|requests|rps|qps|deployments)\b)/i;
const FIRST_PERSON_RE = /\b(i|me|my|mine|we|our|ours)\b/i;

function computeStatus(score: number, maxScore: number): "strong" | "needs_work" | "critical" {
  const ratio = score / maxScore;
  if (ratio >= 0.8) return "strong";
  if (ratio >= 0.5) return "needs_work";
  return "critical";
}

function countWords(cv: CanonicalCV): number {
  const parts = [
    cv.summary,
    ...cv.experience.flatMap((e) => [e.role, e.company, ...e.bullets]),
    ...cv.education.flatMap((ed) => [ed.institution, ed.degree, ed.field]),
    ...cv.skills,
    ...cv.projects.flatMap((p) => [p.name, p.description, ...p.bullets]),
  ];
  return parts
    .join(" ")
    .trim()
    .split(/\s+/)
    .filter(Boolean).length;
}

/**
 * Deterministic, reproducible ATS scoring rubric v1.0.
 * Same CanonicalCV + warnings always produces the exact same score and diagnostics.
 */
export function evaluateAtsRubric(
  cv: CanonicalCV,
  warnings: ParseWarning[] = []
): AtsScoreResult {
  // 1. Parseability (0-20)
  let parseScore = 20;
  const parseReasons: string[] = [];
  const parseFixes: string[] = [];

  const hasScanned = warnings.some((w) => w.code === "SCANNED_PDF");
  const hasMultiCol = warnings.some((w) => w.code === "MULTI_COLUMN_LAYOUT");
  const hasParseFailed = warnings.some((w) => w.code === "PARSE_FAILED");

  if (hasScanned || hasParseFailed) {
    parseScore -= 14;
    parseReasons.push("Source PDF could not be reliably parsed as selectable text.");
    parseFixes.push("Export your CV using one of Curricumax's single-column ATS templates.");
  } else if (hasMultiCol) {
    parseScore -= 7;
    parseReasons.push("Multi-column layout detected in uploaded file, which risks scrambled reading order.");
    parseFixes.push("Switch to a single-column layout so ATS parsers read sections top-to-bottom.");
  }

  if (!cv.contact.email || !EMAIL_CHECK(cv.contact.email)) {
    parseScore -= 3;
    parseReasons.push("Missing or invalid email address in contact header.");
    parseFixes.push("Add a clear, plain-text email address at the top of your CV.");
  }
  if (!cv.contact.fullName.trim()) {
    parseScore -= 3;
    parseReasons.push("Full name is missing from the contact header.");
    parseFixes.push("Enter your full name in the Contact section.");
  }
  parseScore = Math.max(0, parseScore);
  if (parseReasons.length === 0) {
    parseReasons.push("Clean selectable text, valid contact header, and unambiguous reading order.");
  }

  // 2. Section Completeness (0-20)
  let sectionScore = 0;
  const sectionReasons: string[] = [];
  const sectionFixes: string[] = [];

  if (cv.contact.fullName.trim() && cv.contact.email.trim()) {
    sectionScore += 4;
  } else {
    sectionReasons.push("Contact header is incomplete.");
    sectionFixes.push("Include at least your full name, email, and location or LinkedIn.");
  }

  if (cv.summary.trim().length >= 40) {
    sectionScore += 4;
  } else {
    sectionReasons.push("Professional summary is missing or too brief.");
    sectionFixes.push("Add a 2–3 sentence summary highlighting your target role and core strengths.");
  }

  if (cv.experience.length > 0 && cv.experience.some((e) => e.bullets.length > 0)) {
    sectionScore += 6;
  } else {
    sectionReasons.push("Work experience lacks roles or descriptive bullets.");
    sectionFixes.push("Add your recent roles with 3–5 achievement bullets per role.");
  }

  if (cv.education.length > 0) {
    sectionScore += 3;
  } else {
    sectionReasons.push("Education section is empty.");
    sectionFixes.push("Add your degree, institution, or relevant formal training.");
  }

  if (cv.skills.length >= 5) {
    sectionScore += 3;
  } else {
    sectionReasons.push("Skills section has fewer than 5 listed skills.");
    sectionFixes.push("List 8–20 concrete technical or domain skills.");
  }

  if (sectionReasons.length === 0) {
    sectionReasons.push("All core ATS sections (Contact, Summary, Experience, Education, Skills) are present.");
  }

  // 3. Formatting Risks (0-20)
  let fmtScore = 20;
  const fmtReasons: string[] = [];
  const fmtFixes: string[] = [];

  const totalWords = countWords(cv);
  if (totalWords < 180) {
    fmtScore -= 8;
    fmtReasons.push(`CV is very short (${totalWords} words), which may signal missing context to recruiters.`);
    fmtFixes.push("Expand your experience bullets to cover scope, architecture, and outcomes (target 350–800 words).");
  } else if (totalWords > 1100) {
    fmtScore -= 5;
    fmtReasons.push(`CV is dense (${totalWords} words), likely exceeding 2 pages.`);
    fmtFixes.push("Trim older roles or verbose bullets to stay within 1–2 concise pages.");
  }

  const allText = [cv.summary, ...cv.experience.flatMap((e) => e.bullets)].join(" ");
  if (/[│┃┆|]{2,}|[\u2600-\u27BF\u{1F300}-\u{1FAFF}]/u.test(allText)) {
    fmtScore -= 6;
    fmtReasons.push("Detected emojis or table/box-drawing characters that ATS parsers often strip or misread.");
    fmtFixes.push("Remove emojis, icons, and pipe-table formatting from bullets and summary.");
  }

  const missingDates = cv.experience.filter((e) => !e.startDate.trim()).length;
  if (missingDates > 0) {
    fmtScore -= Math.min(6, missingDates * 3);
    fmtReasons.push(`${missingDates} experience entry(ies) are missing start dates.`);
    fmtFixes.push("Add consistent Month YYYY – Month YYYY dates to every role.");
  }

  fmtScore = Math.max(0, fmtScore);
  if (fmtReasons.length === 0) {
    fmtReasons.push("Concise word count, clean plain-text characters, and consistent role dates.");
  }

  // 4. Bullet Quality (0-25)
  const allBullets = cv.experience.flatMap((e) => e.bullets).filter((b) => b.trim().length > 0);
  let bulletScore = 0;
  const bulletReasons: string[] = [];
  const bulletFixes: string[] = [];

  if (allBullets.length === 0) {
    bulletReasons.push("No experience bullets found to evaluate.");
    bulletFixes.push("Add 3–5 bullet points per role following Action Verb + Task + Quantified Impact.");
  } else {
    const actionVerbCount = allBullets.filter((b) => {
      const firstWord = b.trim().split(/\s+/)[0]?.toLowerCase().replace(/[^a-z]/g, "") ?? "";
      return ACTION_VERBS.has(firstWord);
    }).length;
    const quantifiedCount = allBullets.filter((b) => QUANTIFIED_RE.test(b)).length;
    const firstPersonCount = allBullets.filter((b) => FIRST_PERSON_RE.test(b)).length;
    const idealLengthCount = allBullets.filter((b) => {
      const wc = b.trim().split(/\s+/).length;
      return wc >= 8 && wc <= 38;
    }).length;

    const verbRatio = actionVerbCount / allBullets.length;
    const quantRatio = quantifiedCount / allBullets.length;
    const lenRatio = idealLengthCount / allBullets.length;

    bulletScore += Math.round(verbRatio * 9);
    bulletScore += Math.round(Math.min(1, quantRatio / 0.5) * 11);
    bulletScore += Math.round(lenRatio * 5);
    if (firstPersonCount > 0) {
      bulletScore = Math.max(0, bulletScore - 3);
      bulletReasons.push(`${firstPersonCount} bullet(s) use first-person pronouns (I/my/we).`);
      bulletFixes.push("Remove first-person pronouns; start bullets directly with a past-tense action verb.");
    }
    if (verbRatio < 0.7) {
      bulletReasons.push(
        `Only ${actionVerbCount}/${allBullets.length} bullets start with a strong action verb.`
      );
      bulletFixes.push("Start each bullet with a concrete verb (e.g., Built, Reduced, Architected, Shipped).");
    }
    if (quantRatio < 0.4) {
      bulletReasons.push(
        `Only ${quantifiedCount}/${allBullets.length} bullets include measurable metrics (%, $, latency, scale).`
      );
      bulletFixes.push("Quantify impact where real numbers exist, or mark [ADD METRIC] to fill in later.");
    }
    if (lenRatio < 0.7) {
      bulletReasons.push("Some bullets are too short (<8 words) or overly long (>38 words).");
      bulletFixes.push("Aim for crisp 1–2 line bullets (10–35 words each).");
    }
    if (bulletReasons.length === 0) {
      bulletReasons.push("Bullets consistently lead with action verbs, concise scope, and measurable impact.");
    }
  }

  // 5. Keyword Hygiene (0-15)
  let keywordScore = 0;
  const kwReasons: string[] = [];
  const kwFixes: string[] = [];

  if (cv.skills.length >= 6 && cv.skills.length <= 35) {
    keywordScore += 7;
  } else if (cv.skills.length > 35) {
    keywordScore += 3;
    kwReasons.push(`Skills list has ${cv.skills.length} items, which looks like keyword stuffing.`);
    kwFixes.push("Curate your Skills section to the 12–25 most relevant skills for your target roles.");
  } else {
    keywordScore += Math.min(5, cv.skills.length);
    kwReasons.push("Too few skills listed for reliable ATS keyword matching.");
    kwFixes.push("Add core languages, frameworks, tools, and domain competencies to Skills.");
  }

  const bulletCorpus = allBullets.join(" ").toLowerCase();
  const skillsInBullets = cv.skills.filter((s) =>
    bulletCorpus.includes(s.toLowerCase())
  ).length;

  if (cv.skills.length > 0 && allBullets.length > 0) {
    const overlapRatio = skillsInBullets / Math.min(cv.skills.length, 10);
    keywordScore += Math.round(Math.min(1, overlapRatio / 0.5) * 8);
    if (overlapRatio < 0.3) {
      kwReasons.push(
        `Only ${skillsInBullets} of your listed skills appear in your experience bullets.`
      );
      kwFixes.push("Weave your key skills into actual experience bullets to prove hands-on usage.");
    }
  } else if (cv.skills.length > 0) {
    kwReasons.push("Cannot verify skill usage without experience bullets.");
    kwFixes.push("Reference your listed skills inside your work experience bullets.");
  }

  if (kwReasons.length === 0) {
    kwReasons.push("Balanced skills list backed by concrete usage in experience bullets.");
  }

  const subscores: SubscoreDetail[] = [
    {
      key: "parseability",
      label: "Parseability",
      score: parseScore,
      maxScore: 20,
      status: computeStatus(parseScore, 20),
      reasons: parseReasons,
      fixes: parseFixes,
    },
    {
      key: "section_completeness",
      label: "Section Completeness",
      score: sectionScore,
      maxScore: 20,
      status: computeStatus(sectionScore, 20),
      reasons: sectionReasons,
      fixes: sectionFixes,
    },
    {
      key: "formatting_risks",
      label: "Formatting Risks",
      score: fmtScore,
      maxScore: 20,
      status: computeStatus(fmtScore, 20),
      reasons: fmtReasons,
      fixes: fmtFixes,
    },
    {
      key: "bullet_quality",
      label: "Bullet Quality",
      score: bulletScore,
      maxScore: 25,
      status: computeStatus(bulletScore, 25),
      reasons: bulletReasons,
      fixes: bulletFixes,
    },
    {
      key: "keyword_hygiene",
      label: "Keyword Hygiene",
      score: keywordScore,
      maxScore: 15,
      status: computeStatus(keywordScore, 15),
      reasons: kwReasons,
      fixes: kwFixes,
    },
  ];

  const totalScore = subscores.reduce((acc, s) => acc + s.score, 0);
  const topFixes = subscores
    .slice()
    .sort((a, b) => a.score / a.maxScore - b.score / b.maxScore)
    .flatMap((s) => s.fixes)
    .slice(0, 5);

  return {
    rubricVersion: ATS_RUBRIC_VERSION,
    totalScore,
    subscores,
    topFixes,
  };
}

function EMAIL_CHECK(email: string): boolean {
  return /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email.trim());
}
