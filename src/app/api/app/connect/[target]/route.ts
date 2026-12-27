import { NextResponse } from "next/server";

import { serverTranslation } from "@/platform/i18n/server";
import { publicUrl } from "@/platform/config";
import { authorizationUrl, isOAuthEnabled, isOAuthTarget, newOAuthState } from "@/platform/google-connection/oauth";
import { canonicalHostRedirect } from "@/platform/google-connection/oauth-targets";
import { redirectWithNotice, saveOAuthState, sessionOwner } from "@/features/connections/connect-route";

export const dynamic = "force-dynamic";

export async function GET(request: Request, { params }: { params: Promise<{ target: string }> }) {
  const { target } = await params;
  const t = await serverTranslation("servidor.connect");
  if (!isOAuthTarget(target) || !isOAuthEnabled(target)) return redirectWithNotice({ ok: false, message: t("desligada") }, request);

  const base = process.env.OAUTH_BASE_URL?.trim() || (await publicUrl(request));
  const canonical = canonicalHostRedirect(request.url, request.headers.get("x-forwarded-host") ?? request.headers.get("host"), base);
  if (canonical) return NextResponse.redirect(canonical, 307);

  const owner = await sessionOwner();
  if ("error" in owner) {
    if (owner.error === "login") return NextResponse.redirect(`${base}/login`, 303);
    return redirectWithNotice({ ok: false, message: t(owner.error === "role" ? "soDono" : "semConta") }, request);
  }

  const oauth = newOAuthState(target, owner.accountId, base);
  const response = NextResponse.redirect(authorizationUrl(oauth), 303);
  saveOAuthState(response, oauth);
  return response;
}
