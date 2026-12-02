import type { SupabaseClient } from "@supabase/supabase-js";
import { SubscriptionStatus } from "@/lib/billing/paddle";
import { getPlanCatalog } from "@/lib/billing/plans";
import { PlanTier } from "@/lib/llm/types";

export interface EntitlementUser {
  id: string;
  plan?: PlanTier;
  status?: SubscriptionStatus;
  tailorsUsedThisMonth?: number;
  exportsUsedThisMonth?: number;
}

export interface EntitlementCheck {
  allowed: boolean;
  reason?: string;
  plan: PlanTier;
  status: SubscriptionStatus;
}

function isSubscriptionActive(status: SubscriptionStatus | undefined): boolean {
  return status === "active" || status === "trialing";
}

/**
 * Server-side deterministic entitlement check for CV/Tailored PDF & DOCX export.
 */
export function canExport(user: EntitlementUser | null | undefined): boolean {
  if (!user?.id) return false;
  const plan = user.plan ?? "free";
  if (plan === "free") return false;
  if (!isSubscriptionActive(user.status ?? "active")) return false;
  const quota = getPlanCatalog()[plan].exportQuotaPerMonth;
  return (user.exportsUsedThisMonth ?? 0) < quota;
}

/**
 * Server-side deterministic entitlement check for CV tailoring + cover letter.
 */
export function canTailor(user: EntitlementUser | null | undefined): boolean {
  if (!user?.id) return false;
  const plan = user.plan ?? "free";
  if (plan === "free") return false;
  if (!isSubscriptionActive(user.status ?? "active")) return false;
  const quota = getPlanCatalog()[plan].tailorQuotaPerMonth;
  return (user.tailorsUsedThisMonth ?? 0) < quota;
}

/**
 * Returns daily Atlas digest role limit per plan (0 = gated, 3 = trial, 5 = pro, 10 = premium).
 */
export function getAtlasDigestLimit(
  plan: PlanTier,
  status: SubscriptionStatus = "active"
): number {
  if (!isSubscriptionActive(status)) return 0;
  if (plan === "premium") return 10;
  if (plan === "pro") return 5;
  if (plan === "trial") return 3;
  return 0;
}

export function canAccessInterviewPrep(
  user: EntitlementUser | null | undefined
): boolean {
  if (!user?.id) return false;
  const plan = user.plan ?? "free";
  if (!isSubscriptionActive(user.status ?? "active")) return false;
  return getPlanCatalog()[plan].includesInterviewPrep;
}

export function canAccessMcp(
  user: EntitlementUser | null | undefined
): boolean {
  return canAccessInterviewPrep(user);
}

/**
 * Loads authoritative subscription + monthly usage from Postgres (never trusts client state).
 */
export async function checkServerEntitlement(
  supabase: SupabaseClient,
  userId: string,
  action: "tailor" | "export"
): Promise<EntitlementCheck> {
  const monthStart = `${new Date().toISOString().slice(0, 7)}-01T00:00:00.000Z`;

  const [{ data: sub }, { data: profile }, { count: tailorCount }, { count: exportCount }] =
    await Promise.all([
      supabase
        .from("subscriptions")
        .select("plan, status, current_period_end")
        .eq("user_id", userId)
        .maybeSingle(),
      supabase
        .from("profiles")
        .select("plan, plan_status")
        .eq("user_id", userId)
        .maybeSingle(),
      supabase
        .from("tailoring_runs")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .gte("created_at", monthStart),
      supabase
        .from("funnel_events")
        .select("id", { count: "exact", head: true })
        .eq("user_id", userId)
        .eq("event_name", "export_done")
        .gte("created_at", monthStart),
    ]);

  const plan = ((sub?.plan ?? profile?.plan ?? "free") as PlanTier);
  const status = ((sub?.status ?? profile?.plan_status ?? "active") as SubscriptionStatus);

  const userContext: EntitlementUser = {
    id: userId,
    plan,
    status,
    tailorsUsedThisMonth: tailorCount ?? 0,
    exportsUsedThisMonth: exportCount ?? 0,
  };

  const allowed =
    action === "tailor" ? canTailor(userContext) : canExport(userContext);

  if (!allowed) {
    const reason =
      plan === "free"
        ? `Upgrade to Trial, Pro, or Premium to unlock ${action === "tailor" ? "CV tailoring & cover letters" : "ATS-safe PDF/DOCX exports"}.`
        : !isSubscriptionActive(status)
          ? `Your subscription is currently ${status}. Update billing to continue.`
          : `You reached your monthly ${action} quota on the ${plan} plan.`;
    return { allowed: false, reason, plan, status };
  }

  return { allowed: true, plan, status };
}
