import { NextResponse } from "next/server";

import { canonicalHostRedirect } from "@/features/connections/oauth-targets";
import { backToSettings, HOSTED_ROUTE, installAddress, keepSignIn, refusalOf } from "@/features/hosted/sign-in-route";
import { generalConfig } from "@/platform/config";
import { mayReturnTo, startSignIn } from "@/platform/hosted/sign-in";
import { serverTranslation } from "@/platform/i18n/server";

export const dynamic = "force-dynamic";

export async function GET(request: Request) {
  const address = await installAddress(request);
  const canonical = canonicalHostRedirect(request.url, request.headers.get("x-forwarded-host") ?? request.headers.get("host"), address);
  if (canonical) return NextResponse.redirect(canonical, 307);
  const refusal = await refusalOf(request);
  if (refusal) return refusal;
  const t = await serverTranslation("app.hosted.notice");
  const returnTo = `${address}${HOSTED_ROUTE}/callback`;
  if (!mayReturnTo(returnTo)) return backToSettings({ ok: false, message: t("useKey") }, request);
  const { systemName } = await generalConfig();
  const started = await startSignIn(`${systemName} (${new URL(address).host})`, returnTo);
  if (!started) return backToSettings({ ok: false, message: t("down") }, request);
  const response = NextResponse.redirect(started.url, 303);
  keepSignIn(response, started.pending);
  return response;
}
