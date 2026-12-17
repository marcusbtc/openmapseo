import "server-only";

import { TranslatableError } from "@/platform/i18n/error";
import { activeProvider, generalConfig } from "@/platform/config";
import { htmlToText } from "@/platform/email-content";
import { chooseTransport, deliverEmail, outboxDir, type EmailDelivery, type EmailTransport } from "@/platform/email-transport";

const FALLBACK_SENDER = "onboarding@resend.dev";

export class EmailUnavailable extends TranslatableError {
  constructor() {
    super("servidor.email", "naoConfigurado");
  }
}

function emailLayout(html: string, systemName: string): string {
  return `<div style="font:15px/1.6 -apple-system,Segoe UI,sans-serif;color:#151515;max-width:520px">${html}<p style="color:#777;font-size:13px;margin-top:32px">${systemName}</p></div>`;
}

export async function emailTransport(): Promise<EmailTransport> {
  return chooseTransport((await activeProvider("email"))?.values.apiKey);
}

export async function emailReady(): Promise<boolean> {
  return (await emailTransport()) === "resend";
}

export async function sendEmail(
  to: string,
  subject: string,
  html: string,
  options: { text?: string; requireProvider?: boolean; signature?: string } = {},
): Promise<EmailDelivery> {
  const email = await activeProvider("email");
  const apiKey = email?.values.apiKey;
  if (options.requireProvider && chooseTransport(apiKey) === "outbox") throw new EmailUnavailable();
  const systemName = options.signature?.trim() || (await generalConfig()).systemName;
  return deliverEmail(
    {
      from: email?.values.sender || process.env.EMAIL_FROM?.trim() || `${systemName} <${FALLBACK_SENDER}>`,
      to,
      subject,
      html: emailLayout(html, systemName),
      text: `${options.text ?? htmlToText(html)}\n\n${systemName}`,
    },
    { apiKey, outbox: outboxDir() },
  );
}
