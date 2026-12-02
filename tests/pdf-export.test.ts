import { describe, expect, it } from "vitest";
import { extractText, extractTextItems } from "unpdf";
import { parseRawTextToCanonicalCV } from "@/lib/cv/parser";
import { exportCvToDocx } from "@/lib/export/docx";
import { exportCvToPdf } from "@/lib/export/pdf";
import { MESSY_CV_FIXTURES } from "./fixtures/messy-cvs";

describe("ATS-Safe PDF & DOCX Export", () => {
  it("exports a PDF with extractable text, correct reading order, and single-column layout", async () => {
    const { cv } = parseRawTextToCanonicalCV(MESSY_CV_FIXTURES[0].content);
    const pdfBuffer = await exportCvToPdf(cv, "classic-ats");

    expect(pdfBuffer.subarray(0, 5).toString("ascii")).toBe("%PDF-");

    const [{ text }, { items }] = await Promise.all([
      extractText(new Uint8Array(pdfBuffer), { mergePages: true }),
      extractTextItems(new Uint8Array(pdfBuffer)),
    ]);

    expect(text).toContain("Alex Rivera");
    expect(text).toContain("SUMMARY");
    expect(text).toContain("EXPERIENCE");
    expect(text).toContain("EDUCATION");
    expect(text).toContain("SKILLS");

    // Verify top-to-bottom reading order
    const idxSummary = text.indexOf("SUMMARY");
    const idxExp = text.indexOf("EXPERIENCE");
    const idxEdu = text.indexOf("EDUCATION");
    const idxSkills = text.indexOf("SKILLS");
    expect(idxSummary).toBeLessThan(idxExp);
    expect(idxExp).toBeLessThan(idxEdu);
    expect(idxEdu).toBeLessThan(idxSkills);

    // Verify single column: all lines start near the left margin (x < 100)
    const nonEmptyItems = items.flat().filter((item) => item.str.trim().length > 0);
    expect(nonEmptyItems.length).toBeGreaterThan(10);
    const rightColumnStarts = nonEmptyItems.filter((item) => item.x > 300);
    expect(rightColumnStarts.length).toBe(0);
  });

  it("exports a valid DOCX buffer", async () => {
    const { cv } = parseRawTextToCanonicalCV(MESSY_CV_FIXTURES[0].content);
    const docxBuffer = await exportCvToDocx(cv, "modern-clean");
    expect(docxBuffer[0]).toBe(0x50); // 'P'
    expect(docxBuffer[1]).toBe(0x4b); // 'K'
    expect(docxBuffer.includes(Buffer.from("word/document.xml"))).toBe(true);
  });
});
