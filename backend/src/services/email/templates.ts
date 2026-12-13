/**
 * Email templates. Each returns a subject plus plain-text and HTML bodies (many mail clients prefer one or the
 * other). Content rules: no identifying marks, no evidence, no finder identity, no photos – only what is needed
 * to recognise the item and a link to sign in and see the rest (FindIt's privacy model applies to email too).
 */
import { env } from "../../config/env.js";

export type EmailContent = { subject: string; text: string; html: string };

const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
export const appUrl = (pathname: string) => `${(env.APP_BASE_URL ?? env.FRONTEND_ORIGIN).replace(/\/+$/, "")}${pathname}`;

function layout(title: string, bodyHtml: string, footer: string) {
  return `<!DOCTYPE html><html><body style="margin:0;padding:0;background:#f4f6f9;font-family:Segoe UI,Helvetica,Arial,sans-serif;color:#1b1f24">
<table role="presentation" width="100%" cellspacing="0" cellpadding="0" style="background:#f4f6f9;padding:24px 0"><tr><td align="center">
<table role="presentation" width="560" cellspacing="0" cellpadding="0" style="max-width:560px;width:100%;background:#ffffff;border:1px solid #e3e7ec;border-radius:12px">
<tr><td style="padding:20px 28px;border-bottom:1px solid #eef1f4;font-weight:600;font-size:16px;color:#1769d2">FindIt · Lost &amp; Found</td></tr>
<tr><td style="padding:24px 28px 8px"><h1 style="margin:0 0 12px;font-size:20px;font-weight:600">${esc(title)}</h1>${bodyHtml}</td></tr>
<tr><td style="padding:16px 28px 24px;font-size:12px;color:#6b7684;border-top:1px solid #eef1f4">${footer}</td></tr>
</table></td></tr></table></body></html>`;
}

export type MatchFoundData = {
  recipientName: string;
  lostName: string;
  lostRef: string;
  foundName: string;
  foundRef: string;
  category: string;
  location: string;
  foundDate: string; // YYYY-MM-DD
  score: number;
  matchId: string;
};

/** Sent to the owner of a lost report when a newly reported found item looks like it. */
export function matchFoundEmail(d: MatchFoundData): EmailContent {
  const link = appUrl(`/matches/${d.matchId}`);
  const date = new Date(`${d.foundDate}T00:00:00Z`).toLocaleDateString("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" });
  const subject = `Good news – your lost "${d.lostName}" may have been found`;
  const rows: [string, string][] = [
    ["Found item", `${d.foundName} (${d.foundRef})`],
    ["Category", d.category],
    ["Found at", d.location],
    ["Date found", date],
    ["Similarity", `${d.score}%`],
  ];
  const text = [
    `Hi ${d.recipientName},`,
    "",
    `Someone has reported finding an item that looks like the "${d.lostName}" you reported lost (${d.lostRef}).`,
    "",
    ...rows.map(([k, v]) => `${k}: ${v}`),
    "",
    `Review the match and, if it's yours, submit a claim: ${link}`,
    "",
    "What happens next: the lost and found desk checks every claim before handing an item over, so you may be asked to describe something only the owner would know. The similarity score is only a guide – it doesn't prove ownership.",
    "",
    "– FindIt",
    "",
    "You're receiving this because you reported a lost item and have potential match alerts turned on.",
    `Change this in Settings: ${appUrl("/settings")}`,
  ].join("\n");
  const table = rows.map(([k, v]) => `<tr><td style="padding:6px 12px 6px 0;color:#6b7684;font-size:14px;white-space:nowrap">${esc(k)}</td><td style="padding:6px 0;font-size:14px">${esc(v)}</td></tr>`).join("");
  const body = `<p style="margin:0 0 16px;font-size:15px;line-height:1.6">Hi ${esc(d.recipientName)}, someone has reported finding an item that looks like the <strong>${esc(d.lostName)}</strong> you reported lost (${esc(d.lostRef)}).</p>
<table role="presentation" cellspacing="0" cellpadding="0" style="margin:0 0 20px;background:#f7f9fb;border:1px solid #eef1f4;border-radius:8px;padding:8px 16px;width:100%">${table}</table>
<p style="margin:0 0 24px"><a href="${esc(link)}" style="display:inline-block;background:#1769d2;color:#ffffff;text-decoration:none;font-weight:600;font-size:15px;padding:11px 20px;border-radius:8px">Review the match</a></p>
<p style="margin:0 0 16px;font-size:13px;line-height:1.6;color:#4a5462">The lost and found desk checks every claim before handing an item over, so you may be asked to describe something only the owner would know. The similarity score is only a guide – it doesn't prove ownership.</p>`;
  const footer = `You're receiving this because you reported a lost item and have potential match alerts turned on. <a href="${esc(appUrl("/settings"))}" style="color:#6b7684">Change your email settings</a>.`;
  return { subject, text, html: layout(`Your lost item may have been found`, body, footer) };
}
