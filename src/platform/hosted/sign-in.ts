import "server-only";

import { createHash } from "node:crypto";

import { INSTALL_SCOPE } from "@/platform/auth/agents/account-scopes";
import { OFFLINE_SCOPE } from "@/platform/auth/agents/oauth-scopes";
import { redirectUriProblem } from "@/platform/auth/agents/redirect-uri";
import { randomToken } from "@/platform/crypto/crypto";

import { hostedAddress } from "./address";
import type { HostedConnection } from "./connection";
import { askOAuth, isRecord, tokensOf } from "./request";

const SCOPE = `${INSTALL_SCOPE} ${OFFLINE_SCOPE}`;
const VERIFIER_BYTES = 48;
export const SIGN_IN_MS = 10 * 60_000;

export type PendingSignIn = { state: string; verifier: string; clientId: string; returnTo: string; base: string; createdAt: number };
export type SignInFailure = "cancelled" | "expired" | "refused" | "down";

export function mayReturnTo(address: string): boolean {
  return redirectUriProblem(address) === null;
}

export async function startSignIn(name: string, returnTo: string): Promise<{ url: string; pending: PendingSignIn } | null> {
  const base = hostedAddress();
  const answer = await askOAuth(base, "/oauth/register", { json: { client_name: name, redirect_uris: [returnTo], grant_types: ["authorization_code", "refresh_token"], response_types: ["code"], token_endpoint_auth_method: "none", scope: SCOPE } });
  const clientId = isRecord(answer?.body) ? answer.body.client_id : null;
  if (typeof clientId !== "string" || !clientId) return null;
  const pending: PendingSignIn = { state: randomToken(), verifier: randomToken(VERIFIER_BYTES), clientId, returnTo, base, createdAt: Date.now() };
  const url = new URL(`${base}/oauth/authorize`);
  url.search = new URLSearchParams({
    response_type: "code",
    client_id: clientId,
    redirect_uri: returnTo,
    scope: SCOPE,
    state: pending.state,
    code_challenge: createHash("sha256").update(pending.verifier).digest("base64url"),
    code_challenge_method: "S256",
    resource: base,
  }).toString();
  return { url: url.toString(), pending };
}

export function isPendingSignIn(value: unknown, now = Date.now()): value is PendingSignIn {
  if (!isRecord(value)) return false;
  const texts = [value.state, value.verifier, value.clientId, value.returnTo];
  return texts.every((text) => typeof text === "string" && text !== "") && value.base === hostedAddress() && typeof value.createdAt === "number" && now - value.createdAt <= SIGN_IN_MS;
}

export async function finishSignIn(pending: PendingSignIn | null, query: URLSearchParams): Promise<{ ok: true; connection: HostedConnection } | { ok: false; failure: SignInFailure }> {
  if (!pending || query.get("state") !== pending.state) return { ok: false, failure: "expired" };
  const { base, clientId, returnTo, verifier } = pending;
  const issuer = query.get("iss");
  if (issuer !== null && !`${issuer}/`.startsWith(`${base}/`)) return { ok: false, failure: "refused" };
  if (query.get("error")) return { ok: false, failure: query.get("error") === "access_denied" ? "cancelled" : "refused" };
  const code = query.get("code");
  if (!code) return { ok: false, failure: "expired" };
  const answer = await askOAuth(base, "/oauth/token", { form: { grant_type: "authorization_code", code, redirect_uri: returnTo, client_id: clientId, code_verifier: verifier, resource: base } });
  if (!answer || answer.status >= 500) return { ok: false, failure: "down" };
  const tokens = answer.status === 200 ? tokensOf(answer.body) : null;
  const granted = isRecord(answer.body) && typeof answer.body.scope === "string" ? answer.body.scope.split(" ") : [];
  if (!tokens || !granted.includes(INSTALL_SCOPE)) return { ok: false, failure: "refused" };
  return { ok: true, connection: { base, kind: "oauth", clientId, ...tokens, ended: false, renewingAt: null } };
}

export async function revokeAccess({ base, kind, clientId, refreshToken }: HostedConnection): Promise<void> {
  if (kind !== "oauth" || !clientId || !refreshToken) return;
  await askOAuth(base, "/oauth/revoke", { form: { token: refreshToken, token_type_hint: "refresh_token", client_id: clientId } });
}
