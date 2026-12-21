import "server-only";

import { APIError } from "better-auth/api";

import type { PrismaClient } from "@/generated/prisma/client";
import type { EmailLink } from "@/platform/auth/better-auth";
import { publicUrl } from "@/platform/config";
import { emailReady, sendEmail } from "@/platform/email";
import { composeEmail } from "@/platform/email-content";
import { translator } from "@/platform/i18n/translator";
import { limitExceeded } from "@/platform/rate-limit";

import { EMAIL_LINK_BUSY, EMAIL_LINK_LIMITS, signInLinkUrl } from "./email-sign-in";
import { requestIp } from "./signup";

export function createEmailLink(db: PrismaClient): EmailLink {
  async function send({ email, token, locale, headers }: Parameters<EmailLink["send"]>[0]): Promise<void> {
    const ip = (headers ? requestIp(headers) : null) ?? "direct";
    const overIp = limitExceeded(EMAIL_LINK_LIMITS.ip.bucket, ip, EMAIL_LINK_LIMITS.ip.max, EMAIL_LINK_LIMITS.ip.windowMs);
    const overAddress = limitExceeded(EMAIL_LINK_LIMITS.address.bucket, email, EMAIL_LINK_LIMITS.address.max, EMAIL_LINK_LIMITS.address.windowMs);
    if (overIp || overAddress) throw new APIError("TOO_MANY_REQUESTS", { code: EMAIL_LINK_BUSY, message: "Too many sign-in links for this address or network. Try again later." });
    const person = await db.user.findUnique({ where: { email }, select: { id: true } });
    if (!person) return;
    const t = translator(locale, "acesso");
    const link = signInLinkUrl(await publicUrl(), token);
    const mail = composeEmail(t("emailMailSubject"), [t("emailMailBody"), { link }, t("emailMailFoot")]);
    await sendEmail(email, mail.subject, mail.html, { text: mail.text });
  }

  return { send };
}

export async function emailSignInAvailable(): Promise<boolean> {
  return process.env.NODE_ENV !== "production" || (await emailReady());
}
