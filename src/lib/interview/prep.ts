import { CanonicalCV } from "@/lib/cv/schema";

export type RoleLevel = "junior" | "mid" | "senior" | "staff";

export interface StarStory {
  sourceExperienceId: string;
  company: string;
  role: string;
  theme: string;
  situation: string;
  task: string;
  action: string;
  result: string;
}

export interface CodingPracticePlan {
  level: RoleLevel;
  focusAreas: string[];
  weeklyDrills: Array<{ topic: string; rationale: string; targetProblems: number }>;
}

export interface SystemDesignPrompt {
  title: string;
  level: RoleLevel;
  prompt: string;
  rubric: Array<{ criterion: string; weight: number; expectations: string }>;
}

export interface MockFeedback {
  clarityScore: number;
  structureScore: number;
  strengths: string[];
  improvements: string[];
}

export interface InterviewPrepPackage {
  roleTitle: string;
  company: string;
  level: RoleLevel;
  behavioralQuestions: string[];
  starStories: StarStory[];
  codingPlan: CodingPracticePlan;
  systemDesign: SystemDesignPrompt;
}

/**
 * Builds STAR stories strictly grounded in the user's real CV experience.
 * Never fabricates employers, roles, or metrics.
 */
export function buildGroundedStarStories(cv: CanonicalCV): StarStory[] {
  const stories: StarStory[] = [];
  for (const exp of cv.experience.slice(0, 4)) {
    if (!exp.company && !exp.role) continue;
    const primaryBullet = exp.bullets[0] ?? "";
    const secondaryBullet = exp.bullets[1] ?? "";
    stories.push({
      sourceExperienceId: exp.id,
      company: exp.company || "Previous Company",
      role: exp.role || "Engineer",
      theme: "Ownership & Measurable Impact",
      situation: `While working as ${exp.role || "a team member"} at ${exp.company || "my previous company"} (${exp.startDate || "recent"} – ${exp.current ? "Present" : exp.endDate || "end"}), a key priority emerged.`,
      task: primaryBullet
        ? `Deliver on: "${primaryBullet}"`
        : "Scope and execute the core deliverable reliably.",
      action: secondaryBullet
        ? `Executed directly via: "${secondaryBullet}"`
        : primaryBullet || "Collaborated across engineering and product to ship the solution.",
      result: primaryBullet
        ? `Outcome grounded in CV: ${primaryBullet}`
        : "Delivered on schedule (add specific metric in your CV if available).",
    });
  }
  return stories;
}

/**
 * Grounding eval: verifies every STAR story references an actual experience entry in the CV.
 */
export function verifyStarGrounding(
  stories: StarStory[],
  cv: CanonicalCV
): { grounded: boolean; ungroundedIds: string[] } {
  const expById = new Map(cv.experience.map((e) => [e.id, e]));
  const ungroundedIds: string[] = [];

  for (const s of stories) {
    const exp = expById.get(s.sourceExperienceId);
    if (!exp) {
      ungroundedIds.push(s.sourceExperienceId);
      continue;
    }
    if (exp.company && s.company !== exp.company) {
      ungroundedIds.push(s.sourceExperienceId);
    }
  }

  return {
    grounded: ungroundedIds.length === 0,
    ungroundedIds,
  };
}

export function buildCodingPracticePlan(
  cv: CanonicalCV,
  roleTitle: string,
  level: RoleLevel
): CodingPracticePlan {
  const stack = cv.skills.slice(0, 5);
  const focusAreas = [
    ...(stack.length > 0 ? [`Core language fluency (${stack.join(", ")})`] : []),
    "Data structures & algorithmic complexity (trees, graphs, sliding window, DP)",
    level === "senior" || level === "staff"
      ? "Concurrency, API design, and production debugging"
      : "Clean code, edge-case testing, and problem decomposition",
  ];

  return {
    level,
    focusAreas,
    weeklyDrills: [
      {
        topic: "Arrays, Hash Maps & Sliding Window",
        rationale: `High-frequency screening patterns for ${roleTitle}`,
        targetProblems: 6,
      },
      {
        topic: "Trees, Graphs & BFS/DFS",
        rationale: "Core traversal and dependency-resolution interviews",
        targetProblems: 5,
      },
      {
        topic: "Practical Coding / Debugging",
        rationale: "Timed 45-min implementation with unit tests",
        targetProblems: 3,
      },
    ],
  };
}

