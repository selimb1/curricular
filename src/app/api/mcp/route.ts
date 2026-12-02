import { NextResponse } from "next/server";
import { SubscriptionStatus } from "@/lib/billing/paddle";
import { CanonicalCVSchema } from "@/lib/cv/schema";
import { PlanTier } from "@/lib/llm/types";
import {
  handleMcpRequest,
  hashOAuthToken,
  JsonRpcRequest,
  McpDataAdapter,
  McpScope,
} from "@/lib/mcp/server";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export async function POST(request: Request) {
  const authHeader = request.headers.get("authorization");
  const token = authHeader?.startsWith("Bearer ") ? authHeader.slice(7).trim() : "";
  if (!token) {
    return NextResponse.json({ error: "Missing Bearer token" }, { status: 401 });
  }

  const admin = createSupabaseAdminClient();
  const tokenHash = hashOAuthToken(token);
  const { data: tokenRow } = await admin
    .from("mcp_oauth_tokens")
    .select("user_id, scopes, expires_at, revoked_at")
    .eq("token_hash", tokenHash)
    .maybeSingle();

  if (
    !tokenRow ||
    tokenRow.revoked_at ||
    new Date(tokenRow.expires_at).getTime() < Date.now()
  ) {
    return NextResponse.json({ error: "Invalid or expired MCP token" }, { status: 401 });
  }

  const [{ data: sub }, { data: profile }] = await Promise.all([
    admin.from("subscriptions").select("plan, status").eq("user_id", tokenRow.user_id).maybeSingle(),
    admin.from("profiles").select("plan, plan_status").eq("user_id", tokenRow.user_id).maybeSingle(),
  ]);

  const plan = ((sub?.plan ?? profile?.plan ?? "free") as PlanTier);
  const status = ((sub?.status ?? profile?.plan_status ?? "active") as SubscriptionStatus);

  const adapter: McpDataAdapter = {
    async getPrimaryCv(userId) {
      const { data } = await admin
        .from("cvs")
        .select("id, parsed_json")
        .eq("user_id", userId)
        .order("created_at", { ascending: false })
        .limit(1)
        .maybeSingle();
      if (!data) return null;
      return { id: data.id, cv: CanonicalCVSchema.parse(data.parsed_json) };
    },
    async getLatestDigest(userId) {
      const { data } = await admin
        .from("atlas_digests")
        .select("items")
        .eq("user_id", userId)
        .order("digest_date", { ascending: false })
        .limit(1)
        .maybeSingle();
      return Array.isArray(data?.items) ? data.items : [];
    },
    async saveTailoringRun(params) {
      const { data: jobRow } = await admin
        .from("job_postings")
        .insert({
          user_id: params.userId,
          source: "paste",
          company: params.company,
          title: params.jobTitle,
          description_text: params.descriptionText,
        })
        .select("id")
        .single();
      const { data: runRow } = await admin
        .from("tailoring_runs")
        .insert({
          user_id: params.userId,
          cv_id: params.cvId,
          job_posting_id: jobRow?.id,
          match_score: params.matchScore,
          tailored_json: params.tailoredCv,
        })
        .select("id")
        .single();
      if (runRow?.id) {
        await admin.from("cover_letters").insert({
          user_id: params.userId,
          tailoring_run_id: runRow.id,
          content_md: params.coverLetterMd,
        });
      }
      return runRow?.id ?? "";
    },
  };

  const rpc = (await request.json()) as JsonRpcRequest;
  const result = await handleMcpRequest(
    rpc,
    {
      userId: tokenRow.user_id,
      plan,
      status,
      scopes: (tokenRow.scopes ?? []) as McpScope[],
    },
    adapter
  );

  return NextResponse.json(result.body, { status: result.status });
}
