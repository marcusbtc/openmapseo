import "server-only";

import { chargedWork } from "@/features/gbp/charged-work";
import { repeatableCharge } from "@/features/gbp/credit-charge";
import { quote } from "@/features/gbp/prices";
import { db } from "@/platform/db/db";
import { emailReady, EmailUnavailable, sendEmail } from "@/platform/email";

export const ALERT_EMAIL_ITEM = "alertEmail" as const;
export const NO_CREDITS = "no_credits";
const SPEND_WINDOW_MS = 30 * 86_400_000;

export type EmailDeps = { ready: () => Promise<boolean>; send: (to: string, subject: string, html: string) => Promise<unknown> };
export type EmailOutcome = { sent: number; charged: number; unpaid: number; errors: string[] };

export const liveEmailDeps: EmailDeps = {
  ready: emailReady,
  send: (to, subject, html) => sendEmail(to, subject, html, { requireProvider: true }),
};

export function alertEmailPrice(): number {
  return quote(ALERT_EMAIL_ITEM);
}

const reasonOf = (error: unknown) => (error instanceof Error ? error.message.slice(0, 160) : "failed");

export async function sendPaidEmails(accountId: string, recipients: readonly string[], email: { subject: string; html: string; reference: string }, deps: EmailDeps = liveEmailDeps): Promise<EmailOutcome> {
  const outcome: EmailOutcome = { sent: 0, charged: 0, unpaid: 0, errors: [] };
  if (!recipients.length) return outcome;
  if (!(await deps.ready())) return { ...outcome, errors: [reasonOf(new EmailUnavailable())] };
  for (const [index, to] of recipients.entries()) {
    const done = await chargedWork(
      repeatableCharge({ accountId, item: ALERT_EMAIL_ITEM, reference: `alert-email:${email.reference}:${index + 1}`, source: "real" }),
      () => ({ ok: false as const, failure: null }),
      async ({ charged }) => {
        const failure = await deps.send(to, email.subject, email.html).then(() => null, reasonOf);
        return failure === null ? { ok: true as const, charged } : { ok: false as const, failure };
      },
    );
    if (done.ok) {
      outcome.sent += 1;
      outcome.charged += done.charged;
    } else if (done.failure === null) return { ...outcome, unpaid: recipients.length - index, errors: [...outcome.errors, NO_CREDITS] };
    else outcome.errors.push(`${to}: ${done.failure}`);
  }
  return outcome;
}

export async function alertEmailSpend(accountId: string, now = new Date()): Promise<number> {
  const total = await db.creditMovement.aggregate({ where: { accountId, item: ALERT_EMAIL_ITEM, createdAt: { gte: new Date(now.getTime() - SPEND_WINDOW_MS) } }, _sum: { credits: true } });
  return Math.max(0, -(total._sum.credits ?? 0));
}
