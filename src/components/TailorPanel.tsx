"use client";

import { useState } from "react";
import { JobMatchResult } from "@/lib/ats/job-match";
import { CanonicalCV, TemplateId } from "@/lib/cv/schema";
import { MissingMetricItem } from "@/lib/tailor/engine";
import { PaywallModal } from "./PaywallModal";

interface TailorPanelProps {
  cvId: string | null;
  templateId: TemplateId;
  prefill?: { title: string; company: string; descriptionText: string } | null;
}

export function TailorPanel({ cvId, templateId, prefill }: TailorPanelProps) {
  const [jobTitle, setJobTitle] = useState(prefill?.title ?? "");
  const [company, setCompany] = useState(prefill?.company ?? "");
  const [descriptionText, setDescriptionText] = useState(
    prefill?.descriptionText ?? ""
  );
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState("");

  const [runId, setRunId] = useState<string | null>(null);
  const [match, setMatch] = useState<JobMatchResult | null>(null);
  const [tailoredCv, setTailoredCv] = useState<CanonicalCV | null>(null);
  const [missingMetrics, setMissingMetrics] = useState<MissingMetricItem[]>([]);
  const [metricDrafts, setMetricDrafts] = useState<Record<string, string>>({});
  const [coverLetterMd, setCoverLetterMd] = useState("");
  const [copied, setCopied] = useState(false);
  const [paywallReason, setPaywallReason] = useState<string | null>(null);

  async function handleTailor(e: React.FormEvent) {
    e.preventDefault();
    if (!cvId) {
      setError("Upload or save a CV first.");
      return;
    }
    setLoading(true);
    setError("");
    try {
      const res = await fetch("/api/tailor", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          cvId,
          title: jobTitle,
          company,
          descriptionText,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        if (res.status === 402) {
          setPaywallReason(data.error ?? "Upgrade required to tailor your CV.");
          return;
        }
        setError(data.error ?? "Tailoring failed.");
        return;
      }
      setRunId(data.tailoringRunId);
      setMatch(data.match);
      setTailoredCv(data.tailoredCv);
      setMissingMetrics(data.missingMetrics ?? []);
      setCoverLetterMd(data.coverLetterMd ?? "");
    } catch {
      setError("Network error while tailoring CV.");
    } finally {
      setLoading(false);
    }
  }

  async function handleFillMetric(metricId: string) {
    const value = metricDrafts[metricId]?.trim();
    if (!runId || !value) return;
    setError("");
    const res = await fetch(`/api/tailor/${runId}/metrics`, {
      method: "PATCH",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ metricId, value }),
    });
    const data = await res.json();
    if (!res.ok) {
      setError(data.error ?? "Could not save metric.");
      return;
    }
    setTailoredCv(data.tailoredCv);
    setMissingMetrics(data.missingMetrics ?? []);
  }

  async function handleExportTailored(format: "pdf" | "docx") {
    if (!runId) return;
    const res = await fetch(`/api/tailor/${runId}/export`, {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ format, templateId }),
    });
    if (!res.ok) {
      setError("Failed to export tailored CV.");
      return;
    }
    const blob = await res.blob();
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = `curricumax-tailored-cv.${format}`;
    document.body.appendChild(a);
    a.click();
    a.remove();
    URL.revokeObjectURL(url);
  }

  return (
    <section
      aria-labelledby="tailor-heading"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-6"
    >
      <div className="border-b border-slate-200 pb-4">
        <h2 id="tailor-heading" className="text-lg font-semibold text-slate-900">
          4. Tailor CV & Cover Letter to a Job Posting
        </h2>
        <p className="text-sm text-slate-600 mt-1">
          Paste a job description. We compute your deterministic match score,
          rewrite bullets honestly (flagging missing numbers with{" "}
          <code>[ADD METRIC]</code>), and draft a tailored cover letter.
        </p>
      </div>

      <form onSubmit={handleTailor} className="space-y-4">
        <div className="grid gap-3 sm:grid-cols-2">
          <div>
            <label htmlFor="jd-title" className="block text-xs font-medium text-slate-700 mb-1">
              Target role title
            </label>
            <input
              id="jd-title"
              name="title"
              type="text"
              value={jobTitle}
              onChange={(e) => setJobTitle(e.target.value)}
              placeholder="e.g. Senior Backend Engineer"
              className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm"
            />
          </div>
          <div>
            <label htmlFor="jd-company" className="block text-xs font-medium text-slate-700 mb-1">
              Company
            </label>
            <input
              id="jd-company"
              name="company"
              type="text"
              value={company}
              onChange={(e) => setCompany(e.target.value)}
              placeholder="e.g. Acme Cloud"
              className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm"
            />
          </div>
        </div>

        <div>
          <label htmlFor="jd-text" className="block text-xs font-medium text-slate-700 mb-1">
            Job posting description
          </label>
          <textarea
            id="jd-text"
            name="descriptionText"
            rows={5}
            required
            value={descriptionText}
            onChange={(e) => setDescriptionText(e.target.value)}
            placeholder="Paste the full job description here..."
            className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm"
          />
        </div>

        <button
          type="submit"
          disabled={loading || !cvId}
          className="min-h-11 px-5 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
        >
          {loading ? "Tailoring CV & Cover Letter..." : "Tailor CV & Generate Cover Letter"}
        </button>
      </form>

      {error ? (
        <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md p-3">
          {error}
        </p>
      ) : null}

      {match && tailoredCv ? (
        <div className="space-y-6 pt-4 border-t border-slate-200">
          <div className="flex flex-wrap items-center justify-between gap-4">
            <div>
              <p className="text-xs uppercase tracking-wide text-slate-500 font-semibold">
                Job Match Score
              </p>
              <p className="text-3xl font-bold text-slate-900">
                {match.matchScore} <span className="text-sm font-normal text-slate-500">/ 100</span>
              </p>
            </div>
            <div className="flex gap-2">
              <button
                type="button"
                onClick={() => handleExportTailored("pdf")}
                className="px-4 py-2 rounded-md bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 cursor-pointer"
              >
                Export Tailored PDF
              </button>
              <button
                type="button"
                onClick={() => handleExportTailored("docx")}
                className="px-4 py-2 rounded-md border border-slate-300 bg-white text-slate-900 text-sm font-medium hover:bg-slate-50 cursor-pointer"
              >
                Export Tailored DOCX
              </button>
            </div>
          </div>

          <div className="grid gap-4 sm:grid-cols-2 text-xs">
            <div className="border border-emerald-200 bg-emerald-50 rounded-lg p-3">
              <p className="font-semibold text-emerald-900 mb-1">
                Matched Keywords ({match.matchedKeywords.length})
              </p>
              <p className="text-emerald-800">
                {match.matchedKeywords.join(", ") || "None detected yet"}
              </p>
            </div>
            <div className="border border-amber-200 bg-amber-50 rounded-lg p-3">
              <p className="font-semibold text-amber-900 mb-1">
                Missing Keywords ({match.missingKeywords.length})
              </p>
              <p className="text-amber-800">
                {match.missingKeywords.join(", ") || "No critical gaps detected"}
              </p>
            </div>
          </div>

          {missingMetrics.length > 0 ? (
            <div className="border border-blue-200 bg-blue-50 rounded-lg p-4 space-y-3">
              <h3 className="text-sm font-semibold text-blue-950">
                Missing Metrics Detected ({missingMetrics.length}) — Add Real Numbers
              </h3>
              {missingMetrics.map((m) => (
                <div key={m.id} className="bg-white border border-blue-200 rounded-md p-3 space-y-2">
                  <p className="text-xs font-medium text-slate-900">{m.question}</p>
                  <div className="flex gap-2">
                    <input
                      type="text"
                      aria-label={m.question}
                      placeholder="e.g. reduced latency by 35%"
                      value={metricDrafts[m.id] ?? ""}
                      onChange={(e) =>
                        setMetricDrafts({ ...metricDrafts, [m.id]: e.target.value })
                      }
                      className="flex-1 border border-slate-300 rounded px-2.5 py-1.5 text-xs"
                    />
                    <button
                      type="button"
                      onClick={() => handleFillMetric(m.id)}
                      className="px-3 py-1.5 rounded bg-blue-600 text-white text-xs font-medium hover:bg-blue-700 cursor-pointer"
                    >
                      Save Metric
                    </button>
                  </div>
                </div>
              ))}
            </div>
          ) : null}

          <div className="space-y-3">
            <h3 className="text-sm font-semibold text-slate-900">
              Tailored Experience Preview
            </h3>
            {tailoredCv.experience.map((exp) => (
              <div key={exp.id} className="border border-slate-200 rounded-lg p-3 text-sm">
                <p className="font-semibold text-slate-900">
                  {exp.role} {exp.company ? `— ${exp.company}` : ""}
                </p>
                <ul className="mt-1.5 space-y-1 text-xs text-slate-700 list-disc pl-4">
                  {exp.bullets.map((b, i) => (
                    <li key={i}>{b}</li>
                  ))}
                </ul>
              </div>
            ))}
          </div>

          <div className="space-y-2">
            <div className="flex items-center justify-between">
              <label htmlFor="cover-letter-md" className="text-sm font-semibold text-slate-900">
                Tailored Cover Letter
              </label>
              <button
                type="button"
                onClick={() => {
                  navigator.clipboard.writeText(coverLetterMd);
                  setCopied(true);
                  setTimeout(() => setCopied(false), 2000);
                }}
                className="text-xs font-medium text-blue-700 hover:text-blue-900 underline cursor-pointer"
              >
                {copied ? "Copied!" : "Copy text"}
              </button>
            </div>
            <textarea
              id="cover-letter-md"
              rows={8}
              value={coverLetterMd}
              onChange={(e) => setCoverLetterMd(e.target.value)}
              className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm"
            />
          </div>
        </div>
      ) : null}

      <PaywallModal
        open={paywallReason !== null}
        reason={paywallReason ?? ""}
        onClose={() => setPaywallReason(null)}
      />
    </section>
  );
}
