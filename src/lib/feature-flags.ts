import crypto from "crypto";

export interface PaywallExperiment {
  copyVariant: "value_anchor" | "urgency_anchor";
  trialPriceLabel: "$2.95" | "$4.95";
}

/**
 * Deterministic A/B variant assignment per user ID so a user always sees
 * a consistent paywall variant across sessions.
 */
export function getPaywallExperiment(userId: string): PaywallExperiment {
  const hash = crypto.createHash("sha256").update(userId).digest();
  const copyVariant = hash[0] % 2 === 0 ? "value_anchor" : "urgency_anchor";
  const trialPriceLabel = hash[1] % 2 === 0 ? "$2.95" : "$4.95";
  return { copyVariant, trialPriceLabel };
}
