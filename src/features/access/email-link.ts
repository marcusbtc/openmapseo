import "server-only";

import { APIError } from "better-auth/api";

import type { PrismaClient } from "@/generated/prisma/client";
import { displayName, type EmailLink, type Provisioning } from "@/platform/auth/better-auth";
import { publicUrl } from "@/platform/config";
import { emailReady, sendEmail } from "@/platform/email";
import { composeEmail } from "@/platform/email-content";
import { parseLocale } from "@/platform/i18n/locale";
import { translator } from "@/platform/i18n/translator";
import { limitExceeded } from "@/platform/rate-limit";

import { EMAIL_LINK_BUSY, EMAIL_LINK_LIMITS, mailboxOf, signInLinkUrl, type EmailLinkLimit } from "./email-sign-in";
import { requestIp } from "./signup";

function spend(limit: EmailLinkLimit, key: string): void {
  if (!limitExceeded(limit.bucket, key, limit.max, limit.windowMs)) return;
  throw new APIError("TOO_MANY_REQUESTS", { code: EMAIL_LINK_BUSY, message: "Too many sign-in links for this address or network. Try again later." });
}

export function createEmailLink(db: PrismaClient, provisioning: Pick<Provisioning, "refusal">): EmailLink {
  async function send({ email, token, locale, headers }: Parameters<EmailLink["send"]>[0]): Promise<void> {
    const ip = (headers ? requestIp(headers) : null) ?? "direct";
    const mailbox = mailboxOf(email);
    spend(EMAIL_LINK_LIMITS.ip, ip);
    spend(EMAIL_LINK_LIMITS.ipDay, ip);
    spend(EMAIL_LINK_LIMITS.mailbox, mailbox);
    spend(EMAIL_LINK_LIMITS.mailboxDay, mailbox);
    const known = (await db.user.findUnique({ where: { email }, select: { id: true } })) !== null;
    if (!known) {
      if (await provisioning.refusal({ email, name: displayName("", email) }, null)) return;
      spend(EMAIL_LINK_LIMITS.newPeople, "everyone");
    }
    const t = translator(locale, "acesso");
    const link = signInLinkUrl(await publicUrl(), token, parseLocale(locale ?? undefined));
    const mail = known
      ? composeEmail(t("emailMailSubject"), [t("emailMailBody"), { link }, t("emailMailFoot")])
      : composeEmail(t("emailNewSubject"), [t("emailNewBody"), { link }, t("emailNewFoot")]);
    await sendEmail(email, mail.subject, mail.html, { text: mail.text, requireProvider: process.env.NODE_ENV === "production" });
  }

  return { send };
}

export async function emailSignInAvailable(): Promise<boolean> {
  return process.env.NODE_ENV !== "production" || (await emailReady());
}
