"use client";

import { useRef, useState } from "react";
import { AtsScoreResult } from "@/lib/ats/rubric";
import {
  CanonicalCV,
  createEmptyCV,
  ParseWarning,
  TemplateId,
} from "@/lib/cv/schema";
import { ATS_TEMPLATES } from "@/lib/export/templates";
import { QualitativeFeedback } from "@/lib/llm/types";
import { createSupabaseBrowserClient } from "@/lib/supabase/client";
import { AtlasPanel } from "./AtlasPanel";
import { InterviewNegotiationPanel } from "./InterviewNegotiationPanel";
import { PaywallModal } from "./PaywallModal";
import { TailorPanel } from "./TailorPanel";

interface CvWorkspaceProps {
  userEmail: string;
  initialCvId: string | null;
  initialCv: CanonicalCV | null;
  initialWarnings: ParseWarning[];
  initialTemplateId: TemplateId;
  initialAts: AtsScoreResult | null;
  initialFeedback: QualitativeFeedback | null;
}

export function CvWorkspace({
  userEmail,
  initialCvId,
  initialCv,
  initialWarnings,
  initialTemplateId,
  initialAts,
  initialFeedback,
}: CvWorkspaceProps) {
  const [cvId, setCvId] = useState<string | null>(initialCvId);
  const [cv, setCv] = useState<CanonicalCV>(initialCv ?? createEmptyCV());
  const [warnings, setWarnings] = useState<ParseWarning[]>(initialWarnings);
  const [templateId, setTemplateId] = useState<TemplateId>(initialTemplateId);
  const [ats, setAts] = useState<AtsScoreResult | null>(initialAts);
  const [feedback, setFeedback] = useState<QualitativeFeedback | null>(
    initialFeedback
  );
  const [skillsInput, setSkillsInput] = useState<string>(
    (initialCv?.skills ?? []).join(", ")
  );

  const [uploading, setUploading] = useState(false);
  const [saving, setSaving] = useState(false);
  const [exporting, setExporting] = useState<"pdf" | "docx" | null>(null);
  const [statusMsg, setStatusMsg] = useState<string>("");
  const [errorMsg, setErrorMsg] = useState<string>("");
  const [paywallReason, setPaywallReason] = useState<string | null>(null);
  const [tailorPrefill, setTailorPrefill] = useState<{
    title: string;
    company: string;
    descriptionText: string;
  } | null>(null);

  const deleteDialogRef = useRef<HTMLDialogElement>(null);

  async function handleFileUpload(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0];
    if (!file) return;

    setUploading(true);
    setErrorMsg("");
    setStatusMsg("Uploading and analyzing your CV...");

    try {
      const formData = new FormData();
      formData.append("file", file);

      const res = await fetch("/api/cv/upload", {
        method: "POST",
        body: formData,
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? "Upload failed.");
        setStatusMsg("");
        return;
      }

      setCvId(data.cv.id);
      setCv(data.cv.parsed_json);
      setSkillsInput((data.cv.parsed_json.skills ?? []).join(", "));
      setWarnings(data.cv.parse_warnings ?? []);
      setTemplateId(data.cv.template_id ?? "classic-ats");
      setAts(data.ats);
      setFeedback(data.qualitativeFeedback ?? null);
      setStatusMsg(
        data.degradedToManual
          ? "File could not be parsed cleanly. Switched to manual entry mode."
          : "CV parsed and ATS score updated."
      );
    } catch {
      setErrorMsg("Network error while uploading CV.");
      setStatusMsg("");
    } finally {
      setUploading(false);
      e.target.value = "";
    }
  }

  async function handleSaveCv(e: React.FormEvent) {
    e.preventDefault();
    if (!cvId) {
      setErrorMsg("Please upload a CV first (or start by uploading a blank/sample file).");
      return;
    }

    setSaving(true);
    setErrorMsg("");
    setStatusMsg("Saving changes and recalculating ATS score...");

    const updatedSkills = skillsInput
      .split(",")
      .map((s) => s.trim())
      .filter(Boolean);
    const payloadCv: CanonicalCV = { ...cv, skills: updatedSkills };

    try {
      const res = await fetch(`/api/cv/${cvId}`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          template_id: templateId,
          parsed_json: payloadCv,
        }),
      });
      const data = await res.json();
      if (!res.ok) {
        setErrorMsg(data.error ?? "Failed to save CV.");
        setStatusMsg("");
        return;
      }
      setCv(data.cv.parsed_json);
      setAts(data.ats);
      setStatusMsg("Changes saved and ATS score updated.");
    } catch {
      setErrorMsg("Network error while saving CV.");
      setStatusMsg("");
    } finally {
      setSaving(false);
    }
  }

  async function handleExport(format: "pdf" | "docx") {
    if (!cvId) {
      setErrorMsg("Save or upload a CV before exporting.");
      return;
    }
    setExporting(format);
    setErrorMsg("");
    setStatusMsg(`Generating ATS-safe ${format.toUpperCase()}...`);

    try {
      const res = await fetch(`/api/cv/${cvId}/export`, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ format, templateId }),
      });
      if (!res.ok) {
        const data = await res.json().catch(() => ({}));
        if (res.status === 402) {
          setPaywallReason(data.error ?? "Upgrade required to export.");
          setStatusMsg("");
          return;
        }
        setErrorMsg(data.error ?? "Export failed.");
        setStatusMsg("");
        return;
      }

      const blob = await res.blob();
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = `curricumax-cv.${format}`;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
      setStatusMsg(`${format.toUpperCase()} downloaded.`);
    } catch {
      setErrorMsg("Failed to export file.");
      setStatusMsg("");
    } finally {
      setExporting(null);
    }
  }

  async function handleSignOut() {
    const supabase = createSupabaseBrowserClient();
    await supabase.auth.signOut();
    window.location.href = "/";
  }

  async function handleDeleteAccount() {
    const res = await fetch("/api/account/delete", { method: "DELETE" });
    if (res.ok) {
      window.location.href = "/";
    } else {
      setErrorMsg("Could not delete account. Please try again.");
      deleteDialogRef.current?.close();
    }
  }

  return (
    <div className="min-h-screen flex flex-col">
      <header className="border-b border-slate-200 bg-white">
        <div className="max-w-6xl mx-auto px-6 py-4 flex flex-wrap items-center justify-between gap-4">
          <div className="flex items-center gap-3">
            <span className="font-semibold text-lg text-slate-900">
              Curricumax
            </span>
            <span className="text-xs px-2 py-0.5 rounded bg-slate-100 text-slate-600">
              {userEmail}
            </span>
          </div>
          <div className="flex items-center gap-3">
            <a
              href="/pricing"
              className="text-xs font-medium text-blue-700 hover:text-blue-900 underline"
            >
              Plans & Billing
            </a>
            <a
              href="/api/account/export"
              className="text-xs font-medium text-slate-600 hover:text-slate-900 underline"
            >
              Export my data
            </a>
            <button
              type="button"
              onClick={() => deleteDialogRef.current?.showModal()}
              className="text-xs font-medium text-red-700 hover:text-red-900 underline cursor-pointer"
            >
              Delete account
            </button>
            <button
              type="button"
              onClick={handleSignOut}
              className="px-3 py-1.5 text-sm rounded-md border border-slate-300 bg-white hover:bg-slate-50 cursor-pointer"
            >
              Sign out
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1 max-w-6xl w-full mx-auto px-6 py-8 space-y-6">
        <section
          aria-labelledby="upload-heading"
          className="bg-white border border-slate-200 rounded-xl p-6 flex flex-col md:flex-row md:items-center justify-between gap-4"
        >
          <div>
            <h1 id="upload-heading" className="text-xl font-semibold text-slate-900">
              1. Upload your CV (PDF or DOCX, max 5 MB)
            </h1>
            <p className="text-sm text-slate-600 mt-1">
              We extract your structure, run a deterministic ATS audit, and show
              exact fixes before any paywall.
            </p>
          </div>
          <div>
            <label
              htmlFor="cv-upload-input"
              className="inline-flex items-center justify-center min-h-11 px-5 py-2.5 rounded-lg bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 cursor-pointer"
            >
              {uploading ? "Analyzing..." : cvId ? "Upload New CV" : "Upload CV"}
            </label>
            <input
              id="cv-upload-input"
              name="file"
              type="file"
              accept=".pdf,.docx,application/pdf,application/vnd.openxmlformats-officedocument.wordprocessingml.document"
              onChange={handleFileUpload}
              disabled={uploading}
              className="sr-only"
            />
          </div>
        </section>

        <div aria-live="polite" className="min-h-5">
          {statusMsg ? (
            <p className="text-sm text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-lg px-4 py-2.5">
              {statusMsg}
            </p>
          ) : null}
          {errorMsg ? (
            <p
              role="alert"
              className="text-sm text-red-800 bg-red-50 border border-red-200 rounded-lg px-4 py-2.5"
            >
              {errorMsg}
            </p>
          ) : null}
        </div>

        {warnings.length > 0 ? (
          <section
            aria-label="Parsing warnings"
            className="space-y-2"
          >
            {warnings.map((w, i) => (
              <div
                key={`${w.code}-${i}`}
                className="rounded-lg border border-amber-300 bg-amber-50 p-4 text-sm text-amber-950"
              >
                <p className="font-semibold">{w.message}</p>
                <p className="text-amber-800 mt-1">Fix: {w.action}</p>
              </div>
            ))}
          </section>
        ) : null}

        <div className="grid gap-8 lg:grid-cols-12 items-start">
          {/* Left: Explainable ATS Score */}
          <aside className="lg:col-span-5 space-y-6 bg-white border border-slate-200 rounded-xl p-6">
            <div className="flex items-baseline justify-between border-b border-slate-200 pb-4">
              <div>
                <h2 className="text-lg font-semibold text-slate-900">
                  2. Explainable ATS Score
                </h2>
                <p className="text-xs text-slate-500">
                  Rubric {ats?.rubricVersion ?? "v1.0"} · Deterministic & reproducible
                </p>
              </div>
              <div className="text-right">
                <span className="text-3xl font-bold text-slate-900">
                  {ats ? ats.totalScore : "—"}
                </span>
                <span className="text-sm text-slate-500"> / 100</span>
              </div>
            </div>

            {ats ? (
              <div className="space-y-4">
                {ats.subscores.map((sub) => (
                  <div
                    key={sub.key}
                    className="border border-slate-200 rounded-lg p-3.5 space-y-2"
                  >
                    <div className="flex items-center justify-between">
                      <span className="font-medium text-sm text-slate-900">
                        {sub.label}
                      </span>
                      <span className="text-sm font-semibold text-slate-800">
                        {sub.score} / {sub.maxScore}
                      </span>
                    </div>
                    <ul className="text-xs text-slate-700 space-y-1">
                      {sub.reasons.map((r, idx) => (
                        <li key={idx}>• Why: {r}</li>
                      ))}
                    </ul>
                    {sub.fixes.length > 0 ? (
                      <ul className="text-xs text-blue-800 bg-blue-50 rounded p-2 space-y-1">
                        {sub.fixes.map((f, idx) => (
                          <li key={idx}>How to fix: {f}</li>
                        ))}
                      </ul>
                    ) : null}
                  </div>
                ))}

                {feedback ? (
                  <div className="border-t border-slate-200 pt-4 space-y-2">
                    <h3 className="text-sm font-semibold text-slate-900">
                      Recruiter Notes
                    </h3>
                    <p className="text-xs text-slate-700">
                      {feedback.summary_critique}
                    </p>
                  </div>
                ) : null}
              </div>
            ) : (
              <p className="text-sm text-slate-600">
                Upload a CV to see your 5-part ATS score breakdown and exact fixes.
              </p>
            )}
          </aside>

          {/* Right: Form-based CV Editor & Export */}
          <section
            aria-labelledby="editor-heading"
            className="lg:col-span-7 bg-white border border-slate-200 rounded-xl p-6 space-y-6"
          >
            <div className="flex flex-wrap items-center justify-between gap-4 border-b border-slate-200 pb-4">
              <h2 id="editor-heading" className="text-lg font-semibold text-slate-900">
                3. Edit & Export ATS-Safe CV
              </h2>
              <div className="flex flex-wrap items-center gap-2">
                <label htmlFor="template-select" className="text-xs font-medium text-slate-700">
                  Template:
                </label>
                <select
                  id="template-select"
                  value={templateId}
                  onChange={(e) => setTemplateId(e.target.value as TemplateId)}
                  className="text-sm border border-slate-300 rounded-md px-2.5 py-1.5 bg-white"
                >
                  {Object.values(ATS_TEMPLATES).map((tpl) => (
                    <option key={tpl.id} value={tpl.id}>
                      {tpl.name}
                    </option>
                  ))}
                </select>
                <button
                  type="button"
                  onClick={() => handleExport("pdf")}
                  disabled={exporting !== null || !cvId}
                  className="px-3.5 py-1.5 rounded-md bg-slate-900 text-white text-sm font-medium hover:bg-slate-800 disabled:opacity-50 cursor-pointer"
                >
                  {exporting === "pdf" ? "Exporting..." : "Export PDF"}
                </button>
                <button
                  type="button"
                  onClick={() => handleExport("docx")}
                  disabled={exporting !== null || !cvId}
                  className="px-3.5 py-1.5 rounded-md border border-slate-300 bg-white text-slate-900 text-sm font-medium hover:bg-slate-50 disabled:opacity-50 cursor-pointer"
                >
                  {exporting === "docx" ? "Exporting..." : "Export DOCX"}
                </button>
              </div>
            </div>

            <form onSubmit={handleSaveCv} className="space-y-6">
              <fieldset className="space-y-3">
                <legend className="text-sm font-semibold text-slate-900">
                  Contact Information
                </legend>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div>
                    <label htmlFor="fullName" className="block text-xs font-medium text-slate-700 mb-1">
                      Full name
                    </label>
                    <input
                      id="fullName"
                      name="fullName"
                      type="text"
                      value={cv.contact.fullName}
                      onChange={(e) =>
                        setCv({ ...cv, contact: { ...cv.contact, fullName: e.target.value } })
                      }
                      className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="email" className="block text-xs font-medium text-slate-700 mb-1">
                      Email
                    </label>
                    <input
                      id="email"
                      name="email"
                      type="email"
                      value={cv.contact.email}
                      onChange={(e) =>
                        setCv({ ...cv, contact: { ...cv.contact, email: e.target.value } })
                      }
                      className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="phone" className="block text-xs font-medium text-slate-700 mb-1">
                      Phone
                    </label>
                    <input
                      id="phone"
                      name="phone"
                      type="text"
                      value={cv.contact.phone}
                      onChange={(e) =>
                        setCv({ ...cv, contact: { ...cv.contact, phone: e.target.value } })
                      }
                      className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="location" className="block text-xs font-medium text-slate-700 mb-1">
                      Location
                    </label>
                    <input
                      id="location"
                      name="location"
                      type="text"
                      value={cv.contact.location}
                      onChange={(e) =>
                        setCv({ ...cv, contact: { ...cv.contact, location: e.target.value } })
                      }
                      className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="linkedin" className="block text-xs font-medium text-slate-700 mb-1">
                      LinkedIn URL
                    </label>
                    <input
                      id="linkedin"
                      name="linkedin"
                      type="text"
                      value={cv.contact.linkedin}
                      onChange={(e) =>
                        setCv({ ...cv, contact: { ...cv.contact, linkedin: e.target.value } })
                      }
                      className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm"
                    />
                  </div>
                  <div>
                    <label htmlFor="github" className="block text-xs font-medium text-slate-700 mb-1">
                      GitHub / Portfolio URL
                    </label>
                    <input
                      id="github"
                      name="github"
                      type="text"
                      value={cv.contact.github}
                      onChange={(e) =>
                        setCv({ ...cv, contact: { ...cv.contact, github: e.target.value } })
                      }
                      className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm"
                    />
                  </div>
                </div>
              </fieldset>

              <div>
                <label htmlFor="summary" className="block text-sm font-semibold text-slate-900 mb-1">
                  Professional Summary
                </label>
                <textarea
                  id="summary"
                  name="summary"
                  rows={3}
                  value={cv.summary}
                  onChange={(e) => setCv({ ...cv, summary: e.target.value })}
                  className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm"
                />
              </div>

              <fieldset className="space-y-3">
                <div className="flex items-center justify-between">
                  <legend className="text-sm font-semibold text-slate-900">
                    Experience
                  </legend>
                  <button
                    type="button"
                    onClick={() =>
                      setCv({
                        ...cv,
                        experience: [
                          ...cv.experience,
                          {
                            id: `exp-${Date.now()}`,
                            company: "",
                            role: "",
                            location: "",
                            startDate: "",
                            endDate: "",
                            current: false,
                            bullets: [""],
                          },
                        ],
                      })
                    }
                    className="text-xs font-medium text-blue-700 hover:text-blue-900 underline cursor-pointer"
                  >
                    + Add role
                  </button>
                </div>

                {cv.experience.map((exp, idx) => (
                  <div
                    key={exp.id}
                    className="border border-slate-200 rounded-lg p-4 space-y-3 bg-slate-50"
                  >
                    <div className="grid gap-2 sm:grid-cols-2">
                      <div>
                        <label htmlFor={`role-${exp.id}`} className="block text-xs font-medium text-slate-700 mb-1">
                          Role title
                        </label>
                        <input
                          id={`role-${exp.id}`}
                          type="text"
                          value={exp.role}
                          onChange={(e) => {
                            const next = [...cv.experience];
                            next[idx] = { ...exp, role: e.target.value };
                            setCv({ ...cv, experience: next });
                          }}
                          className="w-full border border-slate-300 rounded-md px-2.5 py-1.5 text-sm bg-white"
                        />
                      </div>
                      <div>
                        <label htmlFor={`company-${exp.id}`} className="block text-xs font-medium text-slate-700 mb-1">
                          Company
                        </label>
                        <input
                          id={`company-${exp.id}`}
                          type="text"
                          value={exp.company}
                          onChange={(e) => {
                            const next = [...cv.experience];
                            next[idx] = { ...exp, company: e.target.value };
                            setCv({ ...cv, experience: next });
                          }}
                          className="w-full border border-slate-300 rounded-md px-2.5 py-1.5 text-sm bg-white"
                        />
                      </div>
                      <div>
                        <label htmlFor={`start-${exp.id}`} className="block text-xs font-medium text-slate-700 mb-1">
                          Start date
                        </label>
                        <input
                          id={`start-${exp.id}`}
                          type="text"
                          value={exp.startDate}
                          onChange={(e) => {
                            const next = [...cv.experience];
                            next[idx] = { ...exp, startDate: e.target.value };
                            setCv({ ...cv, experience: next });
                          }}
                          className="w-full border border-slate-300 rounded-md px-2.5 py-1.5 text-sm bg-white"
                        />
                      </div>
                      <div>
                        <label htmlFor={`end-${exp.id}`} className="block text-xs font-medium text-slate-700 mb-1">
                          End date
                        </label>
                        <input
                          id={`end-${exp.id}`}
                          type="text"
                          value={exp.endDate}
                          onChange={(e) => {
                            const next = [...cv.experience];
                            next[idx] = { ...exp, endDate: e.target.value };
                            setCv({ ...cv, experience: next });
                          }}
                          className="w-full border border-slate-300 rounded-md px-2.5 py-1.5 text-sm bg-white"
                        />
                      </div>
                    </div>

                    <div>
                      <label htmlFor={`bullets-${exp.id}`} className="block text-xs font-medium text-slate-700 mb-1">
                        Achievement bullets (one per line)
                      </label>
                      <textarea
                        id={`bullets-${exp.id}`}
                        rows={4}
                        value={exp.bullets.join("\n")}
                        onChange={(e) => {
                          const next = [...cv.experience];
                          next[idx] = {
                            ...exp,
                            bullets: e.target.value.split("\n"),
                          };
                          setCv({ ...cv, experience: next });
                        }}
                        className="w-full border border-slate-300 rounded-md px-2.5 py-1.5 text-sm bg-white"
                      />
                    </div>
                  </div>
                ))}
              </fieldset>

              <div>
                <label htmlFor="skills" className="block text-sm font-semibold text-slate-900 mb-1">
                  Skills (comma-separated)
                </label>
                <input
                  id="skills"
                  name="skills"
                  type="text"
                  value={skillsInput}
                  onChange={(e) => setSkillsInput(e.target.value)}
                  className="w-full border border-slate-300 rounded-md px-3 py-2 text-sm"
                />
              </div>

              <div className="pt-2 flex justify-end">
                <button
                  type="submit"
                  disabled={saving || !cvId}
                  className="min-h-11 px-6 py-2.5 rounded-lg bg-blue-600 text-white text-sm font-medium hover:bg-blue-700 disabled:opacity-50 cursor-pointer"
                >
                  {saving ? "Saving & Re-scoring..." : "Save & Recalculate Score"}
                </button>
              </div>
            </form>
          </section>
        </div>

        <TailorPanel
          key={tailorPrefill ? `${tailorPrefill.company}-${tailorPrefill.title}` : "default"}
          cvId={cvId}
          templateId={templateId}
          prefill={tailorPrefill}
        />

        <AtlasPanel
          onSelectForTailoring={(role) => {
            setTailorPrefill(role);
            document.getElementById("tailor-heading")?.scrollIntoView({ behavior: "smooth" });
          }}
        />

        <InterviewNegotiationPanel cvId={cvId} />
      </main>

      <PaywallModal
        open={paywallReason !== null}
        reason={paywallReason ?? ""}
        onClose={() => setPaywallReason(null)}
      />

      <dialog
        ref={deleteDialogRef}
        aria-labelledby="delete-dialog-title"
        className="rounded-xl border border-slate-200 p-6 max-w-md shadow-xl backdrop:bg-slate-900/40 m-auto"
      >
        <h2 id="delete-dialog-title" className="text-lg font-semibold text-slate-900">
          Delete account and all CV data?
        </h2>
        <p className="text-sm text-slate-600 mt-2">
          This permanently deletes your profile, uploaded files, parsed CVs, and
          ATS scores. This action cannot be undone.
        </p>
        <div className="mt-5 flex justify-end gap-3">
          <button
            type="button"
            onClick={() => deleteDialogRef.current?.close()}
            className="px-4 py-2 text-sm rounded-md border border-slate-300 bg-white hover:bg-slate-50 cursor-pointer"
          >
            Cancel
          </button>
          <button
            type="button"
            onClick={handleDeleteAccount}
            className="px-4 py-2 text-sm rounded-md bg-red-600 text-white hover:bg-red-700 cursor-pointer"
          >
            Permanently Delete
          </button>
        </div>
      </dialog>
    </div>
  );
}
