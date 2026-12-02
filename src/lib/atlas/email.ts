import { AtlasDigestItem } from "./matcher";

export function buildDigestEmail(params: {
  recipientEmail: string;
  items: AtlasDigestItem[];
  appUrl: string;
  unsubscribeToken: string;
}): { subject: string; html: string; text: string; unsubscribeUrl: string } {
  const unsubscribeUrl = `${params.appUrl}/api/atlas/unsubscribe?token=${encodeURIComponent(params.unsubscribeToken)}`;
  const subject = `Curricumax Atlas: ${params.items.length} scored roles for you today`;

  const textLines = params.items.map(
    (item, i) =>
      `${i + 1}. [${item.score}/100] ${item.title} @ ${item.company} (${item.location || "Remote"})\n   Why: ${item.whyItMatches}\n   Gaps: ${item.gaps.join(", ") || "None"}\n   Link: ${item.url}`
  );
  const text = `Your daily Curricumax Atlas digest:\n\n${textLines.join("\n\n")}\n\nUnsubscribe: ${unsubscribeUrl}`;

  const htmlItems = params.items
    .map(
      (item) => `
      <li style="margin-bottom:16px;padding:12px;border:1px solid #e2e8f0;border-radius:8px;">
        <strong>[${item.score}/100] ${item.title}</strong> — ${item.company} (${item.location || "Remote"})
        <p style="margin:6px 0;color:#334155;">${item.whyItMatches}</p>
        <p style="margin:4px 0;font-size:12px;color:#64748b;">Gaps: ${item.gaps.join(", ") || "None"}</p>
        <a href="${params.appUrl}/dashboard?tailorJobId=${encodeURIComponent(item.jobPostingId)}">Tailor CV to this role</a>
      </li>`
    )
    .join("");

  const html = `
    <div style="font-family:system-ui,sans-serif;max-width:600px;margin:0 auto;color:#0f172a;">
      <h2>Your Curricumax Atlas Daily Digest</h2>
      <ul style="list-style:none;padding:0;">${htmlItems}</ul>
      <p style="font-size:12px;color:#64748b;margin-top:24px;">
        <a href="${unsubscribeUrl}">Unsubscribe from daily Atlas emails</a>
      </p>
    </div>`;

  return { subject, html, text, unsubscribeUrl };
}

/**
 * Sends digest email via Resend when RESEND_API_KEY is configured.
 * Requires verified SPF/DKIM/DMARC domain in Resend for production delivery.
 */
export async function sendDigestEmail(params: {
  recipientEmail: string;
  items: AtlasDigestItem[];
  unsubscribeToken: string;
}): Promise<{ sent: boolean }> {
  const apiKey = process.env.RESEND_API_KEY;
  const fromEmail = process.env.ATLAS_FROM_EMAIL ?? "atlas@curricumax.com";
  const appUrl = process.env.NEXT_PUBLIC_APP_URL ?? "http://localhost:3000";

  if (!apiKey || params.items.length === 0) {
    return { sent: false };
  }

  const email = buildDigestEmail({
    recipientEmail: params.recipientEmail,
    items: params.items,
    appUrl,
    unsubscribeToken: params.unsubscribeToken,
  });

  const res = await fetch("https://api.resend.com/emails", {
    method: "POST",
    headers: {
      Authorization: `Bearer ${apiKey}`,
      "Content-Type": "application/json",
    },
    body: JSON.stringify({
      from: fromEmail,
      to: [params.recipientEmail],
      subject: email.subject,
      html: email.html,
      text: email.text,
      headers: {
        "List-Unsubscribe": `<${email.unsubscribeUrl}>`,
      },
    }),
  });

  return { sent: res.ok };
}