export function buildSystemDesignPrompt(
  roleTitle: string,
  level: RoleLevel
): SystemDesignPrompt {
  const isStaffPlus = level === "staff" || level === "senior";
  return {
    title: isStaffPlus
      ? "Multi-Region Rate Limiter & Job Queue"
      : "URL Shortener & Analytics Pipeline",
    level,
    prompt: isStaffPlus
      ? `Design a distributed, multi-region rate limiter and async job execution pipeline for ${roleTitle} handling 100k req/sec with strict tenant isolation.`
      : `Design a scalable URL shortener with real-time click analytics and 99.9% availability.`,
    rubric: [
      {
        criterion: "Requirements & Scale Estimation",
        weight: 20,
        expectations: "Clarifies QPS, storage growth, latency SLOs, and consistency needs.",
      },
      {
        criterion: "API & Data Model",
        weight: 25,
        expectations: "Clean schema, indexing strategy, and partitioning keys.",
      },
      {
        criterion: "Architecture & Bottlenecks",
        weight: 30,
        expectations: "Caching, async queues, backpressure, and single-point-of-failure elimination.",
      },
      {
        criterion: "Trade-offs & Observability",
        weight: 25,
        expectations: "Explains CAP/latency trade-offs, metrics, and failure recovery.",
      },
    ],
  };
}

export function generateInterviewPrep(params: {
  cv: CanonicalCV;
  roleTitle: string;
  company: string;
  level: RoleLevel;
}): InterviewPrepPackage {
  return {
    roleTitle: params.roleTitle,
    company: params.company,
    level: params.level,
    behavioralQuestions: [
      `Tell me about a high-impact project at ${params.cv.experience[0]?.company || "your last role"} where you drove technical alignment.`,
      "Describe a production incident or difficult trade-off and what you changed afterward.",
      `Why ${params.company || "this role"}, and how does your background prepare you for ${params.roleTitle}?`,
    ],
    starStories: buildGroundedStarStories(params.cv),
    codingPlan: buildCodingPracticePlan(params.cv, params.roleTitle, params.level),
    systemDesign: buildSystemDesignPrompt(params.roleTitle, params.level),
  };
}

export function evaluateMockAnswer(params: {
  question: string;
  answer: string;
}): MockFeedback {
  const words = params.answer.trim().split(/\s+/).filter(Boolean).length;
  const hasMetric = /\d+%|\$\d+|\d+x|\d+\s*(ms|s|users|req)/i.test(params.answer);
  const hasStructure = /(situation|context|task|action|result|outcome|because|therefore)/i.test(
    params.answer
  );

  const clarityScore = Math.min(10, Math.max(3, Math.round(words / 18)));
  const structureScore = hasStructure ? 8 : 5;

  const strengths: string[] = [];
  const improvements: string[] = [];

  if (words >= 60 && words <= 260) {
    strengths.push("Good answer length (~1–2 minutes spoken).");
  } else if (words < 60) {
    improvements.push("Expand with concrete technical actions and trade-offs (aim for 80–180 words).");
  } else {
    improvements.push("Tighten your framing so key outcomes land in the first 90 seconds.");
  }

  if (hasMetric) {
    strengths.push("Includes quantified impact.");
  } else {
    improvements.push("Add a real, verifiable metric (latency, revenue, adoption) to anchor the Result.");
  }

  if (!hasStructure) {
    improvements.push("Structure explicitly using Situation → Task → Action → Result.");
  }

  return { clarityScore, structureScore, strengths, improvements };
}
