import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, savedLocale } from "@/platform/i18n/locale";
import { canonicalAddress } from "@/features/site/canonical-host";
import { LANGUAGE_HEADER, legacyRedirect, localizedPath, localizedRoute, splitLanguage } from "@/features/site/locale-route";
import { CHOSEN_PACK_COOKIE, CHOSEN_PACK_SECONDS, SIGNUP_PATH, chosenPackParam } from "@/features/paywall/chosen-pack";
import { LEGACY_SESSION_COOKIE } from "@/features/access/cookies";
import { publicOrigin } from "@/features/site/public";
import { type ScriptPolicy, scriptPolicy, tellBrowser, tellPage } from "@/features/site/script-policy";
import { laxCookie } from "@/platform/auth/secure-cookies";
import { SIGNED_IN_COOKIE, SIGNED_IN_SECONDS, hasSessionCookie, signedInHint } from "@/platform/auth/session-cookie";
import { forwardToSite } from "@/platform/public-site/forward";

const ONE_YEAR = 60 * 60 * 24 * 365;

function redirectTo(request: NextRequest, path: string, status: 301 | 307 | 308) {
  const url = request.nextUrl.clone();
  url.pathname = path;
  return NextResponse.redirect(url, status);
}

function rememberChosenPack(request: NextRequest, route: string, response: NextResponse): NextResponse {
  const pack = route === SIGNUP_PATH ? chosenPackParam(request.nextUrl.searchParams.get("pack")) : null;
  if (pack) response.cookies.set(CHOSEN_PACK_COOKIE, pack, laxCookie(CHOSEN_PACK_SECONDS, { httpOnly: true }));
  return response;
}

function canonicalRedirect(request: NextRequest): NextResponse | null {
  const { pathname: path, search } = request.nextUrl;
  if (path.startsWith("/api/")) return null;
  const address = canonicalAddress({ origin: publicOrigin(), method: request.method, host: request.headers.get("host"), visitor: request.headers.get("cf-visitor"), path, search });
  return address ? NextResponse.redirect(address, 308) : null;
}

function route(request: NextRequest, policy: ScriptPolicy) {
  const path = request.nextUrl.pathname;
  const cabecalhos = new Headers(request.headers);
  cabecalhos.delete(LANGUAGE_HEADER);
  tellPage(cabecalhos, policy);
  const forward = { path, search: request.nextUrl.search, signedIn: hasSessionCookie((name) => request.cookies.has(name)) };

  const saved = savedLocale((name) => request.cookies.get(name)?.value);
  const legacy = legacyRedirect(path, isLocale(saved) ? saved : DEFAULT_LOCALE);
  if (legacy) {
    const response = redirectTo(request, legacy, 308);
    response.headers.set("Vary", "Cookie");
    return response;
  }

  const separated = splitLanguage(path);
  if (separated) {
    if (!localizedRoute(separated.rest)) return redirectTo(request, separated.rest, 307);
    cabecalhos.set(LANGUAGE_HEADER, separated.locale);
    const url = request.nextUrl.clone();
    url.pathname = separated.rest;
    forwardToSite(cabecalhos, forward);
    const response = NextResponse.rewrite(url, { request: { headers: cabecalhos } });
    if (!isLocale(request.cookies.get(LOCALE_COOKIE)?.value)) {
      response.cookies.set(LOCALE_COOKIE, separated.locale, laxCookie(ONE_YEAR));
    }
    return rememberChosenPack(request, separated.rest, response);
  }

  if (localizedRoute(path)) {
    if (isLocale(saved) && saved !== DEFAULT_LOCALE) {
      const response = redirectTo(request, localizedPath(path, saved), 307);
      response.headers.set("Vary", "Cookie");
      response.headers.set("Cache-Control", "private, no-store");
      return response;
    }
    cabecalhos.set(LANGUAGE_HEADER, DEFAULT_LOCALE);
  }
  forwardToSite(cabecalhos, forward);
  return rememberChosenPack(request, path, NextResponse.next({ request: { headers: cabecalhos } }));
}

function mirrorSignedIn(request: NextRequest, response: NextResponse) {
  const hint = signedInHint((name) => request.cookies.has(name), request.cookies.get(SIGNED_IN_COOKIE)?.value);
  if (hint === "set") response.cookies.set(SIGNED_IN_COOKIE, "1", laxCookie(SIGNED_IN_SECONDS));
  if (hint === "clear") response.cookies.delete(SIGNED_IN_COOKIE);
}

export function middleware(request: NextRequest) {
  const canonical = canonicalRedirect(request);
  if (canonical) return canonical;
  const policy = scriptPolicy();
  const response = route(request, policy);
  tellBrowser(response.headers, policy);
  mirrorSignedIn(request, response);
  if (request.cookies.has(LEGACY_SESSION_COOKIE)) response.cookies.delete(LEGACY_SESSION_COOKIE);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)", "/app/:path*"],
};
