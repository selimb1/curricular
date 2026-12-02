import { z } from "zod";

export type PlanTier = "free" | "trial" | "pro" | "premium";

export interface LLMGenerateOptions<TSchema extends z.ZodTypeAny> {
  userId: string;
  plan: PlanTier;
  action: string;
  systemPrompt: string;
  /** Untrusted content (CV, JD) must be passed separately and wrapped in delimiters */
  untrustedInputs: Record<string, string>;
  schema: TSchema;
  schemaName: string;
  maxOutputTokens?: number;
  cacheTtlMs?: number;
}

export interface LLMUsage {
  model: string;
  tokensIn: number;
  tokensOut: number;
  costUsd: number;
  cached: boolean;
}

export interface LLMResult<T> {
  data: T;
  usage: LLMUsage;
}

export interface LLMClient {
  readonly providerName: string;
  generateStructured<TSchema extends z.ZodTypeAny>(
    options: LLMGenerateOptions<TSchema>
  ): Promise<LLMResult<z.infer<TSchema>>>;
}

export const QualitativeFeedbackSchema = z.object({
  summary_critique: z.string(),
  top_priorities: z.array(z.string()).max(3),
  bullet_suggestions: z
    .array(
      z.object({
        original: z.string(),
        guidance: z.string(),
      })
    )
    .max(5),
});

export type QualitativeFeedback = z.infer<typeof QualitativeFeedbackSchema>;
