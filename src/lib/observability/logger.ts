const REDACTED_KEYS = new Set([
  "cv",
  "cv_json",
  "parsed_json",
  "rawtext",
  "description_text",
  "descriptiontext",
  "authorization",
  "token",
  "secret",
  "password",
]);

function sanitizeFields(
  fields: Record<string, unknown>
): Record<string, unknown> {
  const out: Record<string, unknown> = {};
  for (const [k, v] of Object.entries(fields)) {
    if (REDACTED_KEYS.has(k.toLowerCase())) {
      out[k] = "[REDACTED]";
    } else if (typeof v === "string" && v.length > 300) {
      out[k] = `${v.slice(0, 120)}...[TRUNCATED]`;
    } else {
      out[k] = v;
    }
  }
  return out;
}

export function logStructured(
  level: "info" | "warn" | "error" | "critical",
  event: string,
  fields: Record<string, unknown> = {}
): string {
  const payload = JSON.stringify({
    ts: new Date().toISOString(),
    level,
    event,
    ...sanitizeFields(fields),
  });
  if (level === "error" || level === "critical") {
    console.error(payload);
  } else {
    console.log(payload);
  }
  return payload;
}
