import "server-only";

import { cookies } from "next/headers";
import { NextResponse, type NextRequest } from "next/server";

import { isGoogleSignInEnabled } from "@/platform/auth/google-sign-in";
import { signupOpen } from "@/platform/auth/signup";
import { isOAuthEnabled } from "@/platform/google-connection/oauth";
import { publicUrl } from "@/platform/config";

import { authorizeParams } from "./consent-query";
import { readConnectTicket } from "./connect-ticket";
import { AUTHORIZE_PATH, GOOGLE_CONNECT_PATH, GOOGLE_CONNECTED_PATH, GOOGLE_TARGET } from "@/platform/auth/agents/paths";
import { signedInPerson } from "./person";
import { rememberReturn } from "./return-path";
import { safeReturnPath, signInDestination } from "./return-rule";

const AGENT_CONNECT_COOKIE = "oms_agent_google_connect";
const AGENT_CONNECT_COOKIE_PATH = "/api/app/connect";
const AGENT_CONNECT_SECONDS = 15 * 60;

export type ConnectedState = "done" | "expired" | "account" | "role" | "disabled";

async function baseOf(request: Request): Promise<string> {
  return (process.env.OAUTH_BASE_URL?.trim() || (await publicUrl(request))).replace(/\/+$/, "");
}

export async function startAgentGoogleConnect(request: NextRequest): Promise<NextResponse> {
  const base = await baseOf(request);
  const secure = base.startsWith("https://");
  const ticket = request.nextUrl.searchParams.get("t");
  const finish = (state: ConnectedState) => NextResponse.redirect(`${base}${GOOGLE_CONNECTED_PATH}?state=${state}`, 303);
  if (!isOAuthEnabled(GOOGLE_TARGET)) return finish("disabled");
  const accountId = await readConnectTicket(ticket);
  if (!accountId || !ticket) return finish("expired");
  const person = await signedInPerson();
  if (!person) {
    const response = NextResponse.redirect(`${base}/login`, 303);
    rememberReturn(response, `${GOOGLE_CONNECT_PATH}?t=${encodeURIComponent(ticket)}`, secure);
    return response;
  }
  if (person.accountId !== accountId) return finish("account");
  if (!person.mayConnect) return finish("role");
  const response = NextResponse.redirect(`${base}${AGENT_CONNECT_COOKIE_PATH}/${GOOGLE_TARGET}`, 303);
  response.cookies.set(AGENT_CONNECT_COOKIE, "1", { httpOnly: true, sameSite: "lax", secure, path: AGENT_CONNECT_COOKIE_PATH, maxAge: AGENT_CONNECT_SECONDS });
  return response;
}

export async function agentConnectDestination(request: NextRequest): Promise<string | null> {
  if (!request.cookies.get(AGENT_CONNECT_COOKIE)) return null;
  (await cookies()).delete({ name: AGENT_CONNECT_COOKIE, path: AGENT_CONNECT_COOKIE_PATH });
  return GOOGLE_CONNECTED_PATH;
}

export function handoffReturn(params: URLSearchParams): string | null {
  if (params.get("sig")) return safeReturnPath(`${AUTHORIZE_PATH}?${authorizeParams(params).toString()}`);
  return safeReturnPath(params.get("next"));
}

export async function signInHandoff(request: NextRequest): Promise<NextResponse> {
  const base = (await publicUrl(request)).replace(/\/+$/, "");
  const params = request.nextUrl.searchParams;
  const next = handoffReturn(params);
  const wantsLogin = params.get("to") === "login";
  const destination = signInDestination(Boolean(next), signupOpen() && isGoogleSignInEnabled(), wantsLogin);
  const response = NextResponse.redirect(`${base}${destination}`, 303);
  if (next) rememberReturn(response, next, base.startsWith("https://"));
  return response;
}
