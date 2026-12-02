import mammoth from "mammoth";
import { extractText, extractTextItems, inspectPages } from "unpdf";
import {
  CanonicalCV,
  CanonicalCVSchema,
  createEmptyCV,
  EducationItem,
  ExperienceItem,
  ParsedCVResult,
  ParseWarning,
  ProjectItem,
} from "./schema";
import { SupportedCvMime } from "./upload-guard";

const SECTION_PATTERNS: Array<{
  section: "summary" | "experience" | "education" | "skills" | "projects";
  regex: RegExp;
}> = [
  {
    section: "summary",
    regex:
      /^(summary|professional summary|profile|about|about me|executive summary|objective)$/i,
  },
  {
    section: "experience",
    regex:
      /^(experience|work experience|professional experience|employment|employment history|career history)$/i,
  },
  {
    section: "education",
    regex: /^(education|academic background|academics|qualifications)$/i,
  },
  {
    section: "skills",
    regex:
      /^(skills|technical skills|core competencies|technologies|tech stack|tools & technologies)$/i,
  },
  {
    section: "projects",
    regex: /^(projects|selected projects|key projects|personal projects|open source)$/i,
  },
];

const EMAIL_RE = /[a-zA-Z0-9._%+-]+@[a-zA-Z0-9.-]+\.[a-zA-Z]{2,}/;
const PHONE_RE = /(?:\+?\d{1,3}[\s.-]?)?(?:\(?\d{2,4}\)?[\s.-]?)?\d{3,4}[\s.-]?\d{3,4}/;
const LINKEDIN_RE = /(?:https?:\/\/)?(?:www\.)?linkedin\.com\/in\/[a-zA-Z0-9_-]+/i;
const GITHUB_RE = /(?:https?:\/\/)?(?:www\.)?github\.com\/[a-zA-Z0-9_-]+/i;
const URL_RE = /https?:\/\/[^\s,)]+/i;
const DATE_RANGE_RE =
  /((?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}|\d{4}|\d{2}\/\d{4})\s*[-–—to]+\s*(Present|Current|Now|(?:Jan|Feb|Mar|Apr|May|Jun|Jul|Aug|Sep|Oct|Nov|Dec)[a-z]*\.?\s+\d{4}|\d{4}|\d{2}\/\d{4})/i;

function makeId(prefix: string, idx: number): string {
  return `${prefix}-${idx + 1}`;
}

function detectSectionHeader(
  line: string
): "summary" | "experience" | "education" | "skills" | "projects" | null {
  const cleaned = line.replace(/[:\-–—_#*]+$/g, "").trim();
  if (cleaned.length === 0 || cleaned.length > 48) return null;
  for (const { section, regex } of SECTION_PATTERNS) {
    if (regex.test(cleaned)) return section;
  }
  return null;
}

function parseExperienceBlock(lines: string[]): ExperienceItem[] {
  const items: ExperienceItem[] = [];
  let current: ExperienceItem | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const isBullet = /^[-•*▪◦‣]\s+/.test(line);
    if (isBullet && current) {
      current.bullets.push(line.replace(/^[-•*▪◦‣]\s+/, "").trim());
      continue;
    }

    const dateMatch = line.match(DATE_RANGE_RE);
    if (dateMatch || (!current && line.length > 0)) {
      if (current) items.push(current);
      const startDate = dateMatch?.[1]?.trim() ?? "";
      const endRaw = dateMatch?.[2]?.trim() ?? "";
      const isCurrent = /^(present|current|now)$/i.test(endRaw);
      const headerText = dateMatch
        ? line.replace(dateMatch[0], "").replace(/[|–—-]+$/g, "").trim()
        : line;

      const parts = headerText
        .split(/\s+[|@·–—-]\s+|\s+at\s+/i)
        .map((p) => p.replace(/[|–—-]+$/g, "").trim())
        .filter(Boolean);

      current = {
        id: makeId("exp", items.length),
        role: parts[0] ?? headerText,
        company: parts[1] ?? "",
        location: parts[2] ?? "",
        startDate,
        endDate: isCurrent ? "Present" : endRaw,
        current: isCurrent,
        bullets: [],
      };
      continue;
    }

    // Secondary header line (e.g., Company on line 1, Role + Date on line 2, or vice versa)
    if (current && current.bullets.length === 0 && !current.company && line.length < 90) {
      current.company = line;
    } else if (current) {
      current.bullets.push(line);
    }
  }

  if (current) items.push(current);
  return items;
}

function parseEducationBlock(lines: string[]): EducationItem[] {
  const items: EducationItem[] = [];
  let current: EducationItem | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;

    const dateMatch = line.match(DATE_RANGE_RE);
    const yearMatch = line.match(/\b(19|20)\d{2}\b/);

    if (
      !current ||
      /university|college|institute|school|academy|b\.?s\.?|b\.?a\.?|m\.?s\.?|m\.?sc|ph\.?d|bachelor|master/i.test(
        line
      )
    ) {
      if (current && (current.institution || current.degree)) {
        items.push(current);
      }
      const cleanLine = dateMatch
        ? line.replace(dateMatch[0], "").trim()
        : line;
      const parts = cleanLine.split(/\s*[|–—,-]\s*/).filter(Boolean);
      current = {
        id: makeId("edu", items.length),
        institution: parts[0] ?? cleanLine,
        degree: parts[1] ?? "",
        field: parts[2] ?? "",
        startDate: dateMatch?.[1]?.trim() ?? "",
        endDate: dateMatch?.[2]?.trim() ?? yearMatch?.[0] ?? "",
        gpa: "",
      };
    } else if (current) {
      if (!current.degree) {
        current.degree = line;
      } else if (!current.endDate && yearMatch) {
        current.endDate = yearMatch[0];
      }
    }
  }

  if (current && (current.institution || current.degree)) {
    items.push(current);
  }
  return items;
}

