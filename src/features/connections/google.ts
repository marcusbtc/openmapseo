import "server-only";

import type { ConnectableNetwork } from "@/features/connections/catalog";
import { readCache, writeCache } from "@/features/connections/cache";
import { asArray, nonEmptyString, pick, redactTokens, requestJson, tokenFingerprint, type JsonResponse } from "@/features/connections/http";
import { blockUntil } from "@/features/connections/limits";
import { ConnectionError, withStatus } from "@/features/connections/types";

const QUOTA_BLOCK_MS = 10 * 60_000;
const TOKEN_INFO_URL = "https://oauth2.googleapis.com/tokeninfo";
const TOKEN_URL = "https://oauth2.googleapis.com/token";
const ACCESS_TOKEN_SHAPE = /^ya29\.[\w.\-]{20,}$/;

const REFRESH_TOKEN_PREFIX = "1//";

export function isRefreshToken(token: string): boolean {
  return token.startsWith(REFRESH_TOKEN_PREFIX);
}

function errorReasons(body: unknown): string[] {
  const detailReasons = [...asArray(pick(body, "error", "errors")), ...asArray(pick(body, "error", "details"))].map((entry) =>
    nonEmptyString(pick(entry, "reason")),
  );
  return [...detailReasons, nonEmptyString(pick(body, "error", "status"))].filter((reason): reason is string => !!reason);
}

type GoogleErrorContext = { oauth: boolean; api: string; limitKey: string };

function forbiddenError(network: ConnectableNetwork, reasons: string, message: string): ConnectionError {
  if (/insufficient|ACCESS_TOKEN_SCOPE_INSUFFICIENT|SCOPE/i.test(`${reasons} ${message}`)) {
    return new ConnectionError(network, "forbidden", "semEscopo");
  }
  return new ConnectionError(network, "forbidden", message ? "semPermissaoLeituraDetalhe" : "semPermissaoLeitura", { detail: message });
}

export function googleApiError(
  network: ConnectableNetwork,
  response: JsonResponse,
  secrets: Array<string | null | undefined>,
  context: GoogleErrorContext,
): ConnectionError {
  return withStatus(classifyGoogleError(network, response, secrets, context), response.status);
}

function classifyGoogleError(
  network: ConnectableNetwork,
  response: JsonResponse,
  secrets: Array<string | null | undefined>,
  context: GoogleErrorContext,
): ConnectionError {
  const reasons = errorReasons(response.body).join(" ");
  const message = redactTokens(pick(response.body, "error", "message"), secrets);
  const { status } = response;

  if (/API_KEY_INVALID|keyInvalid|API key not valid/i.test(`${reasons} ${message}`)) {
    return new ConnectionError(network, "invalidToken", "apiKeyInvalida");
  }
  if (/API_KEY_(HTTP_REFERRER|IP_ADDRESS|SERVICE)_BLOCKED|API_KEY_SERVICE_BLOCKED/i.test(reasons)) {
    return new ConnectionError(network, "forbidden", "chaveRestrita");
  }
  if (/accessNotConfigured|SERVICE_DISABLED/i.test(reasons) || /has not been used in project|is disabled/i.test(message)) {
    return new ConnectionError(network, "forbidden", "apiDesativada", { api: context.api });
  }
  if (status === 429 || /quotaExceeded|dailyLimitExceeded|RATE_LIMIT_EXCEEDED|rateLimitExceeded|RESOURCE_EXHAUSTED|userRateLimitExceeded/i.test(reasons)) {
    blockUntil(network, context.limitKey, Date.now() + QUOTA_BLOCK_MS);
    return new ConnectionError(network, "rateLimited", "cotaAcabou");
  }
  if (status === 401) return new ConnectionError(network, "expiredToken", "oauthVenceuTroque");
  if (status === 403) return forbiddenError(network, reasons, message);
  if (status === 404) return new ConnectionError(network, "notFound", "naoEncontrado");
  if (status === 400 && context.oauth && /token/i.test(message)) return new ConnectionError(network, "invalidToken", "oauthInvalido");
  if (status >= 500) return new ConnectionError(network, "unavailable", "googleInstavel");
  return new ConnectionError(network, "unavailable", message ? "recusou" : "recusouStatus", { platform: "Google", detail: message, status });
}

