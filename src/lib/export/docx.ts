import {
  BorderStyle,
  Document,
  HeadingLevel,
  Packer,
  Paragraph,
  TextRun,
} from "docx";
import { CanonicalCV, TemplateId } from "@/lib/cv/schema";
import { getTemplateSpec } from "./templates";

function sectionHeading(title: string, font: string): Paragraph {
  return new Paragraph({
    heading: HeadingLevel.HEADING_2,
    spacing: { before: 180, after: 80 },
    border: {
      bottom: { color: "D1D5DB", space: 2, style: BorderStyle.SINGLE, size: 6 },
    },
    children: [
      new TextRun({
        text: title,
        bold: true,
        font,
        size: 22,
        color: "111827",
      }),
    ],
  });
}

/**
 * Generates an ATS-safe single-column DOCX document (no tables, no text boxes, no images).
 */
export async function exportCvToDocx(
  cv: CanonicalCV,
  templateId: TemplateId = "classic-ats"
): Promise<Buffer> {
  const spec = getTemplateSpec(templateId);
  const font = spec.docxFont;
  const sizeHalfPt = Math.round(spec.bodySizePt * 2);

  const children: Paragraph[] = [];

  children.push(
    new Paragraph({
      spacing: { after: 40 },
      children: [
        new TextRun({
          text: cv.contact.fullName || "Your Name",
          bold: true,
          font,
          size: 32,
          color: "111827",
        }),
      ],
    })
  );

  const contactParts = [
    cv.contact.email,
    cv.contact.phone,
    cv.contact.location,
    cv.contact.linkedin,
    cv.contact.github,
    cv.contact.website,
  ].filter((v) => v && v.trim().length > 0);

  if (contactParts.length > 0) {
    children.push(
      new Paragraph({
        spacing: { after: 120 },
        children: [
          new TextRun({
            text: contactParts.join(" | "),
            font,
            size: sizeHalfPt - 2,
            color: "374151",
          }),
        ],
      })
    );
  }

  if (cv.summary.trim()) {
    children.push(sectionHeading("SUMMARY", font));
    children.push(
      new Paragraph({
        spacing: { after: 100 },
        children: [
          new TextRun({ text: cv.summary.trim(), font, size: sizeHalfPt }),
        ],
      })
    );
  }

  if (cv.experience.length > 0) {
    children.push(sectionHeading("EXPERIENCE", font));
    for (const exp of cv.experience) {
      children.push(
        new Paragraph({
          spacing: { before: 80, after: 20 },
          children: [
            new TextRun({
              text: [exp.role, exp.company].filter(Boolean).join(" — "),
              bold: true,
              font,
              size: sizeHalfPt,
            }),
          ],
        })
      );

      const meta = [
        [exp.startDate, exp.current ? "Present" : exp.endDate]
          .filter(Boolean)
          .join(" - "),
        exp.location,
      ]
        .filter(Boolean)
        .join(" | ");

      if (meta) {
        children.push(
          new Paragraph({
            spacing: { after: 40 },
            children: [
              new TextRun({
                text: meta,
                italics: true,
                font,
                size: sizeHalfPt - 2,
                color: "4B5563",
              }),
            ],
          })
        );
      }

      for (const bullet of exp.bullets.filter((b) => b.trim().length > 0)) {
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { after: 30 },
            children: [new TextRun({ text: bullet, font, size: sizeHalfPt })],
          })
        );
      }
    }
  }

  if (cv.projects.length > 0) {
    children.push(sectionHeading("PROJECTS", font));
    for (const proj of cv.projects) {
      children.push(
        new Paragraph({
          spacing: { before: 80, after: 20 },
          children: [
            new TextRun({
              text: [proj.name, proj.url].filter(Boolean).join(" | "),
              bold: true,
              font,
              size: sizeHalfPt,
            }),
          ],
        })
      );
      if (proj.description) {
        children.push(
          new Paragraph({
            spacing: { after: 30 },
            children: [
              new TextRun({ text: proj.description, font, size: sizeHalfPt }),
            ],
          })
        );
      }
      for (const bullet of proj.bullets.filter((b) => b.trim().length > 0)) {
        children.push(
          new Paragraph({
            bullet: { level: 0 },
            spacing: { after: 30 },
            children: [new TextRun({ text: bullet, font, size: sizeHalfPt })],
          })
        );
      }
    }
  }

  if (cv.education.length > 0) {
    children.push(sectionHeading("EDUCATION", font));
    for (const edu of cv.education) {
      children.push(
        new Paragraph({
          spacing: { before: 60, after: 20 },
          children: [
            new TextRun({
              text: [edu.institution, edu.degree, edu.field]
                .filter(Boolean)
                .join(" — "),
              bold: true,
              font,
              size: sizeHalfPt,
            }),
          ],
        })
      );
      const eduMeta = [
        [edu.startDate, edu.endDate].filter(Boolean).join(" - "),
        edu.gpa ? `GPA: ${edu.gpa}` : "",
      ]
        .filter(Boolean)
        .join(" | ");
      if (eduMeta) {
        children.push(
          new Paragraph({
            spacing: { after: 40 },
            children: [
              new TextRun({
                text: eduMeta,
                font,
                size: sizeHalfPt - 2,
                color: "4B5563",
              }),
            ],
          })
        );
      }
    }
  }

  if (cv.skills.length > 0) {
    children.push(sectionHeading("SKILLS", font));
    children.push(
      new Paragraph({
        spacing: { after: 80 },
        children: [
          new TextRun({
            text: cv.skills.join(", "),
            font,
            size: sizeHalfPt,
          }),
        ],
      })
    );
  }

  const doc = new Document({
    sections: [{ properties: {}, children }],
  });

  const buffer = await Packer.toBuffer(doc);
  return Buffer.from(buffer);
}
