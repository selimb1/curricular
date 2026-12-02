export const NEGOTIATION_DISCLAIMER =
  "This analysis is career negotiation guidance only and does not constitute legal, tax, or financial advice.";

export interface SalaryBenchmark {
  label: string;
  value: number | null;
  currency: string;
  source: string;
  confidence: "user_provided" | "cited_source" | "unavailable";
}

export interface OfferInput {
  company: string;
  roleTitle: string;
  baseSalary: number;
  equityAnnual?: number;
  bonusAnnual?: number;
  currency?: string;
  userMarketRange?: {
    low: number;
    mid: number;
    high: number;
    sourceLabel?: string;
  } | null;
  citedBenchmark?: {
    low: number;
    mid: number;
    high: number;
    sourceName: string;
    confidence: "cited_source";
  } | null;
}

export interface OfferAnalysisResult {
  disclaimer: string;
  totalAnnualComp: number;
  currency: string;
  benchmarks: SalaryBenchmark[];
  marketPosition: "below_range" | "in_range" | "above_range" | "unavailable";
  strategyMd: string;
  counterEmailDraft: string;
}

/**
 * Analyzes an offer strictly against user-provided or explicitly cited benchmarks.
 * NEVER invents salary numbers; marks market data unavailable if no source is provided.
 */
export function analyzeOffer(input: OfferInput): OfferAnalysisResult {
  const currency = input.currency ?? "USD";
  const equity = input.equityAnnual ?? 0;
  const bonus = input.bonusAnnual ?? 0;
  const totalAnnualComp = input.baseSalary + equity + bonus;

  const benchmarks: SalaryBenchmark[] = [
    {
      label: "Offered Total Annual Comp",
      value: totalAnnualComp,
      currency,
      source: "User-entered offer terms",
      confidence: "user_provided",
    },
  ];

  let marketPosition: OfferAnalysisResult["marketPosition"] = "unavailable";

  if (input.userMarketRange) {
    const src = input.userMarketRange.sourceLabel || "User-provided market range";
    benchmarks.push(
      {
        label: "Market Low",
        value: input.userMarketRange.low,
        currency,
        source: src,
        confidence: "user_provided",
      },
      {
        label: "Market Mid",
        value: input.userMarketRange.mid,
        currency,
        source: src,
        confidence: "user_provided",
      },
      {
        label: "Market High",
        value: input.userMarketRange.high,
        currency,
        source: src,
        confidence: "user_provided",
      }
    );
    marketPosition =
      totalAnnualComp < input.userMarketRange.low
        ? "below_range"
        : totalAnnualComp > input.userMarketRange.high
          ? "above_range"
          : "in_range";
  } else if (input.citedBenchmark) {
    const src = input.citedBenchmark.sourceName;
    benchmarks.push(
      {
        label: "Market Low",
        value: input.citedBenchmark.low,
        currency,
        source: src,
        confidence: "cited_source",
      },
      {
        label: "Market Mid",
        value: input.citedBenchmark.mid,
        currency,
        source: src,
        confidence: "cited_source",
      },
      {
        label: "Market High",
        value: input.citedBenchmark.high,
        currency,
        source: src,
        confidence: "cited_source",
      }
    );
    marketPosition =
      totalAnnualComp < input.citedBenchmark.low
        ? "below_range"
        : totalAnnualComp > input.citedBenchmark.high
          ? "above_range"
          : "in_range";
  } else {
    benchmarks.push({
      label: "Market Benchmark",
      value: null,
      currency,
      source: "No verified market source provided",
      confidence: "unavailable",
    });
  }

  const targetAsk =
    input.userMarketRange?.high ??
    input.citedBenchmark?.high ??
    Math.round(input.baseSalary * 1.1);

  const strategyMd = [
    `### Negotiation Strategy for ${input.roleTitle} at ${input.company}`,
    `- **Total Compensation:** ${currency} ${totalAnnualComp.toLocaleString()} (Base: ${input.baseSalary.toLocaleString()}, Equity/yr: ${equity.toLocaleString()}, Bonus/yr: ${bonus.toLocaleString()}).`,
    marketPosition === "unavailable"
      ? `- **Market Data:** No verified market range was provided. Enter a benchmark from Levels.fyi, Pave, or the posted salary band before anchoring a specific counter number.`
      : `- **Market Position:** Your offer sits **${marketPosition.replace("_", " ")}** relative to the cited benchmark.`,
    `- **Levers to Negotiate:** 1) Base salary, 2) One-time sign-on bonus (often easier for HR to approve than base band exceptions), 3) Equity refresh/grant size, 4) Review cycle timing.`,
    `\n> ${NEGOTIATION_DISCLAIMER}`,
  ].join("\n");

  const counterEmailDraft = `Subject: ${input.roleTitle} Offer — ${input.company}

Hi [Recruiter Name],

Thank you so much for extending the offer for the ${input.roleTitle} role at ${input.company}. I am very excited about the team and the problems we discussed.

After reviewing the full compensation package (${currency} ${input.baseSalary.toLocaleString()} base${equity > 0 ? ` + ${currency} ${equity.toLocaleString()}/yr equity` : ""}), I would love to explore whether we can move closer to ${currency} ${targetAsk.toLocaleString()} on base${bonus === 0 ? " or bridge the gap with a sign-on bonus" : ""}, reflecting the scope and impact I will bring from day one.

I remain enthusiastic about joining ${input.company} and look forward to finding a package that works for both of us.

Best regards,
[Your Name]`;

  return {
    disclaimer: NEGOTIATION_DISCLAIMER,
    totalAnnualComp,
    currency,
    benchmarks,
    marketPosition,
    strategyMd,
    counterEmailDraft,
  };
}
