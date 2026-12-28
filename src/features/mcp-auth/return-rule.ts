import { APPROVAL_PATH, AUTHORIZE_PATH, GOOGLE_CONNECT_PATH } from "@/platform/auth/agents/paths";

const RETURN_PATHS = [AUTHORIZE_PATH, GOOGLE_CONNECT_PATH, APPROVAL_PATH];
const MAX_RETURN_LENGTH = 6000;
const PROBE_ORIGIN = "http://return.invalid";

export function safeReturnPath(value: string | null | undefined): string | null {
  if (!value || value.length > MAX_RETURN_LENGTH || !value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null;
  let url: URL;
  try {
    url = new URL(value, PROBE_ORIGIN);
  } catch {
    return null;
  }
  if (url.origin !== PROBE_ORIGIN || !RETURN_PATHS.includes(url.pathname)) return null;
  return `${url.pathname}${url.search}`;
}

export function signInDestination(hasReturn: boolean, signupAvailable: boolean, wantsLogin: boolean): "/signup" | "/login" {
  return hasReturn && signupAvailable && !wantsLogin ? "/signup" : "/login";
}