export type GoogleAccessToken = { accessToken: string; expiresAt: Date | null; scopes: string[]; email: string | null };

export type OAuthClient = { id: string; secret: string };

function scopesOf(body: unknown): string[] {
  return (nonEmptyString(pick(body, "scope")) ?? "").split(" ").filter(Boolean);
}

function idTokenClaims(idToken: string | null): unknown {
  const payload = idToken?.split(".")[1];
  if (!payload) return null;
  try {
    return JSON.parse(Buffer.from(payload, "base64url").toString("utf8"));
  } catch {
    return null;
  }
}

export function emailFromTokenBody(body: unknown): string | null {
  const email = nonEmptyString(pick(body, "email")) ?? nonEmptyString(pick(idTokenClaims(nonEmptyString(pick(body, "id_token"))), "email"));
  return email && email.includes("@") && email.length <= 320 ? email.toLowerCase() : null;
}

async function exchangeRefreshToken(network: ConnectableNetwork, refreshToken: string, client?: OAuthClient | null) {
  const clientId = client?.id || process.env.GOOGLE_OAUTH_CLIENT_ID?.trim();
  const clientSecret = client?.secret || process.env.GOOGLE_OAUTH_CLIENT_SECRET?.trim();
  if (!clientId || !clientSecret) throw new ConnectionError(network, "badInput", "refreshSemApp");
  const response = await requestJson(network, TOKEN_URL, {
    method: "POST",
    headers: { "Content-Type": "application/x-www-form-urlencoded" },
    body: new URLSearchParams({ client_id: clientId, client_secret: clientSecret, refresh_token: refreshToken, grant_type: "refresh_token" }).toString(),
  });
  const accessToken = nonEmptyString(pick(response.body, "access_token"));
  if (response.status !== 200 || !accessToken) {
    const errorCode = nonEmptyString(pick(response.body, "error"));
    if (errorCode === "invalid_client" || errorCode === "unauthorized_client") throw new ConnectionError(network, "badInput", "appNaoConfere");
    throw new ConnectionError(network, "invalidToken", "refreshInvalido");
  }
  const lifetimeSeconds = Number(pick(response.body, "expires_in")) || 3600;
  const token: GoogleAccessToken = { accessToken, expiresAt: null, scopes: scopesOf(response.body), email: emailFromTokenBody(response.body) };
  return { token, cacheMs: Math.max(60, lifetimeSeconds - 120) * 1000 };
}

async function inspectAccessToken(network: ConnectableNetwork, accessToken: string) {
  if (!ACCESS_TOKEN_SHAPE.test(accessToken)) throw new ConnectionError(network, "badInput", "oauthFormato");
  const response = await requestJson(network, `${TOKEN_INFO_URL}?access_token=${encodeURIComponent(accessToken)}`);
  if (response.status !== 200) throw new ConnectionError(network, "expiredToken", "oauthVenceu");
  const lifetimeSeconds = Number(pick(response.body, "expires_in")) || 0;
  const token: GoogleAccessToken = {
    accessToken,
    expiresAt: lifetimeSeconds > 0 ? new Date(Date.now() + lifetimeSeconds * 1000) : null,
    scopes: scopesOf(response.body),
    email: emailFromTokenBody(response.body),
  };
  return { token, cacheMs: lifetimeSeconds > 120 ? (lifetimeSeconds - 60) * 1000 : 0 };
}

export async function googleAccessToken(network: ConnectableNetwork, pasted: string, client?: OAuthClient | null): Promise<GoogleAccessToken> {
  const token = pasted.trim().replace(/^Bearer\s+/i, "");
  const cacheKey = `google-access:${tokenFingerprint(token)}`;
  const cached = readCache<GoogleAccessToken>(cacheKey);
  if (cached) return cached;
  const resolved = isRefreshToken(token) ? await exchangeRefreshToken(network, token, client) : await inspectAccessToken(network, token);
  if (resolved.cacheMs > 0) writeCache(cacheKey, resolved.token, resolved.cacheMs);
  return resolved.token;
}

export function hasScope(token: GoogleAccessToken, ...wanted: string[]): boolean {
  if (!token.scopes.length) return true;
  return wanted.some((scope) => token.scopes.some((granted) => granted.endsWith(scope)));
}
