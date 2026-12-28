import { escapeHtml } from "@/platform/email-content";

const NAVY = "#092742";
const LIME = "#D1E231";
const PAPER = "#FEFFFA";
const FOG = "#F1F3EE";
const SLATE = "#33495E";
const FONT = "Geist,-apple-system,'Segoe UI',Roboto,Arial,sans-serif";
const HEAD = `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><meta name="color-scheme" content="light"><meta name="supported-color-schemes" content="light"></head>`;
const PREVIEW_LENGTH = 140;

export const EMAIL_LOGO_PATH = "/email/logo.png";

export type AppEmail = { html: string; text: string; systemName: string; appUrl: string };

export function senderAddress(name: string, address: string): string {
  if (address.includes("<")) return address;
  const plain = name.replace(/[\r\n"<>\\]+/g, " ").replace(/\s+/g, " ").trim();
  return plain ? `"${plain}" <${address}>` : address;
}

export function clientLayout(html: string, signature: string): string {
  return [
    HEAD,
    `<body style="margin:0;padding:0;background:${FOG}">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${FOG}" style="background:${FOG}"><tr><td align="center" style="padding:32px 12px">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;border-collapse:separate">`,
    `<tr><td align="left" bgcolor="${PAPER}" style="background:${PAPER};border-radius:16px;overflow:hidden;font-family:${FONT};font-size:16px;line-height:1.6;color:${NAVY}">${html}</td></tr>`,
    `<tr><td align="center" style="padding:20px 28px 0;font-family:${FONT};font-size:13px;line-height:1.5;color:${SLATE}">${escapeHtml(signature)}</td></tr>`,
    `</table></td></tr></table></body></html>`,
  ].join("");
}

export function appLayout({ html, text, systemName, appUrl }: AppEmail): string {
  const name = escapeHtml(systemName);
  const url = escapeHtml(appUrl);
  const preview = escapeHtml(text.replace(/\s+/g, " ").slice(0, PREVIEW_LENGTH));
  const logo = url ? `<td width="40" style="padding:0 12px 0 0"><img src="${url}${EMAIL_LOGO_PATH}" width="40" height="40" alt="" style="display:block;border:0"></td>` : "";
  const address = url ? ` · <a href="${url}" style="color:${SLATE}">${url.replace(/^https?:\/\//, "")}</a>` : "";
  return [
    HEAD,
    `<body style="margin:0;padding:0;background:${FOG}">`,
    `<div style="display:none;max-height:0;overflow:hidden;opacity:0">${preview}</div>`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" bgcolor="${FOG}" style="background:${FOG}"><tr><td align="center" style="padding:32px 12px">`,
    `<table role="presentation" width="100%" cellpadding="0" cellspacing="0" border="0" style="max-width:560px;border-collapse:separate">`,
    `<tr><td bgcolor="${NAVY}" style="padding:20px 28px;background:${NAVY};border-bottom:4px solid ${LIME};border-radius:16px 16px 0 0">`,
    `<table role="presentation" cellpadding="0" cellspacing="0" border="0"><tr>${logo}<td style="font-family:${FONT};font-size:18px;font-weight:600;letter-spacing:-0.01em;color:${PAPER}">${name}</td></tr></table></td></tr>`,
    `<tr><td align="left" bgcolor="${PAPER}" style="padding:28px 28px 20px;background:${PAPER};border-radius:0 0 16px 16px;font-family:${FONT};font-size:16px;line-height:1.6;color:${NAVY}">${html}</td></tr>`,
    `<tr><td align="center" style="padding:20px 28px 0;font-family:${FONT};font-size:13px;line-height:1.5;color:${SLATE}">${name}${address}</td></tr>`,
    `</table></td></tr></table></body></html>`,
  ].join("");
}
