import { NextResponse } from "next/server";
import { getKillSwitchState } from "@/lib/llm/kill-switch";

export async function GET() {
  const killSwitch = getKillSwitchState();
  return NextResponse.json({
    ok: true,
    service: "curricumax",
    timestamp: new Date().toISOString(),
    llmKillSwitchActive: killSwitch.active,
  });
}
