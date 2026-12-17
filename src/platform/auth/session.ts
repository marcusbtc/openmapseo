import "server-only";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { cache } from "react";

import { isInstalled } from "@/platform/config";
import { db } from "@/platform/db/db";
import { PAYWALL_PATH } from "@/features/paywall/rule";
import { accountLocked } from "@/features/paywall/store";

import { authServer } from "./server";

export type SignedInUser = { id: string; nome: string; email: string; accountId: string };

export const signedInUser = cache(async (): Promise<SignedInUser | null> => {
  const found = await authServer()
    .api.getSession({ headers: await headers() })
    .catch(() => null);
  if (!found) return null;
  const user = await db.user.findUnique({ where: { id: found.user.id }, select: { id: true, name: true, email: true, accountId: true } });
  if (!user) return null;
  return { id: user.id, nome: user.name, email: user.email, accountId: user.accountId };
});

export const sessionUser = cache(async () => {
  const user = await signedInUser();
  if (user && (await accountLocked(user.accountId))) redirect(PAYWALL_PATH);
  return user;
});

export async function requireUser() {
  const user = await sessionUser();
  if (user) return user;
  if (!(await isInstalled())) redirect("/setup");
  redirect("/login");
}

export async function endSession(): Promise<void> {
  const auth = authServer();
  await auth.api.signOut({ headers: await headers() }).catch(() => null);
  const names = (await auth.$context).authCookies;
  const store = await cookies();
  for (const cookie of [names.sessionToken, names.sessionData, names.dontRememberToken]) {
    if (store.has(cookie.name)) store.set(cookie.name, "", { path: "/", maxAge: 0, secure: cookie.name.startsWith("__Secure-"), httpOnly: true, sameSite: "lax" });
  }
}
