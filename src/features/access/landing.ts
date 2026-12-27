import "server-only";

import { cookies } from "next/headers";

import { returnAfterSignIn } from "@/features/mcp-auth/return-path";
import { signedInUser } from "@/platform/auth/session";
import { accountLocked, LOCKED_PATH } from "@/platform/selling/account";

import { INVITE_COOKIE } from "@/platform/auth/cookies";
import { firstScreenPath } from "./first-screen";

export async function landingPath(): Promise<string> {
  const store = await cookies();
  if (store.has(INVITE_COOKIE)) store.delete(INVITE_COOKIE);
  const user = await signedInUser();
  if (!user) return "/login";
  const fallback = (await accountLocked(user.accountId)) ? LOCKED_PATH : await firstScreenPath(user.accountId);
  return returnAfterSignIn(fallback);
}
