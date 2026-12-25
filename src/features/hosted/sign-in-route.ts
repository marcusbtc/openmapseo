import "server-only";

import { NextResponse } from "next/server";

import { userIsAdmin } from "@/features/admin/admin-access";
import { redirectWithNotice, type ConnectionNotice } from "@/features/connections/connect-route";
import { decryptSecret, encryptSecret } from "@/platform/ai/vault";
import { publicUrl } from "@/platform/config";
import { hostedOffered } from "@/platform/hosted/address";
import { isPendingSignIn, SIGN_IN_MS, type PendingSignIn } from "@/platform/hosted/sign-in";
import { serverTranslation } from "@/platform/i18n/server";

import { HOSTED_ROUTE } from "./paths";

const COOKIE = "app_hosted_sign_in";
const SETTINGS = "/app/settings";

export async function installAddress(request?: Request): Promise<string> {
  return (process.env.OAUTH_BASE_URL?.trim() || (await publicUrl(request))).replace(/\/+$/, "");
}

export function returnAddress(address: string): string {
  return `${address}${HOSTED_ROUTE}/callback`;
}

export async function backToSettings(notice: ConnectionNotice, request: Request): Promise<NextResponse> {
  const response = await redirectWithNotice(notice, request, SETTINGS);
  response.cookies.delete({ name: COOKIE, path: HOSTED_ROUTE });
  return response;
}

export async function refusalOf(request: Request): Promise<NextResponse | null> {
  if (hostedOffered() && (await userIsAdmin())) return null;
  const t = await serverTranslation("app.hosted.notice");
  return backToSettings({ ok: false, message: t(hostedOffered() ? "adminOnly" : "off") }, request);
}

export function keepSignIn(response: NextResponse, pending: PendingSignIn): void {
  response.cookies.set(COOKIE, encryptSecret(JSON.stringify(pending)), { httpOnly: true, secure: pending.returnTo.startsWith("https://"), sameSite: "lax", path: HOSTED_ROUTE, maxAge: SIGN_IN_MS / 1000 });
}

export function keptSignIn(request: { cookies: { get(name: string): { value: string } | undefined } }): PendingSignIn | null {
  const raw = request.cookies.get(COOKIE)?.value;
  if (!raw) return null;
  try {
    const pending: unknown = JSON.parse(decryptSecret(raw));
    return isPendingSignIn(pending) ? pending : null;
  } catch {
    return null;
  }
}
