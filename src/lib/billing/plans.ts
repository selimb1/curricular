import { PlanTier } from "@/lib/llm/types";

export type BillingCycle = "trial" | "monthly" | "annual";

export interface PlanConfig {
  id: PlanTier;
  name: string;
  tagline: string;
  monthlyPriceUsd: number;
  annualPriceMonthlyEqUsd: number;
  trialPriceUsd?: number;
  tailorQuotaPerMonth: number;
  exportQuotaPerMonth: number;
  includesAtlas: boolean;
  includesInterviewPrep: boolean;
  features: string[];
}

export function getPlanCatalog(): Record<PlanTier, PlanConfig> {
  return {
    free: {
      id: "free",
      name: "Free",
      tagline: "Upload CV, see your full ATS score & exact fixes",
      monthlyPriceUsd: 0,
      annualPriceMonthlyEqUsd: 0,
      tailorQuotaPerMonth: 0,
      exportQuotaPerMonth: 0,
      includesAtlas: false,
      includesInterviewPrep: false,
      features: [
        "1 CV upload & deterministic ATS parse",
        "Full 5-part ATS score & concrete fix list",
        "Form-based CV editor",
      ],
    },
    trial: {
      id: "trial",
      name: "7-Day Trial",
      tagline: "Try full tailoring, cover letters & clean exports",
      monthlyPriceUsd: 2.95,
      annualPriceMonthlyEqUsd: 2.95,
      trialPriceUsd: 2.95,
      tailorQuotaPerMonth: 3,
      exportQuotaPerMonth: 3,
      includesAtlas: false,
      includesInterviewPrep: false,
      features: [
        "3 job-tailored CVs with [ADD METRIC] guidance",
        "3 tailored cover letters",
        "3 ATS-safe PDF & DOCX exports",
      ],
    },
    pro: {
      id: "pro",
      name: "Pro",
      tagline: "For active tech job seekers applying weekly",
      monthlyPriceUsd: 29,
      annualPriceMonthlyEqUsd: 12,
      tailorQuotaPerMonth: 30,
      exportQuotaPerMonth: 100,
      includesAtlas: true,
      includesInterviewPrep: false,
      features: [
        "30 tailored CVs & cover letters / month",
        "Unlimited ATS-safe PDF & DOCX exports",
        "Verified Achievement Bank across applications",
        "Atlas daily scored role digest (Phase 4)",
      ],
    },
    premium: {
      id: "premium",
      name: "Premium",
      tagline: "Full-cycle copilot with interview prep & MCP",
      monthlyPriceUsd: 49,
      annualPriceMonthlyEqUsd: 17,
      tailorQuotaPerMonth: 100,
      exportQuotaPerMonth: 500,
      includesAtlas: true,
      includesInterviewPrep: true,
      features: [
        "100 tailored CVs & cover letters / month",
        "Coding, system design & behavioral prep (Phase 5)",
        "Negotiation scripts & MCP server access (Phase 5)",
        "Priority LLM budget",
      ],
    },
  };
}

export function getPriceIdFromEnv(
  plan: Exclude<PlanTier, "free">,
  cycle: BillingCycle
): string | null {
  if (plan === "trial") {
    return process.env.PADDLE_PRICE_TRIAL_ID || null;
  }
  if (plan === "pro") {
    return cycle === "annual"
      ? process.env.PADDLE_PRICE_PRO_ANNUAL_ID || null
      : process.env.PADDLE_PRICE_PRO_MONTHLY_ID || null;
  }
  if (plan === "premium") {
    return cycle === "annual"
      ? process.env.PADDLE_PRICE_PREMIUM_ANNUAL_ID || null
      : process.env.PADDLE_PRICE_PREMIUM_MONTHLY_ID || null;
  }
  return null;
}

export function resolvePlanFromPriceId(
  priceId: string | undefined
): { plan: PlanTier; billingCycle: BillingCycle } {
  if (!priceId) return { plan: "pro", billingCycle: "monthly" };
  if (priceId === process.env.PADDLE_PRICE_TRIAL_ID) {
    return { plan: "trial", billingCycle: "trial" };
  }
  if (priceId === process.env.PADDLE_PRICE_PRO_ANNUAL_ID) {
    return { plan: "pro", billingCycle: "annual" };
  }
  if (priceId === process.env.PADDLE_PRICE_PRO_MONTHLY_ID) {
    return { plan: "pro", billingCycle: "monthly" };
  }
  if (priceId === process.env.PADDLE_PRICE_PREMIUM_ANNUAL_ID) {
    return { plan: "premium", billingCycle: "annual" };
  }
  if (priceId === process.env.PADDLE_PRICE_PREMIUM_MONTHLY_ID) {
    return { plan: "premium", billingCycle: "monthly" };
  }
  return { plan: "pro", billingCycle: "monthly" };
}
