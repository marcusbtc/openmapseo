import { NextResponse } from "next/server";
import type { NextRequest } from "next/server";

import { DEFAULT_LOCALE, LOCALE_COOKIE, isLocale, savedLocale } from "@/platform/i18n/locale";
import { LANGUAGE_HEADER, legacyRedirect, localizedPath, localizedRoute, splitLanguage } from "@/features/site/locale-route";
import { CHOSEN_PACK_COOKIE, CHOSEN_PACK_SECONDS, SIGNUP_PATH, chosenPackParam } from "@/features/paywall/chosen-pack";
import { LEGACY_SESSION_COOKIE } from "@/features/access/cookies";
import { SITE_ASSET_PREFIX, SITE_HOME_ROUTE, siteOrigin } from "@/features/site/site-server";
import { laxCookie } from "@/platform/auth/secure-cookies";
import { SIGNED_IN_COOKIE, SIGNED_IN_SECONDS, signedInHint } from "@/platform/auth/session-cookie";

const ONE_YEAR = 60 * 60 * 24 * 365;

function redirectTo(request: NextRequest, path: string, status: 301 | 307 | 308) {
  const url = request.nextUrl.clone();
  url.pathname = path;
  return NextResponse.redirect(url, status);
}

function servedBySite(request: NextRequest, route: string, headers: Headers): NextResponse | null {
  if (route !== "/" || !siteOrigin()) return null;
  const url = request.nextUrl.clone();
  url.pathname = SITE_HOME_ROUTE;
  return NextResponse.rewrite(url, { request: { headers } });
}

function siteAsset(request: NextRequest): NextResponse | null {
  const origin = siteOrigin();
  const { pathname, search } = request.nextUrl;
  return origin && pathname.startsWith(SITE_ASSET_PREFIX) ? NextResponse.rewrite(new URL(`${pathname}${search}`, origin)) : null;
}

function rememberChosenPack(request: NextRequest, route: string, response: NextResponse): NextResponse {
  const pack = route === SIGNUP_PATH ? chosenPackParam(request.nextUrl.searchParams.get("pack")) : null;
  if (pack) response.cookies.set(CHOSEN_PACK_COOKIE, pack, laxCookie(CHOSEN_PACK_SECONDS, { httpOnly: true }));
  return response;
}

function route(request: NextRequest) {
  const path = request.nextUrl.pathname;
  const cabecalhos = new Headers(request.headers);
  cabecalhos.delete(LANGUAGE_HEADER);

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
    const response = servedBySite(request, separated.rest, cabecalhos) ?? NextResponse.rewrite(url, { request: { headers: cabecalhos } });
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
    const site = servedBySite(request, path, cabecalhos);
    if (site) return site;
  }
  return rememberChosenPack(request, path, NextResponse.next({ request: { headers: cabecalhos } }));
}

function mirrorSignedIn(request: NextRequest, response: NextResponse) {
  const hint = signedInHint((name) => request.cookies.has(name), request.cookies.get(SIGNED_IN_COOKIE)?.value);
  if (hint === "set") response.cookies.set(SIGNED_IN_COOKIE, "1", laxCookie(SIGNED_IN_SECONDS));
  if (hint === "clear") response.cookies.delete(SIGNED_IN_COOKIE);
}

export function middleware(request: NextRequest) {
  const asset = siteAsset(request);
  if (asset) return asset;
  const response = route(request);
  mirrorSignedIn(request, response);
  if (request.cookies.has(LEGACY_SESSION_COOKIE)) response.cookies.delete(LEGACY_SESSION_COOKIE);
  return response;
}

export const config = {
  matcher: ["/((?!_next/static|_next/image|favicon.ico|.*\\..*).*)", "/_astro/:path*"],
};
