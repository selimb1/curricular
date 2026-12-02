"use client";

import { useState } from "react";
import { InterviewPrepPackage, MockFeedback, RoleLevel } from "@/lib/interview/prep";
import { OfferAnalysisResult } from "@/lib/negotiation/analyzer";
import { PaywallModal } from "./PaywallModal";

export function InterviewNegotiationPanel({ cvId }: { cvId: string | null }) {
  const [roleTitle, setRoleTitle] = useState("Senior Software Engineer");
  const [company, setCompany] = useState("");
  const [level, setLevel] = useState<RoleLevel>("senior");
  const [prep, setPrep] = useState<InterviewPrepPackage | null>(null);

  const [mockAnswer, setMockAnswer] = useState("");
  const [mockFeedback, setMockFeedback] = useState<MockFeedback | null>(null);

  const [offerCompany, setOfferCompany] = useState("");
  const [offerRole, setOfferRole] = useState("");
  const [baseSalary, setBaseSalary] = useState("");
  const [equityAnnual, setEquityAnnual] = useState("");
  const [bonusAnnual, setBonusAnnual] = useState("");
  const [analysis, setAnalysis] = useState<OfferAnalysisResult | null>(null);

  const [mcpToken, setMcpToken] = useState<string | null>(null);
  const [paywallReason, setPaywallReason] = useState<string | null>(null);
  const [error, setError] = useState("");

  async function handleGeneratePrep(e: React.FormEvent) {
    e.preventDefault();
    if (!cvId) return setError("Upload a CV first.");
    setError("");
    const res = await fetch("/api/interview/prep", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ cvId, roleTitle, company, level }),
    });
    const data = await res.json();
    if (res.status === 402) return setPaywallReason(data.error);
    if (!res.ok) return setError(data.error ?? "Failed to generate prep.");
    setPrep(data.prep);
  }

  async function handleMockSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!prep) return;
    const res = await fetch("/api/interview/mock", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        question: prep.behavioralQuestions[0],
        answer: mockAnswer,
      }),
    });
    const data = await res.json();
    if (res.ok) setMockFeedback(data.feedback);
  }

  async function handleAnalyzeOffer(e: React.FormEvent) {
    e.preventDefault();
    setError("");
    const res = await fetch("/api/negotiation/analyze", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        company: offerCompany,
        roleTitle: offerRole,
        baseSalary: Number(baseSalary),
        equityAnnual: Number(equityAnnual || 0),
        bonusAnnual: Number(bonusAnnual || 0),
      }),
    });
    const data = await res.json();
    if (res.status === 402) return setPaywallReason(data.error);
    if (!res.ok) return setError(data.error ?? "Failed to analyze offer.");
    setAnalysis(data.analysis);
  }

  async function handleCreateMcpToken() {
    const res = await fetch("/api/mcp/oauth/token", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({
        clientName: "curricumax-web",
        scopes: ["cv:read", "atlas:read", "tailor:write", "interview:write", "negotiation:write"],
      }),
    });
    const data = await res.json();
    if (res.ok) setMcpToken(data.access_token);
  }

  return (
    <section
      aria-labelledby="phase5-heading"
      className="bg-white border border-slate-200 rounded-xl p-6 space-y-8"
    >
      <div className="border-b border-slate-200 pb-4 flex flex-wrap items-center justify-between gap-4">
        <div>
          <h2 id="phase5-heading" className="text-lg font-semibold text-slate-900">
            6. Interview Prep, Negotiation & MCP Access
          </h2>
          <p className="text-sm text-slate-600 mt-1">
            Grounded STAR stories, coding/system design practice, offer
            negotiation, and OAuth tokens for ChatGPT, Claude, and Codex.
          </p>
        </div>
        <button
          type="button"
          onClick={handleCreateMcpToken}
          className="px-4 py-2 rounded-lg border border-slate-300 bg-white text-sm font-medium hover:bg-slate-50 cursor-pointer"
        >
          Generate MCP Bearer Token
        </button>
      </div>

      {mcpToken ? (
        <div className="bg-slate-50 border border-slate-200 rounded-lg p-3 text-xs space-y-1">
          <p className="font-semibold text-slate-900">
            MCP Token (copy now — shown once):
          </p>
          <code className="block break-all text-slate-800">{mcpToken}</code>
        </div>
      ) : null}

      {error ? (
        <p role="alert" className="text-sm text-red-700 bg-red-50 border border-red-200 rounded-md p-3">
          {error}
        </p>
      ) : null}

      <div className="grid gap-8 lg:grid-cols-2">
        {/* Interview Prep */}
        <div className="space-y-4">
          <h3 className="text-base font-semibold text-slate-900">
            Interview Prep (Grounded STAR + Coding + System Design)
          </h3>
          <form onSubmit={handleGeneratePrep} className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-3">
              <input
                aria-label="Interview role title"
                type="text"
                value={roleTitle}
                onChange={(e) => setRoleTitle(e.target.value)}
                placeholder="Role title"
                className="border border-slate-300 rounded-md px-3 py-1.5 text-sm"
              />
              <input
                aria-label="Interview company"
                type="text"
                value={company}
                onChange={(e) => setCompany(e.target.value)}
                placeholder="Company"
                className="border border-slate-300 rounded-md px-3 py-1.5 text-sm"
              />
              <select
                aria-label="Role level"
                value={level}
                onChange={(e) => setLevel(e.target.value as RoleLevel)}
                className="border border-slate-300 rounded-md px-3 py-1.5 text-sm bg-white"
              >
                <option value="junior">Junior</option>
                <option value="mid">Mid</option>
                <option value="senior">Senior</option>
                <option value="staff">Staff+</option>
              </select>
            </div>
            <button
              type="submit"
              disabled={!cvId}
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
            >
              Generate Interview Prep
            </button>
          </form>

          {prep ? (
            <div className="space-y-3 text-xs border-t border-slate-200 pt-3">
              <p className="font-semibold text-slate-900">
                Grounded STAR Stories ({prep.starStories.length})
              </p>
              {prep.starStories.map((s) => (
                <div key={s.sourceExperienceId} className="border border-slate-200 rounded p-2.5 space-y-1">
                  <p className="font-semibold">{s.role} @ {s.company}</p>
                  <p>{s.situation}</p>
                  <p><strong>Action:</strong> {s.action}</p>
                  <p><strong>Result:</strong> {s.result}</p>
                </div>
              ))}
              <div className="border border-slate-200 rounded p-2.5">
                <p className="font-semibold">System Design: {prep.systemDesign.title}</p>
                <p className="text-slate-700 mt-1">{prep.systemDesign.prompt}</p>
              </div>
              <form onSubmit={handleMockSubmit} className="space-y-2 pt-2">
                <label htmlFor="mock-answer" className="block font-semibold text-slate-900">
                  Mock Practice: {prep.behavioralQuestions[0]}
                </label>
                <textarea
                  id="mock-answer"
                  rows={3}
                  value={mockAnswer}
                  onChange={(e) => setMockAnswer(e.target.value)}
                  placeholder="Practice your STAR answer here..."
                  className="w-full border border-slate-300 rounded p-2 text-xs"
                />
                <button
                  type="submit"
                  className="px-3 py-1.5 rounded bg-blue-600 text-white font-medium cursor-pointer"
                >
                  Get Mock Feedback
                </button>
              </form>
              {mockFeedback ? (
                <div className="bg-blue-50 border border-blue-200 rounded p-2.5 space-y-1">
                  <p className="font-semibold">
                    Clarity: {mockFeedback.clarityScore}/10 · Structure: {mockFeedback.structureScore}/10
                  </p>
                  {mockFeedback.improvements.map((imp, idx) => (
                    <p key={idx}>• {imp}</p>
                  ))}
                </div>
              ) : null}
            </div>
          ) : null}
        </div>

        {/* Negotiation */}
        <div className="space-y-4">
          <h3 className="text-base font-semibold text-slate-900">
            Offer Negotiation Analyzer
          </h3>
          <form onSubmit={handleAnalyzeOffer} className="space-y-3">
            <div className="grid gap-2 sm:grid-cols-2">
              <input
                aria-label="Offer company"
                type="text"
                required
                value={offerCompany}
                onChange={(e) => setOfferCompany(e.target.value)}
                placeholder="Company"
                className="border border-slate-300 rounded-md px-3 py-1.5 text-sm"
              />
              <input
                aria-label="Offer role"
                type="text"
                required
                value={offerRole}
                onChange={(e) => setOfferRole(e.target.value)}
                placeholder="Role title"
                className="border border-slate-300 rounded-md px-3 py-1.5 text-sm"
              />
              <input
                aria-label="Base salary"
                type="number"
                required
                value={baseSalary}
                onChange={(e) => setBaseSalary(e.target.value)}
                placeholder="Base salary (USD)"
                className="border border-slate-300 rounded-md px-3 py-1.5 text-sm"
              />
              <input
                aria-label="Annual equity"
                type="number"
                value={equityAnnual}
                onChange={(e) => setEquityAnnual(e.target.value)}
                placeholder="Annual equity (USD)"
                className="border border-slate-300 rounded-md px-3 py-1.5 text-sm"
              />
              <input
                aria-label="Annual bonus"
                type="number"
                value={bonusAnnual}
                onChange={(e) => setBonusAnnual(e.target.value)}
                placeholder="Annual bonus (USD)"
                className="border border-slate-300 rounded-md px-3 py-1.5 text-sm"
              />
            </div>
            <button
              type="submit"
              className="px-4 py-2 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 cursor-pointer"
            >
              Analyze Offer & Draft Counter
            </button>
          </form>

          {analysis ? (
            <div className="space-y-3 text-xs border-t border-slate-200 pt-3">
              <p className="text-amber-800 bg-amber-50 border border-amber-200 rounded p-2">
                {analysis.disclaimer}
              </p>
              <p className="font-semibold text-slate-900">
                Total Annual Comp: {analysis.currency} {analysis.totalAnnualComp.toLocaleString()}
              </p>
              <textarea
                readOnly
                rows={7}
                value={analysis.counterEmailDraft}
                className="w-full border border-slate-300 rounded p-2 text-xs bg-slate-50"
              />
            </div>
          ) : null}
        </div>
      </div>

      <PaywallModal
        open={paywallReason !== null}
        reason={paywallReason ?? ""}
        onClose={() => setPaywallReason(null)}
      />
    </section>
  );
}
