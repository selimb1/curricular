"use client";

import { useState } from "react";
import Link from "next/link";
import { PlanConfig } from "@/lib/billing/plans";
import { PlanTier } from "@/lib/llm/types";

interface PricingClientProps {
  plans: PlanConfig[];
  currentPlan: PlanTier;
  isAuthenticated: boolean;
}

export function PricingClient({
  plans,
  currentPlan,
  isAuthenticated,
}: PricingClientProps) {
  const [annual, setAnnual] = useState(true);
  const [loadingPlan, setLoadingPlan] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function handleCheckout(
    plan: "trial" | "pro" | "premium",
    billingCycle: "trial" | "monthly" | "annual"
  ) {
    if (!isAuthenticated) {
      window.location.href = "/";
      return;
    }
    setLoadingPlan(plan);
    setError("");
    try {
      const res = await fetch("/api/billing/checkout", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ plan, billingCycle }),
      });
      const data = await res.json();
      if (!res.ok) {
        setError(data.error ?? "Unable to start checkout.");
        return;
      }
      window.location.href = data.checkoutUrl;
    } catch {
      setError("Network error while starting checkout.");
    } finally {
      setLoadingPlan(null);
    }
  }

  async function handlePortal() {
    setError("");
    const res = await fetch("/api/billing/portal", { method: "POST" });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Unable to open billing portal.");
      return;
    }
    window.location.href = data.portalUrl;
  }

  return (
    <div className="space-y-8">
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-4">
        <div className="inline-flex items-center gap-2 bg-white border border-slate-200 rounded-lg p-1">
          <button
            type="button"
            onClick={() => setAnnual(false)}
            className={`px-3 py-1.5 rounded-md text-sm font-medium cursor-pointer ${
              !annual ? "bg-slate-900 text-white" : "text-slate-700"
            }`}
          >
            Monthly
          </button>
          <button
            type="button"
            onClick={() => setAnnual(true)}
            className={`px-3 py-1.5 rounded-md text-sm font-medium cursor-pointer ${
              annual ? "bg-slate-900 text-white" : "text-slate-700"
            }`}
          >
            Annual (Save up to 65%)
          </button>
        </div>

        {isAuthenticated && currentPlan !== "free" ? (
          <button
            type="button"
            onClick={handlePortal}
            className="text-sm font-medium text-slate-700 hover:text-slate-900 underline cursor-pointer"
          >
            Manage or cancel subscription
          </button>
        ) : null}
      </div>

      {error ? (
        <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md p-3">
          {error}
        </p>
      ) : null}

      <div className="grid gap-6 md:grid-cols-2 lg:grid-cols-4">
        {plans.map((p) => {
          const isCurrent = currentPlan === p.id;
          const displayPrice =
            p.id === "free"
              ? "$0"
              : p.id === "trial"
                ? `$${p.trialPriceUsd?.toFixed(2)}`
                : annual
                  ? `$${p.annualPriceMonthlyEqUsd}`
                  : `$${p.monthlyPriceUsd}`;
          const cycleLabel =
            p.id === "free"
              ? "forever"
              : p.id === "trial"
                ? "for 7 days"
                : annual
                  ? "/ mo (billed annually)"
                  : "/ month";

          return (
            <div
              key={p.id}
              className={`bg-white rounded-xl border p-6 flex flex-col justify-between ${
                p.id === "pro" ? "border-blue-600 ring-1 ring-blue-600" : "border-slate-200"
              }`}
            >
              <div className="space-y-4">
                <div>
                  <h2 className="text-lg font-semibold text-slate-900">{p.name}</h2>
                  <p className="text-xs text-slate-600 mt-1">{p.tagline}</p>
                </div>
                <div className="flex items-baseline gap-1">
                  <span className="text-3xl font-bold text-slate-900">{displayPrice}</span>
                  <span className="text-xs text-slate-500">{cycleLabel}</span>
                </div>
                <ul className="space-y-2 text-xs text-slate-700">
                  {p.features.map((f, i) => (
                    <li key={i}>• {f}</li>
                  ))}
                </ul>
              </div>

              <div className="pt-6">
                {p.id === "free" ? (
                  <Link
                    href="/dashboard"
                    className="block text-center w-full py-2.5 rounded-lg border border-slate-300 text-sm font-medium text-slate-800 hover:bg-slate-50"
                  >
                    {isCurrent ? "Current Plan" : "Go to Dashboard"}
                  </Link>
                ) : (
                  <button
                    type="button"
                    disabled={loadingPlan !== null || isCurrent}
                    onClick={() =>
                      handleCheckout(
                        p.id as "trial" | "pro" | "premium",
                        p.id === "trial" ? "trial" : annual ? "annual" : "monthly"
                      )
                    }
                    className="w-full py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                  >
                    {isCurrent
                      ? "Current Plan"
                      : loadingPlan === p.id
                        ? "Starting checkout..."
                        : `Choose ${p.name}`}
                  </button>
                )}
              </div>
            </div>
          );
        })}
      </div>
    </div>
  );
}
