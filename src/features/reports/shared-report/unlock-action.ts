"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";

import { requestIp } from "@/features/access/signup";
import { signValue, verifyPassword } from "@/platform/crypto/crypto";
import { db } from "@/platform/db/db";
import { limitExceeded } from "@/platform/rate-limit";

import { LOCK_COOKIE, UNLOCK_TRIES, UNLOCK_TRIES_PER_REPORT, UNLOCK_WINDOW_MS, attemptUnlock, reportPath, unlockCookie, unlockValue } from "./lock";
import { isShareToken } from "./share-token";

export type UnlockResult = { error: "wrong" | "throttled" } | null;

export async function unlockReport(_: UnlockResult, form: FormData): Promise<UnlockResult> {
  const token = form.get("token");
  const report = isShareToken(token) ? await db.clientReport.findUnique({ where: { token }, select: { id: true, passwordHash: true } }) : null;
  if (!report || !isShareToken(token)) return { error: "wrong" };
  if (!report.passwordHash) redirect(reportPath(token));
  const visitor = requestIp(await headers()) ?? "unknown";
  const outcome = await attemptUnlock({
    passwordHash: report.passwordHash,
    password: form.get("password"),
    throttled: () => limitExceeded("report-password", `${report.id}:${visitor}`, UNLOCK_TRIES, UNLOCK_WINDOW_MS) || limitExceeded("report-password-all", report.id, UNLOCK_TRIES_PER_REPORT, UNLOCK_WINDOW_MS),
    verify: verifyPassword,
  });
  if (outcome !== "open") return { error: outcome };
  const secure = process.env.NODE_ENV === "production" && !process.env.APP_URL?.startsWith("http://");
  (await cookies()).set(LOCK_COOKIE, await unlockValue(signValue, report), unlockCookie(token, secure));
  redirect(reportPath(token));
}
