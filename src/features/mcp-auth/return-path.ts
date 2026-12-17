import "server-only";

import { cookies } from "next/headers";
import type { NextResponse } from "next/server";

import { safeReturnPath } from "./return-rule";

export const RETURN_COOKIE = "oms_return_after_sign_in";
const RETURN_SECONDS = 60 * 60;

export function rememberReturn(response: NextResponse, path: string, secure: boolean): void {
  response.cookies.set(RETURN_COOKIE, path, { httpOnly: true, sameSite: "lax", secure, path: "/", maxAge: RETURN_SECONDS });
}

export async function returnAfterSignIn(fallback: string): Promise<string> {
  const store = await cookies();
  const saved = store.get(RETURN_COOKIE)?.value;
  if (saved === undefined) return fallback;
  store.delete(RETURN_COOKIE);
  return safeReturnPath(saved) ?? fallback;
}
