import { randomUUID } from "node:crypto";
import { mkdir, writeFile } from "node:fs/promises";
import path from "node:path";

export type EmailAttachment = { filename: string; content: string };

export type EmailMessage = { from: string; to: string; subject: string; html: string; text: string; replyTo?: string; attachments?: EmailAttachment[] };

export type EmailTransport = "resend" | "outbox";

export type EmailDelivery = { transport: "resend" } | { transport: "outbox"; file: string | null };

export const RESEND_ENDPOINT = "https://api.resend.com/emails";
export const DEFAULT_OUTBOX_DIR = "dados/outbox";

const RESEND_TIMEOUT_MS = 15_000;

export function chooseTransport(apiKey: string | null | undefined): EmailTransport {
  return apiKey?.trim() ? "resend" : "outbox";
}

export function outboxDir(configured: string | undefined = process.env.EMAIL_OUTBOX_DIR, base: string = process.cwd()): string {
  return path.resolve(base, configured?.trim() || DEFAULT_OUTBOX_DIR);
}

export function outboxFileName(now: Date, id: string): string {
  return `${now.toISOString().replace(/[:.]/g, "-")}-${id}.json`;
}

export async function saveToOutbox(directory: string, message: EmailMessage, now = new Date()): Promise<string | null> {
  try {
    await mkdir(directory, { recursive: true, mode: 0o700 });
    const file = path.join(directory, outboxFileName(now, randomUUID().slice(0, 8)));
    await writeFile(file, `${JSON.stringify({ createdAt: now.toISOString(), ...message }, null, 2)}\n`, { mode: 0o600, flag: "wx" });
    return file;
  } catch (error) {
    console.error("[email] could not write to the outbox", error);
    return null;
  }
}

export async function sendWithResend(message: EmailMessage, apiKey: string, request: typeof fetch = fetch): Promise<void> {
  const response = await request(RESEND_ENDPOINT, {
    method: "POST",
    headers: { authorization: `Bearer ${apiKey}`, "content-type": "application/json" },
    body: JSON.stringify({
      from: message.from,
      to: [message.to],
      subject: message.subject,
      html: message.html,
      text: message.text,
      reply_to: message.replyTo,
      attachments: message.attachments,
    }),
    signal: AbortSignal.timeout(RESEND_TIMEOUT_MS),
  });
  if (!response.ok) throw new Error(`Resend answered ${response.status}: ${(await response.text()).slice(0, 200)}`);
}

export async function deliverEmail(
  message: EmailMessage,
  options: { apiKey: string | null | undefined; outbox: string; request?: typeof fetch; now?: Date },
): Promise<EmailDelivery> {
  if (chooseTransport(options.apiKey) === "resend") {
    await sendWithResend(message, (options.apiKey ?? "").trim(), options.request);
    return { transport: "resend" };
  }
  return { transport: "outbox", file: await saveToOutbox(options.outbox, message, options.now) };
}
