import type { NextRequest, NextResponse } from "next/server";

import { CHOSEN_PACK_COOKIE, CHOSEN_PACK_SECONDS, SIGNUP_PATH, chosenPackParam } from "@/features/paywall/chosen-pack";
import { laxCookie } from "@/platform/auth/secure-cookies";

export function rememberChosenOffer(request: NextRequest, route: string, response: NextResponse): NextResponse {
  const pack = route === SIGNUP_PATH ? chosenPackParam(request.nextUrl.searchParams.get("pack")) : null;
  if (pack) response.cookies.set(CHOSEN_PACK_COOKIE, pack, laxCookie(CHOSEN_PACK_SECONDS, { httpOnly: true }));
  return response;
}
