import Link from "next/link";
import { getPlanCatalog } from "@/lib/billing/plans";
import { PlanTier } from "@/lib/llm/types";
import { createSupabaseServerClient } from "@/lib/supabase/server";
import { PricingClient } from "@/components/PricingClient";

export const dynamic = "force-dynamic";

export default async function PricingPage() {
  let isAuthenticated = false;
  let currentPlan: PlanTier = "free";

  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      isAuthenticated = true;
      const { data: profile } = await supabase
        .from("profiles")
        .select("plan")
        .eq("user_id", user.id)
        .maybeSingle();
      currentPlan = (profile?.plan as PlanTier) ?? "free";
    }
  } catch {
    // Allow pricing page to render without auth
  }

  const plans = Object.values(getPlanCatalog());

  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link href="/" className="font-semibold text-lg text-slate-900">
            Curricumax
          </Link>
          <Link
            href="/dashboard"
            className="text-sm font-medium text-slate-700 hover:text-slate-900 underline"
          >
            Back to Dashboard
          </Link>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-12 space-y-8">
        <div className="max-w-2xl space-y-2">
          <h1 className="text-3xl font-bold text-slate-900">
            Simple, transparent pricing
          </h1>
          <p className="text-sm text-slate-600">
            See your full ATS score and diagnosis for free. Upgrade when you are
            ready to tailor applications, generate cover letters, and export
            ATS-safe PDF/DOCX. Cancel anytime in 1 click.
          </p>
        </div>

        <PricingClient
          plans={plans}
          currentPlan={currentPlan}
          isAuthenticated={isAuthenticated}
        />
      </main>
    </div>
  );
}
