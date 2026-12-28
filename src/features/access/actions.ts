"use server";

import { cookies, headers } from "next/headers";
import { redirect } from "next/navigation";
import { getLocale } from "next-intl/server";

import { localizedPath } from "@/platform/i18n/locale-route";
import { GOOGLE_PROVIDER } from "@/platform/auth/better-auth";
import { laxCookie } from "@/platform/auth/secure-cookies";
import { authServer } from "@/platform/auth/server";
import { endSession } from "@/platform/auth/session";
import { LOCALE_COOKIE, parseLocale } from "@/platform/i18n/locale";

import { INVITE_COOKIE, INVITE_COOKIE_SECONDS } from "@/platform/auth/cookies";
import { openInvite } from "@/features/team/team";
import { SIGNED_IN_PATH, signInIntent, signInErrorPage } from "./intent";

const INVITE_COOKIE_OPTIONS = { path: "/", maxAge: INVITE_COOKIE_SECONDS, sameSite: "lax", httpOnly: true } as const;
const LOCALE_SECONDS = 60 * 60 * 24 * 365;

export async function continueWithGoogle(form: FormData): Promise<void> {
  const intent = signInIntent(form.get("intent"), form.get("invite"));
  const locale = parseLocale(await getLocale());
  const errorPage = localizedPath(signInErrorPage(intent), locale);
  const store = await cookies();
  store.set(LOCALE_COOKIE, locale, laxCookie(LOCALE_SECONDS));
  if (intent.kind === "invite") store.set(INVITE_COOKIE, intent.token, INVITE_COOKIE_OPTIONS);
  else if (store.has(INVITE_COOKIE)) store.delete(INVITE_COOKIE);
  const started = await authServer()
    .api.signInSocial({
      body: { provider: GOOGLE_PROVIDER, callbackURL: SIGNED_IN_PATH, newUserCallbackURL: SIGNED_IN_PATH, errorCallbackURL: errorPage },
      headers: await headers(),
    })
    .catch((error: unknown) => {
      console.error("[access] Google sign-in did not start", error);
      return null;
    });
  redirect(started?.url ?? `${errorPage}?error=failed`);
}

export async function keepInvite(token: string): Promise<boolean> {
  if (!(await openInvite(token))) return false;
  (await cookies()).set(INVITE_COOKIE, token, INVITE_COOKIE_OPTIONS);
  return true;
}

export async function signOut() {
  await endSession();
  redirect("/login");
}
