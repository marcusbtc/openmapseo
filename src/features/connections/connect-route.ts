import "server-only";

import { NextResponse } from "next/server";

import { auth } from "@/platform/auth/auth";
import { hasPermission } from "@/features/team/scope";
import { decryptSecret, encryptSecret } from "@/platform/ai/vault";
import { publicUrl } from "@/platform/config";
import { isOAuthTarget, type OAuthState } from "@/platform/google-connection/oauth";

export const OAUTH_COOKIE = "app_oauth";
const OAUTH_COOKIE_PATH = "/api/app/connect";
const STATE_TTL_MS = 10 * 60_000;
const NOTICE_TTL_MS = 5 * 60_000;
const MAX_NOTICE_LENGTH = 400;

export async function sessionOwner(): Promise<{ accountId: string } | { error: "login" | "role" | "account" }> {
  const session = await auth();
  if (!session?.user) return { error: "login" };
  const role = session.user.role;
  if (role !== "CLIENT_ADMIN" && role !== "SUPER_ADMIN") return { error: "role" };
  if (!session.user.accountId) return { error: "account" };
  if (!(await hasPermission("gerirConta"))) return { error: "role" };
  return { accountId: session.user.accountId };
}

export function saveOAuthState(response: NextResponse, oauth: OAuthState): void {
  response.cookies.set(OAUTH_COOKIE, encryptSecret(JSON.stringify(oauth)), {
    httpOnly: true,
    secure: oauth.base.startsWith("https://"),
    sameSite: "lax",
    path: OAUTH_COOKIE_PATH,
    maxAge: STATE_TTL_MS / 1000,
  });
}

function isFreshState(value: unknown): value is OAuthState {
  if (!value || typeof value !== "object") return false;
  const oauth = value as Partial<OAuthState>;
  return (
    isOAuthTarget(oauth.target) &&
    typeof oauth.state === "string" &&
    typeof oauth.verifier === "string" &&
    typeof oauth.base === "string" &&
    typeof oauth.createdAt === "number" &&
    Date.now() - oauth.createdAt <= STATE_TTL_MS
  );
}

export function readOAuthState(raw: string | undefined): OAuthState | null {
  if (!raw) return null;
  try {
    const parsed: unknown = JSON.parse(decryptSecret(raw));
    return isFreshState(parsed) ? parsed : null;
  } catch {
    return null;
  }
}

export type ConnectionNotice = { ok: boolean; message: string };

export async function redirectWithNotice(notice: ConnectionNotice, request?: Request, destination = "/app/connections"): Promise<NextResponse> {
  const base = process.env.OAUTH_BASE_URL?.trim().replace(/\/+$/, "") || (await publicUrl(request));
  const url = new URL(`${base}${destination}`);
  url.searchParams.set("r", encryptSecret(JSON.stringify({ ...notice, createdAt: Date.now() })));
  const response = NextResponse.redirect(url.toString(), 303);
  response.cookies.delete({ name: OAUTH_COOKIE, path: OAUTH_COOKIE_PATH });
  return response;
}

export function readNotice(raw: string | undefined): ConnectionNotice | null {
  if (!raw) return null;
  try {
    const parsed = JSON.parse(decryptSecret(raw)) as Partial<ConnectionNotice> & { createdAt?: unknown };
    if (typeof parsed.message !== "string" || typeof parsed.createdAt !== "number" || Date.now() - parsed.createdAt > NOTICE_TTL_MS) return null;
    return { ok: !!parsed.ok, message: parsed.message.slice(0, MAX_NOTICE_LENGTH) };
  } catch {
    return null;
  }
}
