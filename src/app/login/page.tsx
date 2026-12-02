import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthButtons } from "@/components/AuthButtons";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function LoginPage() {
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    if (user) {
      redirect("/dashboard");
    }
  } catch {
    // Render login even if Supabase env vars are not set yet
  }

  return (
    <div className="min-h-screen flex flex-col bg-slate-50">
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between">
          <Link href="/" className="font-semibold text-lg text-slate-900">
            Curricumax
          </Link>
          <Link
            href="/pricing"
            className="text-sm font-medium text-slate-600 hover:text-slate-900 underline"
          >
            Pricing
          </Link>
        </div>
      </header>

      <main className="flex-1 flex items-center justify-center px-6 py-16">
        <section
          aria-labelledby="login-heading"
          className="bg-white border border-slate-200 rounded-xl p-8 shadow-sm space-y-5 w-full max-w-md"
        >
          <h1 id="login-heading" className="text-2xl font-bold text-slate-900">
            Sign in to Curricumax
          </h1>
          <p className="text-sm text-slate-600">
            Upload your CV and see your full 5-part explainable ATS score for
            free before any paywall.
          </p>
          <AuthButtons />
          <p className="text-xs text-slate-500">
            Your CV is stored in a private bucket and never used for model
            training.
          </p>
        </section>
      </main>
    </div>
  );
}
