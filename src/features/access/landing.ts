import "server-only";

import { cookies } from "next/headers";

import { returnAfterSignIn } from "@/features/mcp-auth/return-path";
import { PAYWALL_PATH } from "@/features/paywall/rule";
import { accountLocked, firstScreenPath } from "@/features/paywall/store";
import { signedInUser } from "@/platform/auth/session";

import { INVITE_COOKIE } from "./cookies";

export async function landingPath(): Promise<string> {
  const store = await cookies();
  if (store.has(INVITE_COOKIE)) store.delete(INVITE_COOKIE);
  const user = await signedInUser();
  if (!user) return "/login";
  const fallback = (await accountLocked(user.accountId)) ? PAYWALL_PATH : await firstScreenPath(user.accountId);
  return returnAfterSignIn(fallback);
}
