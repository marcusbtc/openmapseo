export const SIGNED_IN_PATH = "/signed-in";

export type SignInIntent = { kind: "login" } | { kind: "signup" } | { kind: "setup" } | { kind: "invite"; token: string };

export function signInIntent(kind: unknown, invite: unknown): SignInIntent {
  if (kind === "invite" && typeof invite === "string" && invite.length >= 20 && invite.length <= 100) return { kind: "invite", token: invite };
  if (kind === "signup" || kind === "setup") return { kind };
  return { kind: "login" };
}

export function signInErrorPage(intent: SignInIntent): string {
  if (intent.kind === "invite") return `/invite/${encodeURIComponent(intent.token)}`;
  return intent.kind === "login" ? "/login" : `/${intent.kind}`;
}
