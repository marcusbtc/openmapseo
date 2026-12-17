import "server-only";

import { cookies } from "next/headers";

import { signValue } from "@/platform/crypto/crypto";

import { LOCK_COOKIE, isUnlocked, type Lockable } from "./lock";

export async function reportUnlocked(report: Lockable): Promise<boolean> {
  if (!report.passwordHash) return true;
  return isUnlocked(signValue, report, (await cookies()).get(LOCK_COOKIE)?.value);
}