function parseSkillsBlock(lines: string[]): string[] {
  const joined = lines.join("\n");
  const rawTokens = joined
    .replace(/^[-•*▪]\s*/gm, "")
    .replace(/^[A-Za-z &/]+:\s*/gm, "")
    .split(/[,;|•\n]+/)
    .map((s) => s.trim())
    .filter((s) => s.length >= 2 && s.length <= 45);

  return Array.from(new Set(rawTokens));
}

function parseProjectsBlock(lines: string[]): ProjectItem[] {
  const items: ProjectItem[] = [];
  let current: ProjectItem | null = null;

  for (const rawLine of lines) {
    const line = rawLine.trim();
    if (!line) continue;
    const isBullet = /^[-•*▪◦‣]\s+/.test(line);

    if (isBullet && current) {
      current.bullets.push(line.replace(/^[-•*▪◦‣]\s+/, "").trim());
      continue;
    }

    if (!current || line.length < 80) {
      if (current) items.push(current);
      const urlMatch = line.match(URL_RE);
      current = {
        id: makeId("proj", items.length),
        name: line.replace(URL_RE, "").replace(/[|–—-]+$/g, "").trim(),
        description: "",
        url: urlMatch?.[0] ?? "",
        technologies: [],
        bullets: [],
      };
    } else if (current) {
      current.description = current.description
        ? `${current.description} ${line}`
        : line;
    }
  }

  if (current) items.push(current);
  return items;
}

/**
 * Deterministic parser that converts extracted plain CV text into CanonicalCV.
 */
export function parseRawTextToCanonicalCV(rawText: string): {
  cv: CanonicalCV;
  warnings: ParseWarning[];
} {
  const warnings: ParseWarning[] = [];
  const normalized = rawText.replace(/\r\n/g, "\n").replace(/\u00a0/g, " ");
  const lines = normalized.split("\n").map((l) => l.trimEnd());

  const email = normalized.match(EMAIL_RE)?.[0] ?? "";
  const linkedin = normalized.match(LINKEDIN_RE)?.[0] ?? "";
  const github = normalized.match(GITHUB_RE)?.[0] ?? "";

  // Extract phone from top 12 lines to avoid matching dates/years in experience
  const headerLines = lines.slice(0, 12);
  const headerText = headerLines.join("\n");
  const phoneMatch = headerText.match(PHONE_RE)?.[0] ?? "";
  const phone = phoneMatch.replace(/\D/g, "").length >= 7 ? phoneMatch.trim() : "";

  const nonEmptyHeader = headerLines
    .map((l) => l.trim())
    .filter((l) => l.length > 0 && !detectSectionHeader(l));
  const fullName =
    nonEmptyHeader.find(
      (l) =>
        !EMAIL_RE.test(l) &&
        !LINKEDIN_RE.test(l) &&
        !GITHUB_RE.test(l) &&
        l.split(/\s+/).length <= 5 &&
        l.length <= 50
    ) ?? "";

  const sections: Record<
    "summary" | "experience" | "education" | "skills" | "projects",
    string[]
  > = {
    summary: [],
    experience: [],
    education: [],
    skills: [],
    projects: [],
  };

  let activeSection: keyof typeof sections | null = null;
  for (const line of lines) {
    const detected = detectSectionHeader(line.trim());
    if (detected) {
      activeSection = detected;
      continue;
    }
    if (activeSection) {
      sections[activeSection].push(line);
    }
  }

  const cv = CanonicalCVSchema.parse({
    contact: {
      fullName,
      email,
      phone,
      location: "",
      linkedin,
      github,
      website: "",
    },
    summary: sections.summary.join(" ").replace(/\s+/g, " ").trim(),
    experience: parseExperienceBlock(sections.experience),
    education: parseEducationBlock(sections.education),
    skills: parseSkillsBlock(sections.skills),
    projects: parseProjectsBlock(sections.projects),
  });

  if (
    cv.experience.length === 0 &&
    cv.education.length === 0 &&
    cv.skills.length === 0
  ) {
    warnings.push({
      code: "MISSING_SECTIONS",
      severity: "warning",
      message:
        "Standard CV sections (Experience, Education, Skills) were not clearly detected.",
      action:
        "Review and fill in your sections in the form editor below before exporting.",
    });
  }

  return { cv, warnings };
}

