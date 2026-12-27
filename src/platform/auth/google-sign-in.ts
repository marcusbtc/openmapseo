import { SIGN_IN_ERRORS } from "@/platform/auth/better-auth";

export type GoogleSignInError = "cancelled" | "expired" | "failed" | "unverified" | "noAccount" | "inviteMismatch";

type GoogleSignInEnv = Partial<Record<"GOOGLE_OAUTH_CLIENT_ID" | "GOOGLE_OAUTH_CLIENT_SECRET", string>>;

function currentEnv(): GoogleSignInEnv {
  return { GOOGLE_OAUTH_CLIENT_ID: process.env.GOOGLE_OAUTH_CLIENT_ID, GOOGLE_OAUTH_CLIENT_SECRET: process.env.GOOGLE_OAUTH_CLIENT_SECRET };
}

export function readGoogleSignInEnv(env: GoogleSignInEnv = currentEnv()): { clientId: string; clientSecret: string } | null {
  const clientId = env.GOOGLE_OAUTH_CLIENT_ID?.trim() ?? "";
  const clientSecret = env.GOOGLE_OAUTH_CLIENT_SECRET?.trim() ?? "";
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export function isGoogleSignInEnabled(env: GoogleSignInEnv = currentEnv()): boolean {
  return readGoogleSignInEnv(env) !== null;
}

const KNOWN: Record<string, GoogleSignInError> = {
  [SIGN_IN_ERRORS.unverified]: "unverified",
  [SIGN_IN_ERRORS.closed]: "noAccount",
  [SIGN_IN_ERRORS.inviteMismatch]: "inviteMismatch",
  access_denied: "cancelled",
  state_mismatch: "expired",
  state_not_found: "expired",
  please_restart_the_process: "expired",
  invalid_state: "expired",
};

export function googleSignInError(value: string | string[] | null | undefined): GoogleSignInError | null {
  const code = Array.isArray(value) ? value[0] : value;
  if (!code) return null;
  return KNOWN[code] ?? "failed";
}
