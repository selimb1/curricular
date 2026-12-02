import React from "react";
import {
  Document,
  Page,
  Text,
  View,
  StyleSheet,
  renderToBuffer,
} from "@react-pdf/renderer";
import { CanonicalCV, TemplateId } from "@/lib/cv/schema";
import { getTemplateSpec } from "./templates";

/**
 * Generates an ATS-safe, strictly single-column PDF with selectable text
 * and deterministic top-to-bottom reading order (no tables, no text boxes, no images).
 */
export async function exportCvToPdf(
  cv: CanonicalCV,
  templateId: TemplateId = "classic-ats"
): Promise<Buffer> {
  const spec = getTemplateSpec(templateId);

  const styles = StyleSheet.create({
    page: {
      fontFamily: spec.fontFamily,
      fontSize: spec.bodySizePt,
      lineHeight: 1.38,
      paddingTop: 36,
      paddingBottom: 36,
      paddingHorizontal: 42,
      color: "#111827",
      backgroundColor: "#ffffff",
    },
    header: {
      marginBottom: 10,
    },
    name: {
      fontSize: spec.bodySizePt + 8,
      fontWeight: "bold",
      color: spec.accentHex,
      marginBottom: 3,
    },
    contactLine: {
      fontSize: spec.bodySizePt - 1,
      color: "#374151",
    },
    section: {
      marginTop: 10,
    },
    sectionTitle: {
      fontSize: spec.bodySizePt + 1,
      fontWeight: "bold",
      color: spec.accentHex,
      textTransform:
        spec.headingStyle === "title-rule" ? "none" : "uppercase",
      borderBottomWidth: 1,
      borderBottomColor: "#d1d5db",
      paddingBottom: 2,
      marginBottom: 5,
    },
    itemBlock: {
      marginBottom: 7,
    },
    itemHeader: {
      fontWeight: "bold",
      fontSize: spec.bodySizePt,
      color: "#111827",
    },
    itemMeta: {
      fontSize: spec.bodySizePt - 1,
      color: "#4b5563",
      marginBottom: 2,
    },
    bullet: {
      marginLeft: 10,
      marginBottom: 2,
    },
    paragraph: {
      marginBottom: 3,
    },
  });

  const contactParts = [
    cv.contact.email,
    cv.contact.phone,
    cv.contact.location,
    cv.contact.linkedin,
    cv.contact.github,
    cv.contact.website,
  ].filter((v) => v && v.trim().length > 0);

  const doc = React.createElement(
    Document,
    { title: cv.contact.fullName ? `${cv.contact.fullName} - CV` : "CV" },
    React.createElement(
      Page,
      { size: "LETTER", style: styles.page },
      React.createElement(
        View,
        { style: styles.header },
        React.createElement(
          Text,
          { style: styles.name },
          cv.contact.fullName || "Your Name"
        ),
        contactParts.length > 0
          ? React.createElement(
              Text,
              { style: styles.contactLine },
              contactParts.join(" | ")
            )
          : null
      ),
      cv.summary.trim()
        ? React.createElement(
            View,
            { style: styles.section },
            React.createElement(Text, { style: styles.sectionTitle }, "Summary"),
            React.createElement(Text, { style: styles.paragraph }, cv.summary)
          )
        : null,
      cv.experience.length > 0
        ? React.createElement(
            View,
            { style: styles.section },
            React.createElement(
              Text,
              { style: styles.sectionTitle },
              "Experience"
            ),
            ...cv.experience.map((exp) =>
              React.createElement(
                View,
                { key: exp.id, style: styles.itemBlock },
                React.createElement(
                  Text,
                  { style: styles.itemHeader },
                  [exp.role, exp.company].filter(Boolean).join(" — ")
                ),
                React.createElement(
                  Text,
                  { style: styles.itemMeta },
                  [
                    [exp.startDate, exp.current ? "Present" : exp.endDate]
                      .filter(Boolean)
                      .join(" - "),
                    exp.location,
                  ]
                    .filter(Boolean)
                    .join(" | ")
                ),
                ...exp.bullets
                  .filter((b) => b.trim().length > 0)
                  .map((bullet, idx) =>
                    React.createElement(
                      Text,
                      { key: `${exp.id}-b-${idx}`, style: styles.bullet },
                      `- ${bullet}`
                    )
                  )
              )
            )
          )
        : null,
      cv.projects.length > 0
        ? React.createElement(
            View,
            { style: styles.section },
            React.createElement(Text, { style: styles.sectionTitle }, "Projects"),
            ...cv.projects.map((proj) =>
              React.createElement(
                View,
                { key: proj.id, style: styles.itemBlock },
                React.createElement(
                  Text,
                  { style: styles.itemHeader },
                  [proj.name, proj.url].filter(Boolean).join(" | ")
                ),
                proj.description
                  ? React.createElement(
                      Text,
                      { style: styles.paragraph },
                      proj.description
                    )
                  : null,
                ...proj.bullets
                  .filter((b) => b.trim().length > 0)
                  .map((bullet, idx) =>
                    React.createElement(
                      Text,
                      { key: `${proj.id}-b-${idx}`, style: styles.bullet },
                      `- ${bullet}`
                    )
                  )
              )
            )
          )
        : null,
      cv.education.length > 0
        ? React.createElement(
            View,
            { style: styles.section },
            React.createElement(
              Text,
              { style: styles.sectionTitle },
              "Education"
            ),
            ...cv.education.map((edu) =>
              React.createElement(
                View,
                { key: edu.id, style: styles.itemBlock },
                React.createElement(
                  Text,
                  { style: styles.itemHeader },
                  [edu.institution, edu.degree, edu.field]
                    .filter(Boolean)
                    .join(" — ")
                ),
                edu.startDate || edu.endDate || edu.gpa
                  ? React.createElement(
                      Text,
                      { style: styles.itemMeta },
                      [
                        [edu.startDate, edu.endDate].filter(Boolean).join(" - "),
                        edu.gpa ? `GPA: ${edu.gpa}` : "",
                      ]
                        .filter(Boolean)
                        .join(" | ")
                    )
                  : null
              )
            )
          )
        : null,
      cv.skills.length > 0
        ? React.createElement(
            View,
            { style: styles.section },
            React.createElement(Text, { style: styles.sectionTitle }, "Skills"),
            React.createElement(
              Text,
              { style: styles.paragraph },
              cv.skills.join(", ")
            )
          )
        : null
    )
  );

  const buffer = await renderToBuffer(doc);
  return Buffer.from(buffer);
}
