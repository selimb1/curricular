import crypto from "crypto";
import { scoreJobMatch } from "@/lib/ats/job-match";
import { evaluateAtsRubric } from "@/lib/ats/rubric";
import { SubscriptionStatus } from "@/lib/billing/paddle";
import { CanonicalCV } from "@/lib/cv/schema";
import {
  canAccessInterviewPrep,
  canTailor,
  getAtlasDigestLimit,
} from "@/lib/entitlements";
import { generateInterviewPrep, RoleLevel } from "@/lib/interview/prep";
import { parsePastedJobPosting } from "@/lib/jobs/parser";
import { PlanTier } from "@/lib/llm/types";
import { analyzeOffer } from "@/lib/negotiation/analyzer";
import { runTailoringAndCoverLetter } from "@/lib/tailor/engine";

export type McpScope =
  | "cv:read"
  | "atlas:read"
  | "tailor:write"
  | "interview:write"
  | "negotiation:write";

export interface McpAuthContext {
  userId: string;
  plan: PlanTier;
  status: SubscriptionStatus;
  scopes: McpScope[];
}

export interface McpDataAdapter {
  getPrimaryCv(userId: string): Promise<{ id: string; cv: CanonicalCV } | null>;
  getLatestDigest(userId: string): Promise<unknown[]>;
  saveTailoringRun(params: {
    userId: string;
    cvId: string;
    jobTitle: string;
    company: string;
    descriptionText: string;
    matchScore: number;
    tailoredCv: CanonicalCV;
    coverLetterMd: string;
  }): Promise<string>;
}

export interface McpToolDef {
  name: string;
  description: string;
  requiredScope: McpScope;
  isWrite: boolean;
  inputSchema: Record<string, unknown>;
}

export const MCP_TOOLS: McpToolDef[] = [
  {
    name: "get_cv",
    description: "Read the authenticated user's primary structured CV.",
    requiredScope: "cv:read",
    isWrite: false,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "score_cv",
    description: "Run the deterministic 5-part ATS rubric on the user's primary CV.",
    requiredScope: "cv:read",
    isWrite: false,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "get_digest",
    description: "Retrieve the user's daily Atlas scored role digest (paid plans).",
    requiredScope: "atlas:read",
    isWrite: false,
    inputSchema: { type: "object", properties: {}, additionalProperties: false },
  },
  {
    name: "tailor_cv",
    description:
      "Write tool: tailor the user's CV against a job posting. Requires confirmWrite: true.",
    requiredScope: "tailor:write",
    isWrite: true,
    inputSchema: {
      type: "object",
      required: ["descriptionText", "confirmWrite"],
      properties: {
        title: { type: "string" },
        company: { type: "string" },
        descriptionText: { type: "string" },
        confirmWrite: { type: "boolean" },
      },
    },
  },
  {
    name: "generate_cover_letter",
    description:
      "Write tool: generate a tailored cover letter for a job posting. Requires confirmWrite: true.",
    requiredScope: "tailor:write",
    isWrite: true,
    inputSchema: {
      type: "object",
      required: ["descriptionText", "confirmWrite"],
      properties: {
        title: { type: "string" },
        company: { type: "string" },
        descriptionText: { type: "string" },
        confirmWrite: { type: "boolean" },
      },
    },
  },
  {
    name: "prep_interview",
    description:
      "Write tool: generate grounded STAR stories, coding plan, and system design rubric. Requires confirmWrite: true.",
    requiredScope: "interview:write",
    isWrite: true,
    inputSchema: {
      type: "object",
      required: ["roleTitle", "confirmWrite"],
      properties: {
        roleTitle: { type: "string" },
        company: { type: "string" },
        level: { type: "string", enum: ["junior", "mid", "senior", "staff"] },
        confirmWrite: { type: "boolean" },
      },
    },
  },
  {
    name: "analyze_offer",
    description:
      "Write tool: analyze compensation offer against user-provided or cited benchmarks. Requires confirmWrite: true.",
    requiredScope: "negotiation:write",
    isWrite: true,
    inputSchema: {
      type: "object",
      required: ["company", "roleTitle", "baseSalary", "confirmWrite"],
      properties: {
        company: { type: "string" },
        roleTitle: { type: "string" },
        baseSalary: { type: "number" },
        equityAnnual: { type: "number" },
        bonusAnnual: { type: "number" },
        confirmWrite: { type: "boolean" },
      },
    },
  },
];

