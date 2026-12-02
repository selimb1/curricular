import { logStructured } from "@/lib/observability/logger";

export class LLMKillSwitchError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "LLMKillSwitchError";
  }
}

let globalDailySpendUsd = 0;
let currentDayKey = new Date().toISOString().slice(0, 10);
let manualKillSwitch = false;
const userDailySpendUsd = new Map<string, { day: string; usd: number }>();

function rollDayIfNeeded(): void {
  const today = new Date().toISOString().slice(0, 10);
  if (today !== currentDayKey) {
    currentDayKey = today;
    globalDailySpendUsd = 0;
    userDailySpendUsd.clear();
  }
}

export function getKillSwitchState(): {
  active: boolean;
  globalDailySpendUsd: number;
  globalDailyCapUsd: number;
} {
  rollDayIfNeeded();
  const cap = Number(process.env.LLM_GLOBAL_DAILY_CAP_USD ?? 25);
  const envKill = process.env.LLM_KILL_SWITCH === "true";
  const active = envKill || manualKillSwitch || globalDailySpendUsd >= cap;
  return {
    active,
    globalDailySpendUsd,
    globalDailyCapUsd: cap,
  };
}

export function resetKillSwitchForTesting(): void {
  globalDailySpendUsd = 0;
  manualKillSwitch = false;
  userDailySpendUsd.clear();
}

export function assertLLMBudgetAvailable(userId: string): void {
  rollDayIfNeeded();
  const state = getKillSwitchState();
  if (state.active) {
    logStructured("critical", "llm_kill_switch_triggered", {
      globalDailySpendUsd: state.globalDailySpendUsd,
      globalDailyCapUsd: state.globalDailyCapUsd,
    });
    throw new LLMKillSwitchError(
      "AI generation is temporarily paused due to global spend protection."
    );
  }

  const perUserCap = Number(process.env.LLM_USER_DAILY_CAP_USD ?? 1.5);
  const userEntry = userDailySpendUsd.get(userId);
  if (userEntry && userEntry.day === currentDayKey && userEntry.usd >= perUserCap) {
    logStructured("warn", "llm_user_daily_cap_reached", { userId });
    throw new LLMKillSwitchError("Daily per-user AI spend cap reached.");
  }
}

export function recordLLMSpend(userId: string, costUsd: number): void {
  rollDayIfNeeded();
  globalDailySpendUsd += costUsd;
  const cur = userDailySpendUsd.get(userId);
  if (!cur || cur.day !== currentDayKey) {
    userDailySpendUsd.set(userId, { day: currentDayKey, usd: costUsd });
  } else {
    cur.usd += costUsd;
  }

  const cap = Number(process.env.LLM_GLOBAL_DAILY_CAP_USD ?? 25);
  if (globalDailySpendUsd >= cap) {
    manualKillSwitch = true;
    logStructured("critical", "llm_global_cap_exceeded_kill_switch_tripped", {
      globalDailySpendUsd,
      cap,
    });
  }
}
