import { TemplateId } from "@/lib/cv/schema";

export interface AtsTemplateSpec {
  id: TemplateId;
  name: string;
  description: string;
  fontFamily: "Helvetica" | "Times-Roman";
  docxFont: "Calibri" | "Georgia" | "Arial";
  accentHex: string;
  bodySizePt: number;
  headingStyle: "uppercase-rule" | "title-rule" | "compact-caps";
}

export const ATS_TEMPLATES: Record<TemplateId, AtsTemplateSpec> = {
  "classic-ats": {
    id: "classic-ats",
    name: "Classic ATS",
    description: "Traditional single-column layout with serif headings and crisp horizontal rules.",
    fontFamily: "Times-Roman",
    docxFont: "Georgia",
    accentHex: "#111827",
    bodySizePt: 10.5,
    headingStyle: "uppercase-rule",
  },
  "modern-clean": {
    id: "modern-clean",
    name: "Modern Clean",
    description: "Clean sans-serif hierarchy with subtle slate accents, 100% single-column.",
    fontFamily: "Helvetica",
    docxFont: "Calibri",
    accentHex: "#0f172a",
    bodySizePt: 10,
    headingStyle: "title-rule",
  },
  "technical-compact": {
    id: "technical-compact",
    name: "Technical Compact",
    description: "High-density single-column layout tailored for engineers, PMs, and ML roles.",
    fontFamily: "Helvetica",
    docxFont: "Arial",
    accentHex: "#1e293b",
    bodySizePt: 9.5,
    headingStyle: "compact-caps",
  },
};

export function getTemplateSpec(templateId: TemplateId): AtsTemplateSpec {
  return ATS_TEMPLATES[templateId] ?? ATS_TEMPLATES["classic-ats"];
}