/**
 * Heuristic check for multi-column PDF layouts using item X-coordinates on overlapping Y lines.
 */
function detectMultiColumnFromItems(
  itemsByPage: Array<Array<{ x: number; y: number; str: string }>>
): boolean {
  let multiColRows = 0;
  for (const pageItems of itemsByPage) {
    const rows = new Map<number, number[]>();
    for (const item of pageItems) {
      if (!item.str.trim()) continue;
      const yBucket = Math.round(item.y / 6) * 6;
      const xs = rows.get(yBucket) ?? [];
      xs.push(item.x);
      rows.set(yBucket, xs);
    }
    for (const xs of rows.values()) {
      if (xs.length < 2) continue;
      const minX = Math.min(...xs);
      const maxX = Math.max(...xs);
      // Left column (<180pt) and right column (>320pt) on the same horizontal band
      if (minX < 180 && maxX > 320) {
        multiColRows += 1;
      }
    }
  }
  return multiColRows >= 8;
}

/**
 * Extracts text from a PDF or DOCX buffer, detects fragile layouts (scanned/multi-column),
 * and degrades gracefully to manual entry on failure without ever crashing.
 */
export async function parseCvFile(
  buffer: Buffer,
  mimeType: SupportedCvMime
): Promise<ParsedCVResult> {
  try {
    if (mimeType === "application/vnd.openxmlformats-officedocument.wordprocessingml.document") {
      const result = await mammoth.extractRawText({ buffer });
      const rawText = (result.value ?? "").trim();
      if (rawText.length < 50) {
        return {
          cv: createEmptyCV(),
          rawText,
          degradedToManual: true,
          pageCount: 1,
          warnings: [
            {
              code: "LOW_TEXT_DENSITY",
              severity: "warning",
              message:
                "Very little readable text was found in this DOCX file (it may use images or text boxes).",
              action: "Please enter or paste your CV details manually in the editor.",
            },
          ],
        };
      }
      const { cv, warnings } = parseRawTextToCanonicalCV(rawText);
      return { cv, rawText, warnings, degradedToManual: false, pageCount: 1 };
    }

    // PDF path via unpdf
    const data = new Uint8Array(buffer);
    const inspection = await inspectPages(data);
    const totalPages = inspection.totalPages || 1;
    const totalVisibleChars = inspection.pages.reduce(
      (sum, p) => sum + (p.textLength - p.invisibleTextLength),
      0
    );
    const avgImageCoverage =
      inspection.pages.reduce((sum, p) => sum + p.imageCoverage, 0) / totalPages;

    if (totalVisibleChars < 80 || (avgImageCoverage > 0.7 && totalVisibleChars < 180)) {
      return {
        cv: createEmptyCV(),
        rawText: "",
        degradedToManual: true,
        pageCount: totalPages,
        warnings: [
          {
            code: "SCANNED_PDF",
            severity: "error",
            message:
              "This PDF appears to be a scanned or image-only document with no selectable text. OCR is not enabled.",
            action:
              "Upload a text-based PDF/DOCX exported from Word/Google Docs, or enter your CV manually below.",
          },
        ],
      };
    }

    const [{ text }, { items }] = await Promise.all([
      extractText(new Uint8Array(buffer), { mergePages: true }),
      extractTextItems(new Uint8Array(buffer)),
    ]);

    const rawText = (text ?? "").trim();
    const { cv, warnings } = parseRawTextToCanonicalCV(rawText);

    if (detectMultiColumnFromItems(items)) {
      warnings.unshift({
        code: "MULTI_COLUMN_LAYOUT",
        severity: "warning",
        message:
          "Multi-column layout detected. ATS parsers and text extractors may scramble reading order across columns.",
        action:
          "Verify your Experience and Skills below, then export using one of our single-column ATS templates.",
      });
    }

    return {
      cv,
      rawText,
      warnings,
      degradedToManual: false,
      pageCount: totalPages,
    };
  } catch {
    return {
      cv: createEmptyCV(),
      rawText: "",
      degradedToManual: true,
      pageCount: 0,
      warnings: [
        {
          code: "PARSE_FAILED",
          severity: "error",
          message:
            "We could not read this file cleanly (it may be password-protected, corrupted, or use unsupported encoding).",
          action: "Enter your CV details manually in the editor below.",
        },
      ],
    };
  }
}
