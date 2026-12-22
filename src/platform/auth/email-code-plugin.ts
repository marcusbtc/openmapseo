import { createHmac } from "node:crypto";

import type { BetterAuthPlugin } from "better-auth";
import { APIError, createAuthEndpoint, createAuthMiddleware, formCsrfMiddleware } from "better-auth/api";
import { emailOTP } from "better-auth/plugins/email-otp";
import { z } from "zod";

import { EMAIL_CODE_LENGTH, EMAIL_CODE_SECONDS, EMAIL_CODE_TRIES } from "@/features/access/email-sign-in";

export const EMAIL_CODE_METHOD = "email-otp";
export const EMAIL_CODE_SEND_PATH = "/email-code/send";
export const EMAIL_CODE_CHECK_PATH = "/sign-in/email-otp";

export type EmailCode = {
  send(request: { email: string; locale: string | null; headers: Headers | null }, issue: () => Promise<string>): Promise<void>;
  admitCheck(request: { email: string; headers: Headers | null }): void;
};

const address = z.string().max(254).trim().toLowerCase().pipe(z.email());
const sendBody = z.object({ email: address, locale: z.string().max(20).optional() });
const checkBody = z.strictObject({ email: address, otp: z.string().length(EMAIL_CODE_LENGTH).regex(/^\d+$/) });

export function emailCodePlugin(emailCode: EmailCode, secret: string) {
  const codes = emailOTP({
    otpLength: EMAIL_CODE_LENGTH,
    expiresIn: EMAIL_CODE_SECONDS,
    allowedAttempts: EMAIL_CODE_TRIES,
    storeOTP: { hash: async (code) => createHmac("sha256", secret).update(`email-code:${code}`).digest("hex") },
    sendVerificationOTP: async () => {},
  });

  const sendEmailCode = createAuthEndpoint(EMAIL_CODE_SEND_PATH, { method: "POST", body: sendBody, use: [formCsrfMiddleware] }, async (ctx) => {
    const { email, locale } = ctx.body;
    await emailCode.send({ email, locale: locale ?? null, headers: ctx.request?.headers ?? ctx.headers ?? null }, () =>
      codes.endpoints.createVerificationOTP({ context: ctx.context, body: { email, type: "sign-in" } }),
    );
    return ctx.json({ success: true });
  });

  const admitCheck = createAuthMiddleware(async (ctx) => {
    const attempt = checkBody.safeParse(ctx.body);
    if (!attempt.success) throw new APIError("BAD_REQUEST", { code: "VALIDATION_ERROR", message: "Send only an email and a six-digit code." });
    emailCode.admitCheck({ email: attempt.data.email, headers: ctx.request?.headers ?? ctx.headers ?? null });
  });

  return {
    id: "email-code",
    endpoints: { sendEmailCode, signInEmailOTP: codes.endpoints.signInEmailOTP },
    hooks: { before: [{ matcher: (ctx) => ctx.path === EMAIL_CODE_CHECK_PATH, handler: admitCheck }] },
  } satisfies BetterAuthPlugin;
}
