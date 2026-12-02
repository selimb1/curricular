"use client";

import { useState } from "react";
import { AtlasDigestItem } from "@/lib/atlas/matcher";
import { PaywallModal } from "./PaywallModal";

interface AtlasPanelProps {
  onSelectForTailoring: (role: {
    title: string;
    company: string;
    descriptionText: string;
  }) => void;
}

export function AtlasPanel({ onSelectForTailoring }: AtlasPanelProps) {
  const [rolesInput, setRolesInput] = useState("Software Engineer, Backend Engineer");
  const [locationsInput, setLocationsInput] = useState("United States, Remote");
  const [remoteOnly, setRemoteOnly] = useState(false);
  const [visaReq, setVisaReq] = useState(false);
  const [compFloor, setCompFloor] = useState("");
  const [excludedInput, setExcludedInput] = useState("");

  const [items, setItems] = useState<AtlasDigestItem[]>([]);
  const [loading, setLoading] = useState(false);
  const [msg, setMsg] = useState("");
  const [paywallReason, setPaywallReason] = useState<string | null>(null);

  async function savePreferencesAndLoadDigest(e: React.FormEvent) {
    e.preventDefault();
    setLoading(true);
    setMsg("");

    try {
      await fetch("/api/atlas/preferences", {
        method: "PUT",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          targetRoles: rolesInput.split(",").map((s) => s.trim()).filter(Boolean),
          locations: locationsInput.split(",").map((s) => s.trim()).filter(Boolean),
          remoteOnly,
          requiresVisaSponsorship: visaReq,
          compFloorUsd: compFloor ? Number(compFloor) : null,
          excludedCompanies: excludedInput.split(",").map((s) => s.trim()).filter(Boolean),
          emailDigestEnabled: true,
        }),
      });

      const res = await fetch("/api/atlas/digest");
      const data = await res.json();
      if (res.status === 402) {
        setPaywallReason(data.error ?? "Upgrade to unlock Atlas daily digest.");
        return;
      }
      if (!res.ok) {
        setMsg(data.error ?? "Unable to load Atlas digest.");
        return;
      }
      setItems(data.digest?.items ?? []);
      if ((data.digest?.items ?? []).length === 0) {
        setMsg("No matching active postings yet. Run /api/cron/atlas-ingest to populate boards.");
      }
    } catch {
      setMsg("Network error loading Atlas.");
    } finally {
      setLoading(false);
    }
  }

  async function sendFeedback(
    jobPostingId: string,
    action: "saved" | "dismissed" | "applied" | "not_relevant"
  ) {
    const reason =
      action === "not_relevant" ? "Does not match role/level preferences" : "";
    await fetch("/api/atlas/feedback", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ jobPostingId, action, reason }),
    });
    if (action === "dismissed" || action === "not_relevant") {
      setItems((prev) => prev.filter((item) => item.jobPostingId !== jobPostingId));
    }
  }

  return (
    <section
      aria-labelledby="atlas-heading"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
    >
      <div className="border-b border-slate-200 pb-4">
        <h2 id="atlas-heading" className="text-lg font-semibold text-slate-900">
          5. Atlas Daily Role Digest (Public ATS Boards)
        </h2>
        <p className="text-sm text-slate-600 mt-1">
          5–10 scored roles/day from Greenhouse, Lever, and Ashby, filtered by
          your hard constraints with explainable match rationale.
        </p>
      </div>

      <form onSubmit={savePreferencesAndLoadDigest} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
          <div>
            <label htmlFor="atlas-roles" className="block text-xs font-medium text-slate-700 mb-1">
              Target roles
            </label>
            <input
              id="atlas-roles"
              type="text"
              value={rolesInput}
              onChange={(e) => setRolesInput(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="atlas-locs" className="block text-xs font-medium text-slate-700 mb-1">
              Locations
            </label>
            <input
              id="atlas-locs"
              type="text"
              value={locationsInput}
              onChange={(e) => setLocationsInput(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="atlas-comp" className="block text-xs font-medium text-slate-700 mb-1">
              Min compensation (USD)
            </label>
            <input
              id="atlas-comp"
              type="text"
              inputMode="numeric"
              placeholder="e.g. 150000"
              value={compFloor}
              onChange={(e) => setCompFloor(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-3 py-1.5 text-sm"
            />
          </div>
          <div>
            <label htmlFor="atlas-excluded" className="block text-xs font-medium text-slate-700 mb-1">
              Excluded companies
            </label>
            <input
              id="atlas-excluded"
              type="text"
              placeholder="comma-separated"
              value={excludedInput}
              onChange={(e) => setExcludedInput(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-3 py-1.5 text-sm"
            />
          </div>
          <div className="flex items-center gap-4 pt-4">
            <label className="inline-flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={remoteOnly}
                onChange={(e) => setRemoteOnly(e.target.checked)}
              />
              Remote only
            </label>
            <label className="inline-flex items-center gap-2 text-xs text-slate-700">
              <input
                type="checkbox"
                checked={visaReq}
                onChange={(e) => setVisaReq(e.target.checked)}
              />
              Needs visa sponsorship
            </label>
          </div>
        </div>

        <button
          type="submit"
          disabled={loading}
          className="min-h-10 px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
        >
          {loading ? "Loading Digest..." : "Save Preferences & Load Today's Digest"}
        </button>
      </form>

      {msg ? <p className="text-sm text-slate-600">{msg}</p> : null}

      {items.length > 0 ? (
        <ul className="space-y-4">
          {items.map((item) => (
            <li
              key={item.jobPostingId}
              className="border border-slate-200 rounded-lg p-4 space-y-2"
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <div>
                  <span className="inline-block text-xs font-bold px-2 py-0.5 rounded bg-blue-100 text-blue-900 mr-2">
                    {item.score}/100
                  </span>
                  <span className="font-semibold text-slate-900">{item.title}</span>
                  <span className="text-slate-600 text-sm">
                    {" "}
                    — {item.company} ({item.location || "Remote"})
                  </span>
                  {item.compRange ? (
                    <span className="ml-2 text-xs text-emerald-700 font-medium">
                      {item.compRange}
                    </span>
                  ) : null}
                  {item.isLowConfidence ? (
                    <span className="ml-2 text-xs px-2 py-0.5 rounded bg-amber-100 text-amber-900">
                      Low-confidence listing
                    </span>
                  ) : null}
                </div>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() =>
                      onSelectForTailoring({
                        title: item.title,
                        company: item.company,
                        descriptionText: `${item.title} at ${item.company}. ${item.whyItMatches} Key gaps: ${item.gaps.join(", ")}`,
                      })
                    }
                    className="px-3 py-1 rounded bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 cursor-pointer"
                  >
                    Tailor CV to this role
                  </button>
                </div>
              </div>
              <p className="text-xs text-slate-700">{item.whyItMatches}</p>
              {item.gaps.length > 0 ? (
                <p className="text-xs text-amber-800">
                  Gaps: {item.gaps.join(", ")}
                </p>
              ) : null}
              <div className="flex flex-wrap gap-3 pt-1 text-xs">
                <button
                  type="button"
                  onClick={() => sendFeedback(item.jobPostingId, "saved")}
                  className="text-slate-600 hover:text-slate-900 underline cursor-pointer"
                >
                  Save
                </button>
                <button
                  type="button"
                  onClick={() => sendFeedback(item.jobPostingId, "applied")}
                  className="text-emerald-700 hover:text-emerald-900 underline cursor-pointer"
                >
                  Mark Applied
                </button>
                <button
                  type="button"
                  onClick={() => sendFeedback(item.jobPostingId, "dismissed")}
                  className="text-slate-500 hover:text-slate-800 underline cursor-pointer"
                >
                  Dismiss
                </button>
                <button
                  type="button"
                  onClick={() => sendFeedback(item.jobPostingId, "not_relevant")}
                  className="text-red-700 hover:text-red-900 underline cursor-pointer"
                >
                  Not relevant
                </button>
              </div>
            </li>
          ))}
        </ul>
      ) : null}

      <PaywallModal
        open={paywallReason !== null}
        reason={paywallReason ?? ""}
        onClose={() => setPaywallReason(null)}
      />
    </section>
  );
}
