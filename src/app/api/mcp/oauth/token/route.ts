import crypto from "crypto";
import { NextResponse } from "next/server";
import { z } from "zod";
import { hashOAuthToken } from "@/lib/mcp/server";
import { createSupabaseServerClient } from "@/lib/supabase/server";

const TokenRequestSchema = z.object({
  clientName: z.string().min(1).max(60).default("mcp-client"),
  scopes: z
    .array(
      z.enum([
        "cv:read",
        "atlas:read",
        "tailor:write",
        "interview:write",
        "negotiation:write",
      ])
    )
    .min(1)
    .default(["cv:read", "atlas:read"]),
});

export async function POST(request: Request) {
  const supabase = await createSupabaseServerClient();
  const {
    data: { user },
  } = await supabase.auth.getUser();
  if (!user) return NextResponse.json({ error: "Unauthorized" }, { status: 401 });

  const body = await request.json().catch(() => ({}));
  const parsed = TokenRequestSchema.safeParse(body);
  if (!parsed.success) {
    return NextResponse.json({ error: "Invalid token request" }, { status: 400 });
  }

  const rawToken = `cmx_mcp_${crypto.randomBytes(24).toString("hex")}`;
  const tokenHash = hashOAuthToken(rawToken);
  const expiresAt = new Date(Date.now() + 30 * 24 * 60 * 60 * 1000).toISOString();

  const { error } = await supabase.from("mcp_oauth_tokens").insert({
    token_hash: tokenHash,
    user_id: user.id,
    client_name: parsed.data.clientName,
    scopes: parsed.data.scopes,
    expires_at: expiresAt,
  });

  if (error) {
    return NextResponse.json({ error: "Failed to issue MCP token" }, { status: 500 });
  }

  return NextResponse.json({
    access_token: rawToken,
    token_type: "Bearer",
    scopes: parsed.data.scopes,
    expires_at: expiresAt,
  });
}
