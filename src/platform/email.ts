import "server-only";

import { TranslatableError } from "@/platform/i18n/error";
import { activeProvider, configuredUrl, generalConfig } from "@/platform/config";
import { htmlToText } from "@/platform/email-content";
import { appLayout, clientLayout, senderAddress } from "@/platform/email-layout";
import { chooseTransport, deliverEmail, outboxDir, type EmailAttachment, type EmailDelivery, type EmailTransport } from "@/platform/email-transport";

const FALLBACK_SENDER = "onboarding@resend.dev";

export class EmailUnavailable extends TranslatableError {
  constructor() {
    super("servidor.email", "naoConfigurado");
  }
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
  options: { text?: string; requireProvider?: boolean; signature?: string; layout?: "app" | "client"; replyTo?: string; attachments?: EmailAttachment[] } = {},
): Promise<EmailDelivery> {
  const email = await activeProvider("email");
  const apiKey = email?.values.apiKey;
  if (options.requireProvider && chooseTransport(apiKey) === "outbox") throw new EmailUnavailable();
  const systemName = options.signature?.trim() || (await generalConfig()).systemName;
  const text = options.text ?? htmlToText(html);
  return deliverEmail(
    {
      from: senderAddress(systemName, email?.values.sender || process.env.EMAIL_FROM?.trim() || FALLBACK_SENDER),
      to,
      subject,
      html: options.layout === "client" ? clientLayout(html, systemName) : appLayout({ html, text, systemName, appUrl: await configuredUrl() }),
      text: `${text}\n\n${systemName}`,
      ...(options.replyTo ? { replyTo: options.replyTo } : {}),
      ...(options.attachments?.length ? { attachments: options.attachments } : {}),
    },
    { apiKey, outbox: outboxDir() },
  );
}
