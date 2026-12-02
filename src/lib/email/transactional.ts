import { logStructured } from "@/lib/observability/logger";

export type TransactionalEmailType =
  | "welcome"
  | "receipt"
  | "payment_failed"
  | "onboarding_nudge";

const TEMPLATES: Record<
  TransactionalEmailType,
  (ctx: { appUrl: string; plan?: string }) => { subject: string; text: string }
> = {
  welcome: ({ appUrl }) => ({
    subject: "Welcome to Curricumax — get your ATS score in 2 minutes",
    text: `Welcome to Curricumax!\n\nUpload your CV to get your free 5-part deterministic ATS score and concrete fixes:\n${appUrl}/dashboard\n\nNever invent metrics—use [ADD METRIC] to build your verified achievement bank.`,
  }),
  receipt: ({ appUrl, plan }) => ({
    subject: `Curricumax payment confirmed (${plan ?? "Pro"})`,
    text: `Thank you for upgrading to Curricumax ${plan ?? "Pro"}!\n\nYour tailoring, exports, and Atlas digest are now unlocked:\n${appUrl}/dashboard\n\nManage or cancel anytime: ${appUrl}/pricing`,
  }),
  payment_failed: ({ appUrl }) => ({
    subject: "Action needed: Curricumax subscription payment failed",
    text: `We could not process your latest Curricumax renewal payment. Please update your payment method in the billing portal to keep access:\n${appUrl}/pricing`,
  }),
  onboarding_nudge: ({ appUrl }) => ({
    subject: "Quick tip: tailor your CV to your top role",
    text: `Ready to apply? Paste any job posting in Curricumax to see your match score and missing keywords:\n${appUrl}/dashboard`,
  }),
};

export async function sendTransactionalEmail(params: {
  to: string;
  type: TransactionalEmailType;
  plan?: string;
}): Promise<{ sent: boolean }> {
  const apiKey = process.env.RESEND_API_KEY;
  const from = process.env.ATLAS_FROM_EMAIL ?? "hello@curricumax.com";
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

  const tpl = TEMPLATES[params.type]({ appUrl, plan: params.plan });
  if (!apiKey || !params.to) {
    logStructured("info", "transactional_email_skipped_no_key", {
      type: params.type,
    });
    return { sent: false };
  }

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from,
      to: [params.to],
      subject: tpl.subject,
      text: tpl.text,
    }),
  });

  logStructured(res.ok ? "info" : "warn", "transactional_email_dispatched", {
    type: params.type,
    ok: res.ok,
  });
  return { sent: res.ok };
}
