import "server-only";

import { createHash, randomBytes } from "crypto";

import type { ConnectableNetwork } from "@/features/connections/catalog";
import { nonEmptyString, pick, requestJson } from "@/features/connections/http";
import { ConnectionError } from "@/features/connections/types";
import {
  BUSINESS_PROFILE_SCOPE,
  callbackPath,
  NETWORK_FOR_TARGET,
  SEARCH_CONSOLE_SCOPE,
  type OAuthTarget,
} from "@/features/connections/oauth-targets";

export { isOAuthTarget, NETWORK_FOR_TARGET, OAUTH_TARGETS, TARGET_FOR_NETWORK, type OAuthTarget } from "@/features/connections/oauth-targets";

type OAuthApp = { clientId: string; clientSecret: string };

function env(name: string): string {
  return process.env[name]?.trim() ?? "";
}

function trimTrailingSlashes(url: string): string {
  return url.replace(/\/+$/, "");
}

function oauthApp(target: OAuthTarget): OAuthApp | null {
  const clientId = env("GOOGLE_OAUTH_CLIENT_ID");
  const clientSecret = env("GOOGLE_OAUTH_CLIENT_SECRET");
  return clientId && clientSecret ? { clientId, clientSecret } : null;
}

export function isOAuthEnabled(target: OAuthTarget): boolean {
  return !!oauthApp(target);
}

export function networksWithOAuth(): ConnectableNetwork[] {
  return (Object.keys(NETWORK_FOR_TARGET) as Array<keyof typeof NETWORK_FOR_TARGET>)
    .filter(isOAuthEnabled)
    .map((target) => NETWORK_FOR_TARGET[target]);
}

export function oauthBaseUrl(): string {
  return trimTrailingSlashes(process.env.OAUTH_BASE_URL || process.env.APP_URL || "http://localhost:3000");
}

export function redirectUri(target: OAuthTarget, base: string = oauthBaseUrl()): string {
  return `${trimTrailingSlashes(base)}${callbackPath(target)}`;
}

export type OAuthState = { state: string; verifier: string; target: OAuthTarget; accountId: string; createdAt: number; base: string };

const base64Url = (bytes: Buffer) => bytes.toString("base64url");

export function newOAuthState(target: OAuthTarget, accountId: string, base: string): OAuthState {
  return {
    state: base64Url(randomBytes(24)),
    verifier: base64Url(randomBytes(48)),
    target,
    accountId,
    createdAt: Date.now(),
    base: trimTrailingSlashes(base),
  };
}

function pkceChallenge(verifier: string): string {
  return base64Url(createHash("sha256").update(verifier).digest());
}

const LOGIN_EMAIL_SCOPES = "openid email";

export function googleScopes(): string {
  if (env("GOOGLE_SEARCH_CONSOLE") !== "0") return `${LOGIN_EMAIL_SCOPES} ${BUSINESS_PROFILE_SCOPE} ${SEARCH_CONSOLE_SCOPE}`;
  return `${LOGIN_EMAIL_SCOPES} ${BUSINESS_PROFILE_SCOPE}`;
}

function withQuery(base: string, params: Record<string, string>): string {
  const url = new URL(base);
  url.search = new URLSearchParams(params).toString();
  return url.toString();
}

export function authorizationUrl(oauth: OAuthState): string {
  const app = oauthApp(oauth.target);
  if (!app) throw new Error("OAuth app is not configured");
  const callback = redirectUri(oauth.target, oauth.base);
  const pkce = { code_challenge: pkceChallenge(oauth.verifier), code_challenge_method: "S256" };
  switch (oauth.target) {
    case "google-empresa":
      return withQuery("https://accounts.google.com/o/oauth2/v2/auth", {
        client_id: app.clientId,
        redirect_uri: callback,
        response_type: "code",
        scope: googleScopes(),
        access_type: "offline",
        prompt: "consent select_account",
        include_granted_scopes: "true",
        state: oauth.state,
        ...pkce,
      });
  }
}

export type NetworkTokens = { token: string; refreshToken: string | null; expiresAt: Date | null };

export async function exchangeNetworkCode(oauth: OAuthState, code: string): Promise<NetworkTokens> {
  const network = NETWORK_FOR_TARGET[oauth.target];
  const app = oauthApp(oauth.target);
  if (!app) throw new ConnectionError(network, "badInput", "oauthDesligado");
  const response = await requestJson(network, "https://oauth2.googleapis.com/token", {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({
      code,
      client_id: app.clientId,
      client_secret: app.clientSecret,
      redirect_uri: redirectUri(oauth.target, oauth.base),
      grant_type: "authorization_code",
      code_verifier: oauth.verifier,
    }).toString(),
  });
  const accessToken = nonEmptyString(pick(response.body, "access_token"));
  const refreshToken = nonEmptyString(pick(response.body, "refresh_token"));
  if (response.status !== 200 || !accessToken) throw new ConnectionError(network, "invalidToken", "googleNaoConfirmou");
  const grantedScopes = nonEmptyString(pick(response.body, "scope")) ?? "";
  if (!grantedScopes.includes("business.manage")) throw new ConnectionError(network, "forbidden", "googleFaltouPermissao");
  if (!refreshToken) throw new ConnectionError(network, "badInput", "googleSemRefresh");
  return { token: refreshToken, refreshToken: null, expiresAt: null };
}

