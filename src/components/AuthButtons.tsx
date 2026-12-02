"use client";

import { useState } from "react";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";

export function AuthButtons() {
  const [loadingProvider, setLoadingProvider] = useState<"google" | "azure" | null>(
    null
  );
  const [error, setError] = useState<string | null>(null);

  async function handleOAuth(provider: "google" | "azure") {
    setError(null);
    setLoadingProvider(provider);
    try {
      const supabase = createSupabaseBrowserClient();
      const redirectTo = `${window.location.origin}/auth/callback`;
      const { error: authError } = await supabase.auth.signInWithOAuth({
        provider,
        options: {
          redirectTo,
          scopes: provider === "azure" ? "email profile openid" : undefined,
        },
      });
      if (authError) {
        setError(authError.message);
        setLoadingProvider(null);
      }
    } catch (err) {
      setError(
        err instanceof Error ? err.message : "Unable to start sign-in flow."
      );
      setLoadingProvider(null);
    }
  }

  return (
    <div className="flex flex-col gap-3 w-full max-w-sm">
      <button
        type="button"
        onClick={() => handleOAuth("google")}
        disabled={loadingProvider !== null}
        className="min-h-12 px-5 py-3 rounded-lg bg-slate-900 text-white font-medium hover:bg-slate-800 disabled:opacity-60 transition cursor-pointer"
      >
        {loadingProvider === "google"
          ? "Connecting to Google..."
          : "Continue with Google"}
      </button>
      <button
        type="button"
        onClick={() => handleOAuth("azure")}
        disabled={loadingProvider !== null}
        className="min-h-12 px-5 py-3 rounded-lg bg-white text-slate-900 border border-slate-300 font-medium hover:bg-slate-50 disabled:opacity-60 transition cursor-pointer"
      >
        {loadingProvider === "azure"
          ? "Connecting to Microsoft..."
          : "Continue with Microsoft"}
      </button>
      {error ? (
        <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md p-2.5">
          {error}
        </p>
      ) : null}
    </div>
  );
}
