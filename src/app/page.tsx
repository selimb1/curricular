import Link from "next/link";
import { redirect } from "next/navigation";
import { AuthButtons } from "@/components/AuthButtons";
import { createSupabaseServerClient } from "@/lib/supabase/server";

export const dynamic = "force-dynamic";

export default async function HomePage() {
  let isLoggedIn = false;
  try {
    const supabase = await createSupabaseServerClient();
    const {
      data: { user },
    } = await supabase.auth.getUser();
    isLoggedIn = Boolean(user);
  } catch {
    // Allow landing page to render even if env vars are not configured yet
  }

  if (isLoggedIn) {
    redirect("/dashboard");
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-5xl mx-auto px-6 py-4 flex items-center justify-between">
          <span className="font-semibold text-lg tracking-tight text-slate-900">
            Curricumax
          </span>
          <span className="text-xs font-medium px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
            Tech Job-Search Copilot
          </span>
        </div>
      </header>

      <main className="flex-1 max-w-5xl mx-auto px-6 py-16 grid gap-12 md:grid-cols-2 items-center">
        <section className="space-y-6">
          <h1 className="text-4xl font-bold tracking-tight text-slate-900 leading-tight">
            Fix your CV before the ATS filters you out.
          </h1>
          <p className="text-base text-slate-600 leading-relaxed">
            Built for software engineers, designers, PMs, and ML practitioners.
            Upload your resume to get a deterministic, explainable ATS score
            with exact fixes—then edit and export in clean single-column PDF or
            DOCX.
          </p>
          <ul className="space-y-2 text-sm text-slate-700">
            <li>• Reproducible 5-part ATS rubric (no opaque AI guesswork)</li>
            <li>• Zero fabricated metrics or hallucinated achievements</li>
            <li>• 3 single-column ATS-safe templates with selectable text</li>
          </ul>
        </section>

        <section
          aria-labelledby="signin-heading"
          className="bg-white border border-slate-200 rounded-xl p-8 shadow-sm space-y-5"
        >
          <h2 id="signin-heading" className="text-xl font-semibold text-slate-900">
            Start in under 60 seconds
          </h2>
          <p className="text-sm text-slate-600">
            Sign in with Google or Microsoft to upload your CV and view your full
            ATS diagnosis for free.
          </p>
          <AuthButtons />
          <p className="text-xs text-slate-500">
            Your CV is stored in a private bucket and never used for model
            training. You can export or delete your data at any time.
          </p>
          <div className="pt-2 border-t border-slate-100">
            <Link
              href="/dashboard"
              className="text-xs text-slate-500 hover:text-slate-700 underline"
            >
              Go to dashboard
            </Link>
          </div>
        </section>
      </main>
    </div>
  );
}
