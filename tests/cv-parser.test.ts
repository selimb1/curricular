import { describe, expect, it } from "vitest";
import { Document, Packer, Paragraph, TextRun } from "docx";
import { parseCvFile, parseRawTextToCanonicalCV } from "@/lib/cv/parser";
import { validateCvUpload } from "@/lib/cv/upload-guard";
import { MESSY_CV_FIXTURES } from "./fixtures/messy-cvs";

async function buildDocxBuffer(text: string): Promise<Buffer> {
  const doc = new Document({
    sections: [
      {
        children: text.split("\n").map(
          (line) =>
            new Paragraph({
              children: [new TextRun(line)],
            })
        ),
      },
    ],
  });
  return Buffer.from(await Packer.toBuffer(doc));
}

describe("20 real-world messy CV fixtures", () => {
  it("contains exactly 20 fixtures", () => {
    expect(MESSY_CV_FIXTURES).toHaveLength(20);
  });

  it("processes all 20 messy CVs without crashing and degrades corrupt files to manual entry", async () => {
    for (const fixture of MESSY_CV_FIXTURES) {
      if (fixture.kind === "text") {
        const result = parseRawTextToCanonicalCV(fixture.content);
        expect(result.cv).toBeDefined();
        expect(Array.isArray(result.warnings)).toBe(true);
      } else if (fixture.kind === "valid-docx") {
        const buf = await buildDocxBuffer(fixture.content);
        const validation = validateCvUpload(buf, fixture.filename);
        expect(validation.ok).toBe(true);
        const parsed = await parseCvFile(
          buf,
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        );
        expect(parsed.degradedToManual).toBe(false);
        expect(parsed.cv.contact.fullName).toBe("Noah Takahashi");
        expect(parsed.cv.experience.length).toBeGreaterThan(0);
        expect(parsed.cv.skills).toContain("Python");
      } else if (fixture.kind === "corrupted-pdf") {
        const buf = Buffer.from(fixture.content, "utf-8");
        const parsed = await parseCvFile(buf, "application/pdf");
        expect(parsed.degradedToManual).toBe(true);
        expect(parsed.warnings.length).toBeGreaterThan(0);
      } else if (fixture.kind === "empty-docx") {
        const buf = Buffer.from(fixture.content, "utf-8");
        const parsed = await parseCvFile(
          buf,
          "application/vnd.openxmlformats-officedocument.wordprocessingml.document"
        );
        expect(parsed.degradedToManual).toBe(true);
        expect(parsed.warnings.length).toBeGreaterThan(0);
      }
    }
  });

  it("rejects oversized or non-PDF/DOCX uploads via magic-byte sniffing", () => {
    const fakePdf = Buffer.from("<html>not a pdf</html>");
    const res = validateCvUpload(fakePdf, "resume.pdf");
    expect(res.ok).toBe(false);

    const huge = Buffer.alloc(5 * 1024 * 1024 + 10);
    const sizeRes = validateCvUpload(huge, "resume.pdf");
    expect(sizeRes.ok).toBe(false);
  });
});
