import { NextResponse } from "next/server";
import { getKillSwitchState } from "@/lib/llm/kill-switch";
import { createSupabaseAdminClient } from "@/lib/supabase/server";

export async function GET(request: Request) {
  const secret = process.env.ADMIN_API_SECRET;
  const auth = request.headers.get("authorization");
  if (!secret || auth !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 });
  }

  const admin = createSupabaseAdminClient();
  const today = new Date().toISOString().slice(0, 10);
  const monthKey = today.slice(0, 7);

  const { data: rows } = await admin
    .from("usage_ledger")
    .select("user_id, cost_usd, tokens_in, tokens_out, created_at")
    .eq("month_key", monthKey);

  const perUser = new Map<string, { costUsd: number; calls: number }>();
  let totalMonthCostUsd = 0;
  let totalTodayCostUsd = 0;

  for (const r of rows ?? []) {
    const cost = Number(r.cost_usd ?? 0);
    totalMonthCostUsd += cost;
    if (String(r.created_at ?? "").startsWith(today)) {
      totalTodayCostUsd += cost;
    }
    const cur = perUser.get(r.user_id) ?? { costUsd: 0, calls: 0 };
    cur.costUsd += cost;
    cur.calls += 1;
    perUser.set(r.user_id, cur);
  }

  return NextResponse.json({
    monthKey,
    totalTodayCostUsd: Number(totalTodayCostUsd.toFixed(6)),
    totalMonthCostUsd: Number(totalMonthCostUsd.toFixed(6)),
    uniqueActiveUsers: perUser.size,
    avgCostPerUserUsd:
      perUser.size > 0 ? Number((totalMonthCostUsd / perUser.size).toFixed(6)) : 0,
    killSwitch: getKillSwitchState(),
  });
}