const mcpRateBuckets = new Map<string, { count: number; resetAt: number }>();

function checkMcpRateLimit(userId: string): boolean {
  const now = Date.now();
  const b = mcpRateBuckets.get(userId);
  if (!b || now > b.resetAt) {
    mcpRateBuckets.set(userId, { count: 1, resetAt: now + 60_000 });
    return true;
  }
  if (b.count >= 30) return false;
  b.count += 1;
  return true;
}

export function hashOAuthToken(rawToken: string): string {
  return crypto.createHash("sha256").update(rawToken).digest("hex");
}

export interface JsonRpcRequest {
  jsonrpc: "2.0";
  id?: string | number | null;
  method: string;
  params?: Record<string, unknown>;
}

export async function handleMcpRequest(
  req: JsonRpcRequest,
  auth: McpAuthContext,
  adapter: McpDataAdapter
): Promise<{ status: number; body: Record<string, unknown> }> {
  const id = req.id ?? null;

  if (!checkMcpRateLimit(auth.userId)) {
    return {
      status: 429,
      body: {
        jsonrpc: "2.0",
        id,
        error: { code: -32029, message: "MCP rate limit exceeded." },
      },
    };
  }

  if (req.method === "initialize") {
    return {
      status: 200,
      body: {
        jsonrpc: "2.0",
        id,
        result: {
          protocolVersion: "2025-03-26",
          capabilities: { tools: {} },
          serverInfo: { name: "curricumax-mcp", version: "1.0.0" },
        },
      },
    };
  }

  if (req.method === "tools/list") {
    const allowedTools = MCP_TOOLS.filter((t) =>
      auth.scopes.includes(t.requiredScope)
    ).map((t) => ({
      name: t.name,
      description: t.description,
      inputSchema: t.inputSchema,
      annotations: { readOnlyHint: !t.isWrite },
    }));
    return {
      status: 200,
      body: { jsonrpc: "2.0", id, result: { tools: allowedTools } },
    };
  }

  if (req.method === "tools/call") {
    const toolName = String(req.params?.name ?? "");
    const args = (req.params?.arguments ?? {}) as Record<string, unknown>;
    const def = MCP_TOOLS.find((t) => t.name === toolName);

    if (!def) {
      return {
        status: 404,
        body: {
          jsonrpc: "2.0",
          id,
          error: { code: -32601, message: `Unknown tool: ${toolName}` },
        },
      };
    }

    if (!auth.scopes.includes(def.requiredScope)) {
      return {
        status: 403,
        body: {
          jsonrpc: "2.0",
          id,
          error: {
            code: -32003,
            message: `Missing required OAuth scope: ${def.requiredScope}`,
          },
        },
      };
    }

    // Least privilege: write tools require explicit confirmWrite === true
    if (def.isWrite && args.confirmWrite !== true) {
      return {
        status: 400,
        body: {
          jsonrpc: "2.0",
          id,
          error: {
            code: -32004,
            message:
              "Explicit user confirmation required for write tool (confirmWrite: true).",
          },
        },
      };
    }

    // Read tools
    if (toolName === "get_cv") {
      const record = await adapter.getPrimaryCv(auth.userId);
      return {
        status: 200,
        body: {
          jsonrpc: "2.0",
          id,
          result: {
            content: [{ type: "text", text: JSON.stringify(record?.cv ?? null) }],
          },
        },
      };
    }

    if (toolName === "score_cv") {
      const record = await adapter.getPrimaryCv(auth.userId);
      if (!record) {
        return {
          status: 404,
          body: {
            jsonrpc: "2.0",
            id,
            error: { code: -32001, message: "No CV uploaded yet." },
          },
        };
      }
      const score = evaluateAtsRubric(record.cv);
      return {
        status: 200,
        body: {
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: JSON.stringify(score) }] },
        },
      };
    }

    if (toolName === "get_digest") {
      if (getAtlasDigestLimit(auth.plan, auth.status) <= 0) {
        return {
          status: 402,
          body: {
            jsonrpc: "2.0",
            id,
            error: {
              code: -32002,
              message: "Upgrade to Trial, Pro, or Premium to access Atlas digest.",
            },
          },
        };
      }
      const items = await adapter.getLatestDigest(auth.userId);
      return {
        status: 200,
        body: {
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: JSON.stringify(items) }] },
        },
      };
    }

    // Paid write tools
    if (toolName === "tailor_cv" || toolName === "generate_cover_letter") {
      if (!canTailor({ id: auth.userId, plan: auth.plan, status: auth.status })) {
        return {
          status: 402,
          body: {
            jsonrpc: "2.0",
            id,
            error: {
              code: -32002,
              message: "Upgrade required for CV tailoring and cover letters.",
            },
          },
        };
      }
      const record = await adapter.getPrimaryCv(auth.userId);
      if (!record) {
        return {
          status: 404,
          body: {
            jsonrpc: "2.0",
            id,
            error: { code: -32001, message: "No CV uploaded yet." },
          },
        };
      }
      const job = parsePastedJobPosting({
        title: String(args.title ?? ""),
        company: String(args.company ?? ""),
        descriptionText: String(args.descriptionText ?? ""),
      });
      const match = scoreJobMatch(record.cv, job);
      const tailored = await runTailoringAndCoverLetter({
        userId: auth.userId,
        plan: auth.plan,
        cv: record.cv,
        job,
        matchedKeywords: match.matchedKeywords,
        missingKeywords: match.missingKeywords,
      });
      const runId = await adapter.saveTailoringRun({
        userId: auth.userId,
        cvId: record.id,
        jobTitle: job.title,
        company: job.company,
        descriptionText: job.descriptionText,
        matchScore: match.matchScore,
        tailoredCv: tailored.tailoredCv,
        coverLetterMd: tailored.coverLetterMd,
      });

      const payload =
        toolName === "generate_cover_letter"
          ? { runId, coverLetterMd: tailored.coverLetterMd }
          : {
              runId,
              matchScore: match.matchScore,
              tailoredCv: tailored.tailoredCv,
              missingMetrics: tailored.missingMetrics,
            };

      return {
        status: 200,
        body: {
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: JSON.stringify(payload) }] },
        },
      };
    }

    if (toolName === "prep_interview") {
      if (
        !canAccessInterviewPrep({
          id: auth.userId,
          plan: auth.plan,
          status: auth.status,
        })
      ) {
        return {
          status: 402,
          body: {
            jsonrpc: "2.0",
            id,
            error: {
              code: -32002,
              message: "Upgrade to Premium to access Interview Prep via MCP.",
            },
          },
        };
      }
      const record = await adapter.getPrimaryCv(auth.userId);
      if (!record) {
        return {
          status: 404,
          body: {
            jsonrpc: "2.0",
            id,
            error: { code: -32001, message: "No CV uploaded yet." },
          },
        };
      }
      const prep = generateInterviewPrep({
        cv: record.cv,
        roleTitle: String(args.roleTitle ?? "Software Engineer"),
        company: String(args.company ?? ""),
        level: (args.level as RoleLevel) ?? "senior",
      });
      return {
        status: 200,
        body: {
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: JSON.stringify(prep) }] },
        },
      };
    }

    if (toolName === "analyze_offer") {
      if (
        !canAccessInterviewPrep({
          id: auth.userId,
          plan: auth.plan,
          status: auth.status,
        })
      ) {
        return {
          status: 402,
          body: {
            jsonrpc: "2.0",
            id,
            error: {
              code: -32002,
              message: "Upgrade to Premium to access Offer Negotiation via MCP.",
            },
          },
        };
      }
      const analysis = analyzeOffer({
        company: String(args.company ?? ""),
        roleTitle: String(args.roleTitle ?? ""),
        baseSalary: Number(args.baseSalary ?? 0),
        equityAnnual: Number(args.equityAnnual ?? 0),
        bonusAnnual: Number(args.bonusAnnual ?? 0),
      });
      return {
        status: 200,
        body: {
          jsonrpc: "2.0",
          id,
          result: { content: [{ type: "text", text: JSON.stringify(analysis) }] },
        },
      };
    }
  }

  return {
    status: 400,
    body: {
      jsonrpc: "2.0",
      id,
      error: { code: -32601, message: `Unsupported method: ${req.method}` },
    },
  };
}
