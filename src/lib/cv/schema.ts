import { z } from "zod";

export const TemplateIdSchema = z.enum([
  "classic-ats",
  "modern-clean",
  "technical-compact",
]);
export type TemplateId = z.infer<typeof TemplateIdSchema>;

export const ContactSchema = z.object({
  fullName: z.string().default(""),
  email: z.string().default(""),
  phone: z.string().default(""),
  location: z.string().default(""),
  linkedin: z.string().default(""),
  github: z.string().default(""),
  website: z.string().default(""),
});

export const ExperienceItemSchema = z.object({
  id: z.string(),
  company: z.string().default(""),
  role: z.string().default(""),
  location: z.string().default(""),
  startDate: z.string().default(""),
  endDate: z.string().default(""),
  current: z.boolean().default(false),
  bullets: z.array(z.string()).default([]),
});

export const EducationItemSchema = z.object({
  id: z.string(),
  institution: z.string().default(""),
  degree: z.string().default(""),
  field: z.string().default(""),
  startDate: z.string().default(""),
  endDate: z.string().default(""),
  gpa: z.string().default(""),
});

export const ProjectItemSchema = z.object({
  id: z.string(),
  name: z.string().default(""),
  description: z.string().default(""),
  url: z.string().default(""),
  technologies: z.array(z.string()).default([]),
  bullets: z.array(z.string()).default([]),
});

export const CanonicalCVSchema = z.object({
  contact: ContactSchema.default({
    fullName: "",
    email: "",
    phone: "",
    location: "",
    linkedin: "",
    github: "",
    website: "",
  }),
  summary: z.string().default(""),
  experience: z.array(ExperienceItemSchema).default([]),
  education: z.array(EducationItemSchema).default([]),
  skills: z.array(z.string()).default([]),
  projects: z.array(ProjectItemSchema).default([]),
});

export type CanonicalCV = z.infer<typeof CanonicalCVSchema>;
export type ExperienceItem = z.infer<typeof ExperienceItemSchema>;
export type EducationItem = z.infer<typeof EducationItemSchema>;
export type ProjectItem = z.infer<typeof ProjectItemSchema>;

export const ParseWarningSchema = z.object({
  code: z.enum([
    "SCANNED_PDF",
    "MULTI_COLUMN_LAYOUT",
    "LOW_TEXT_DENSITY",
    "PARSE_FAILED",
    "MISSING_SECTIONS",
  ]),
  severity: z.enum(["info", "warning", "error"]),
  message: z.string(),
  action: z.string(),
});

export type ParseWarning = z.infer<typeof ParseWarningSchema>;

export interface ParsedCVResult {
  cv: CanonicalCV;
  rawText: string;
  warnings: ParseWarning[];
  degradedToManual: boolean;
  pageCount: number;
}

export function createEmptyCV(): CanonicalCV {
  return CanonicalCVSchema.parse({});
}
