export interface ParsedJobPosting {
  title: string;
  company: string;
  location: string;
  descriptionText: string;
  extractedKeywords: string[];
}

const TECH_AND_DOMAIN_TERMS = [
  "typescript",
  "javascript",
  "python",
  "go",
  "golang",
  "rust",
  "java",
  "c++",
  "sql",
  "postgresql",
  "postgres",
  "mysql",
  "redis",
  "kafka",
  "rabbitmq",
  "react",
  "next.js",
  "nextjs",
  "node.js",
  "nodejs",
  "graphql",
  "rest",
  "grpc",
  "docker",
  "kubernetes",
  "k8s",
  "terraform",
  "aws",
  "gcp",
  "azure",
  "ci/cd",
  "github actions",
  "pytorch",
  "tensorflow",
  "llm",
  "rag",
  "mlops",
  "machine learning",
  "distributed systems",
  "microservices",
  "observability",
  "prometheus",
  "grafana",
  "figma",
  "design systems",
  "accessibility",
  "a11y",
  "product management",
  "roadmap",
  "a/b testing",
  "experimentation",
  "analytics",
  "amplitude",
  "dbt",
  "snowflake",
  "spark",
  "airflow",
  "supabase",
  "tailwind",
  "css",
  "html",
  "playwright",
  "vitest",
  "jest",
];

/**
 * Deterministically extracts structured metadata and normalized keywords
 * from a pasted job description (treated strictly as untrusted data).
 */
export function parsePastedJobPosting(input: {
  title?: string;
  company?: string;
  location?: string;
  descriptionText: string;
}): ParsedJobPosting {
  const cleanText = input.descriptionText.replace(/\r\n/g, "\n").trim();
  const lines = cleanText
    .split("\n")
    .map((l) => l.trim())
    .filter(Boolean);

  const title = input.title?.trim() || lines[0]?.slice(0, 100) || "Target Role";
  const company = input.company?.trim() || "Target Company";
  const location = input.location?.trim() || "";

  const lower = cleanText.toLowerCase();
  const matched = new Set<string>();

  for (const term of TECH_AND_DOMAIN_TERMS) {
    const escaped = term.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
    const re = new RegExp(`(^|[^a-z0-9])${escaped}([^a-z0-9]|$)`, "i");
    if (re.test(lower)) {
      matched.add(term);
    }
  }

  return {
    title,
    company,
    location,
    descriptionText: cleanText,
    extractedKeywords: Array.from(matched),
  };
}
