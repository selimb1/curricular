import { parsePastedJobPosting } from "@/lib/jobs/parser";
import { AtsType } from "./companies-seed";

export interface NormalizedPosting {
  source: AtsType;
  externalId: string;
  company: string;
  title: string;
  location: string;
  url: string;
  descriptionText: string;
  extractedKeywords: string[];
  remoteType: "remote" | "hybrid" | "onsite" | "unknown";
  compMin: number | null;
  compMax: number | null;
  visaSponsored: boolean | null;
  seniority: "junior" | "mid" | "senior" | "staff" | "lead";
  isLowConfidence: boolean;
  embedding: Record<string, number>;
}

/**
 * Computes a lightweight sparse term-frequency embedding vector ONCE per posting
 * so Stage 1 matching never invokes an LLM over the full corpus.
 */
export function computePostingEmbedding(text: string): Record<string, number> {
  const tokens = text
    .toLowerCase()
    .split(/[^a-z0-9+#.]+/)
    .filter((t) => t.length >= 2 && t.length <= 32);

  const counts: Record<string, number> = {};
  for (const t of tokens) {
    counts[t] = (counts[t] ?? 0) + 1;
  }

  const norm = Math.sqrt(
    Object.values(counts).reduce((sum, c) => sum + c * c, 0)
  );
  if (norm === 0) return {};

  const topEntries = Object.entries(counts)
    .sort((a, b) => b[1] - a[1])
    .slice(0, 80);

  const vec: Record<string, number> = {};
  for (const [k, v] of topEntries) {
    vec[k] = Number((v / norm).toFixed(4));
  }
  return vec;
}

function stripHtml(html: string): string {
  return html
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/g, " ")
    .replace(/&amp;/g, "&")
    .replace(/\s+/g, " ")
    .trim();
}

function inferRemoteType(
  location: string,
  text: string
): "remote" | "hybrid" | "onsite" | "unknown" {
  const combined = `${location} ${text.slice(0, 600)}`.toLowerCase();
  if (/\b(remote|work from anywhere|distributed)\b/.test(combined)) return "remote";
  if (/\bhybrid\b/.test(combined)) return "hybrid";
  if (/\b(on-site|onsite|in-office)\b/.test(combined)) return "onsite";
  return "unknown";
}

function inferSeniority(
  title: string
): "junior" | "mid" | "senior" | "staff" | "lead" {
  const lower = title.toLowerCase();
  if (/\b(staff|principal|distinguished)\b/.test(lower)) return "staff";
  if (/\b(lead|manager|head|director|vp)\b/.test(lower)) return "lead";
  if (/\b(senior|sr\.?)\b/.test(lower)) return "senior";
  if (/\b(junior|jr\.?|intern|entry|new grad)\b/.test(lower)) return "junior";
  return "mid";
}

function inferVisaSponsored(text: string): boolean | null {
  const lower = text.toLowerCase();
  if (
    /unable to sponsor|cannot sponsor|no visa sponsorship|must be authorized to work.*without sponsorship/.test(
      lower
    )
  ) {
    return false;
  }
  if (/visa sponsorship|sponsor visa|h-1b|relocation and visa/.test(lower)) {
    return true;
  }
  return null;
}

function detectLowConfidence(descriptionText: string, title: string): boolean {
  if (descriptionText.length < 180) return true;
  if (/evergreen|talent pool|general application|future opportunities/i.test(title)) {
    return true;
  }
  return false;
}

export function normalizePosting(input: {
  source: AtsType;
  externalId: string;
  company: string;
  title: string;
  location: string;
  url: string;
  rawDescription: string;
  compMin?: number | null;
  compMax?: number | null;
}): NormalizedPosting {
  const descriptionText = stripHtml(input.rawDescription);
  const parsed = parsePastedJobPosting({
    title: input.title,
    company: input.company,
    location: input.location,
    descriptionText,
  });

  return {
    source: input.source,
    externalId: input.externalId,
    company: input.company,
    title: input.title,
    location: input.location,
    url: input.url,
    descriptionText,
    extractedKeywords: parsed.extractedKeywords,
    remoteType: inferRemoteType(input.location, descriptionText),
    compMin: input.compMin ?? null,
    compMax: input.compMax ?? null,
    visaSponsored: inferVisaSponsored(descriptionText),
    seniority: inferSeniority(input.title),
    isLowConfidence: detectLowConfidence(descriptionText, input.title),
    embedding: computePostingEmbedding(`${input.title} ${descriptionText}`),
  };
}

/**
 * Fetches published jobs from public, keyless ATS endpoints:
 * - Greenhouse: GET https://boards-api.greenhouse.io/v1/boards/{token}/jobs?content=true
 * - Lever: GET https://api.lever.co/v0/postings/{company}?mode=json
 * - Ashby: GET https://api.ashbyhq.com/posting-api/job-board/{name}?includeCompensation=true
 */
export async function fetchCompanyBoardPostings(
  companyName: string,
  atsType: AtsType,
  boardToken: string,
  fetchFn: typeof fetch = fetch
): Promise<NormalizedPosting[]> {
  if (atsType === "greenhouse") {
    const res = await fetchFn(
      `https://boards-api.greenhouse.io/v1/boards/${encodeURIComponent(boardToken)}/jobs?content=true`,
      { headers: { Accept: "application/json" } }
    );
    if (!res.ok) return [];
    const data = (await res.json()) as {
      jobs?: Array<{
        id: number;
        title: string;
        absolute_url?: string;
        location?: { name?: string };
        content?: string;
      }>;
    };
    return (data.jobs ?? []).map((j) =>
      normalizePosting({
        source: "greenhouse",
        externalId: String(j.id),
        company: companyName,
        title: j.title,
        location: j.location?.name ?? "",
        url: j.absolute_url ?? "",
        rawDescription: j.content ?? "",
      })
    );
  }

  if (atsType === "lever") {
    const res = await fetchFn(
      `https://api.lever.co/v0/postings/${encodeURIComponent(boardToken)}?mode=json`,
      { headers: { Accept: "application/json" } }
    );
    if (!res.ok) return [];
    const jobs = (await res.json()) as Array<{
      id: string;
      text: string;
      hostedUrl?: string;
      categories?: { location?: string };
      descriptionPlain?: string;
      description?: string;
    }>;
    return (Array.isArray(jobs) ? jobs : []).map((j) =>
      normalizePosting({
        source: "lever",
        externalId: j.id,
        company: companyName,
        title: j.text,
        location: j.categories?.location ?? "",
        url: j.hostedUrl ?? "",
        rawDescription: j.descriptionPlain ?? j.description ?? "",
      })
    );
  }

  // Ashby
  const res = await fetchFn(
    `https://api.ashbyhq.com/posting-api/job-board/${encodeURIComponent(boardToken)}?includeCompensation=true`,
    { headers: { Accept: "application/json" } }
  );
  if (!res.ok) return [];
  const data = (await res.json()) as {
    jobs?: Array<{
      id: string;
      title: string;
      jobUrl?: string;
      location?: string;
      descriptionPlain?: string;
      descriptionHtml?: string;
      compensation?: {
        compensationTierSummary?: string;
        summaryComponents?: Array<{ minValue?: number; maxValue?: number }>;
      };
    }>;
  };
  return (data.jobs ?? []).map((j) => {
    const comp = j.compensation?.summaryComponents?.[0];
    return normalizePosting({
      source: "ashby",
      externalId: j.id,
      company: companyName,
      title: j.title,
      location: j.location ?? "",
      url: j.jobUrl ?? "",
      rawDescription: j.descriptionPlain ?? j.descriptionHtml ?? "",
      compMin: comp?.minValue ?? null,
      compMax: comp?.maxValue ?? null,
    });
  });
}

export interface IngestionStore {
  upsertPosting(
    companyId: string | null,
    posting: NormalizedPosting
  ): Promise<void>;
  deactivateMissingPostings(
    companyName: string,
    source: AtsType,
    activeExternalIds: string[]
  ): Promise<number>;
}

/**
 * Idempotent ingestion for a single company: upserts active postings and
 * immediately deactivates closed postings that disappeared from the live board.
 */
export async function ingestCompanyBoard(params: {
  companyId: string | null;
  companyName: string;
  atsType: AtsType;
  boardToken: string;
  store: IngestionStore;
  fetchFn?: typeof fetch;
}): Promise<{ upserted: number; deactivated: number }> {
  const postings = await fetchCompanyBoardPostings(
    params.companyName,
    params.atsType,
    params.boardToken,
    params.fetchFn
  );

  // Deduplicate by externalId within the same board response
  const seen = new Set<string>();
  const uniquePostings: NormalizedPosting[] = [];
  for (const p of postings) {
    if (!seen.has(p.externalId)) {
      seen.add(p.externalId);
      uniquePostings.push(p);
    }
  }

  for (const p of uniquePostings) {
    await params.store.upsertPosting(params.companyId, p);
  }

  const deactivated = await params.store.deactivateMissingPostings(
    params.companyName,
    params.atsType,
    uniquePostings.map((p) => p.externalId)
  );

  return { upserted: uniquePostings.length, deactivated };
}
