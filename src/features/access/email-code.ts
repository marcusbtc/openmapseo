import "server-only";

import { isIPv6 } from "node:net";

import { APIError } from "better-auth/api";

import type { PrismaClient } from "@/generated/prisma/client";
import { displayName, type Provisioning } from "@/platform/auth/better-auth";
import type { EmailCode } from "@/platform/auth/email-code-plugin";
import { emailReady, sendEmail } from "@/platform/email";
import { composeEmail } from "@/platform/email-content";
import { translator } from "@/platform/i18n/translator";
import { limitExceeded } from "@/platform/rate-limit";

import { EMAIL_CODE_BUSY, EMAIL_CODE_LIMITS, mailboxOf, type EmailCodeLimit } from "./email-sign-in";
import { requestIp, signupOpen } from "./signup";

const IPV6_GROUPS = 8;
const IPV6_NETWORK_GROUPS = 4;

function spend(limit: EmailCodeLimit, key: string): void {
  if (!limitExceeded(limit.bucket, key, limit.max, limit.windowMs)) return;
  throw new APIError("TOO_MANY_REQUESTS", { code: EMAIL_CODE_BUSY, message: "Too many sign-in codes or tries for this address or network. Try again later." });
}

function ipv6Network(ip: string): string {
  const [head = "", tail] = new URL(`http://[${ip}]`).hostname.slice(1, -1).split("::");
  const left = head.split(":").filter(Boolean);
  const right = (tail ?? "").split(":").filter(Boolean);
  const zeros = Array<string>(Math.max(0, IPV6_GROUPS - left.length - right.length)).fill("0");
  return `${[...left, ...zeros, ...right].slice(0, IPV6_NETWORK_GROUPS).join(":")}::/64`;
}

export function networkOf(ip: string): string {
  const plain = ip.replace(/^::ffff:(?=\d+\.)/i, "").replace(/%.*$/, "");
  return isIPv6(plain) ? ipv6Network(plain) : plain;
}

function networkOfRequest(headers: Headers | null): string {
  const ip = headers ? requestIp(headers) : null;
  return ip ? networkOf(ip) : "direct";
}

async function deliver(mail: { email: string; code: string; known: boolean; locale: string | null }): Promise<void> {
  const t = translator(mail.locale, "acesso");
  const kind = mail.known ? "emailMail" : "emailNew";
  const content = composeEmail(t(`${kind}Subject`), [t(`${kind}Body`), { code: mail.code }, t(`${kind}Foot`)]);
  await sendEmail(mail.email, content.subject, content.html, { text: content.text, requireProvider: process.env.NODE_ENV === "production" });
}

export function createEmailCode(db: PrismaClient, provisioning: Pick<Provisioning, "refusal">): EmailCode {
  async function send({ email, locale, headers }: Parameters<EmailCode["send"]>[0], issue: () => Promise<string>): Promise<void> {
    if (!(await emailSignInAvailable())) throw new APIError("SERVICE_UNAVAILABLE", { code: "email_unavailable", message: "This server cannot send sign-in codes by email." });
    const network = networkOfRequest(headers);
    const mailbox = mailboxOf(email);
    spend(EMAIL_CODE_LIMITS.ip, network);
    spend(EMAIL_CODE_LIMITS.ipDay, network);
    spend(EMAIL_CODE_LIMITS.mailbox, mailbox);
    spend(EMAIL_CODE_LIMITS.mailboxDay, mailbox);
    const known = (await db.user.findUnique({ where: { email }, select: { id: true } })) !== null;
    const refused = !known && (await provisioning.refusal({ email, name: displayName("", email) }, null)) !== null;
    if (!known && !refused) spend(EMAIL_CODE_LIMITS.newPeople, "everyone");
    const code = await issue();
    if (refused) return;
    const delivery = deliver({ email, code, known, locale });
    if (signupOpen()) return delivery;
    void delivery.catch((error: unknown) => console.error("[access] a sign-in code email was not delivered:", error instanceof Error ? error.message : "unknown error"));
  }

  function admitCheck({ email, headers }: Parameters<EmailCode["admitCheck"]>[0]): void {
    const network = networkOfRequest(headers);
    spend(EMAIL_CODE_LIMITS.checkIp, network);
    spend(EMAIL_CODE_LIMITS.checkIpDay, network);
    spend(EMAIL_CODE_LIMITS.checkMailbox, mailboxOf(email));
  }

  return { send, admitCheck };
}

export async function emailSignInAvailable(): Promise<boolean> {
  return process.env.NODE_ENV !== "production" || (await emailReady());
}
