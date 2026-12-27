import "server-only";

import { googleApiError, hasScope, googleAccessToken } from "@/platform/google-connection/google";
import { connectionErrorText, networkText } from "@/platform/google-connection/messages";
import { requestJson, tokenFingerprint } from "@/platform/google-connection/http";
import { reserveRequest } from "@/platform/google-connection/limits";
import { ConnectionError, withStatus, type ConnectionCheck } from "@/platform/google-connection/types";
import { serverTranslation } from "@/platform/i18n/server";
import type { Translate } from "@/platform/i18n/translator";

import { failedAccountsText } from "./account-failures";
import { collectBusinesses, type BusinessList, type BusinessLocation } from "./locations-api";

const NETWORK = "GOOGLE_BUSINESS" as const;
const MINUTE_MS = 60_000;

async function authorizedGet(
  pastedToken: string,
  url: string,
  limit: { bucket: string; perMinute: number; quotaKey: string },
  api: string,
): Promise<unknown> {
  const fingerprint = tokenFingerprint(pastedToken);
  reserveRequest(NETWORK, `${fingerprint}${limit.bucket}`, limit.perMinute, MINUTE_MS);
  const access = await googleAccessToken(NETWORK, pastedToken);
  const response = await requestJson(NETWORK, url, { headers: { Authorization: `Bearer ${access.accessToken}` } });
  if (response.status === 429) throw withStatus(new ConnectionError(NETWORK, "rateLimited", limit.quotaKey), 429);
  if (response.status >= 400) {
    throw googleApiError(NETWORK, response, [pastedToken, access.accessToken], { oauth: true, api, limitKey: fingerprint });
  }
  return response.body;
}

export function get(pastedToken: string, url: string, api: string): Promise<unknown> {
  return authorizedGet(pastedToken, url, { bucket: "", perMinute: 30, quotaKey: "gbpSemCota" }, api);
}

export async function listBusinesses(pastedToken: string): Promise<BusinessList> {
  return collectBusinesses((url) =>
    authorizedGet(pastedToken, url, { bucket: ":lista", perMinute: 150, quotaKey: "gbpListaLimite" }, "My Business Account Management API"),
  );
}

export function firstBusiness(businesses: BusinessList, t: Translate): BusinessLocation {
  if (businesses.accounts.length === 0) throw new ConnectionError(NETWORK, "notFound", "gbpSemConta");
  const locations = businesses.accounts.flatMap((account) => account.locations);
  const first = locations.find((location) => !location.closed) ?? locations[0];
  if (first) return first;
  if (businesses.accounts.some((account) => account.error)) {
    throw new ConnectionError(NETWORK, "unavailable", "gbpContasSemResposta", { names: failedAccountsText(businesses.accounts, t) });
  }
  if (businesses.invitations.length > 0) {
    throw new ConnectionError(NETWORK, "notFound", "gbpConvitePendente", { names: businesses.invitations.map((i) => i.targetName).join(", ") });
  }
  throw new ConnectionError(NETWORK, "notFound", "gbpSemEmpresa");
}

export async function test(rawToken: string): Promise<ConnectionCheck> {
  const token = rawToken.trim().replace(/^Bearer\s+/i, "");
  try {
    const access = await googleAccessToken(NETWORK, token);
    if (!hasScope(access, "business.manage", "plus.business.manage")) throw new ConnectionError(NETWORK, "forbidden", "gbpSemEscopo");
    const businesses = await listBusinesses(token);
    const first = firstBusiness(businesses, await serverTranslation("app.empresas"));
    return {
      ok: true,
      account: { id: first.id, name: first.title, expiresAt: access.expiresAt },
      reason: null,
      businesses,
      email: access.email,
    };
  } catch (error) {
    return { ok: false, account: null, reason: await connectionErrorText(error, `Google Business Profile: ${await networkText("testarFalhou")}`) };
  }
}
