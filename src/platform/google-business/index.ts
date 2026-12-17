import "server-only";

import { googleApiError, hasScope, googleAccessToken } from "@/features/connections/google";
import { connectionErrorText, networkText } from "@/features/connections/messages";
import { requestJson, tokenFingerprint } from "@/features/connections/http";
import { reserveRequest } from "@/features/connections/limits";
import { ConnectionError, type ConnectionCheck } from "@/features/connections/types";

import { collectBusinesses, type BusinessList } from "./locations-api";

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
  if (response.status === 429) throw new ConnectionError(NETWORK, "rateLimited", limit.quotaKey);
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

export async function test(rawToken: string): Promise<ConnectionCheck> {
  const token = rawToken.trim().replace(/^Bearer\s+/i, "");
  try {
    const access = await googleAccessToken(NETWORK, token);
    if (!hasScope(access, "business.manage", "plus.business.manage")) throw new ConnectionError(NETWORK, "forbidden", "gbpSemEscopo");
    const businesses = await listBusinesses(token);
    if (businesses.contas.length === 0) throw new ConnectionError(NETWORK, "notFound", "gbpSemConta");
    const locations = businesses.contas.flatMap((account) => account.locais);
    const first = locations.find((location) => !location.closed) ?? locations[0];
    if (!first) throw new ConnectionError(NETWORK, "notFound", "gbpSemEmpresa");
    return {
      ok: true,
      account: { id: first.id, name: first.title, expiresAt: access.expiresAt },
      reason: null,
      businesses,
    };
  } catch (error) {
    return { ok: false, account: null, reason: await connectionErrorText(error, `Google Business Profile: ${await networkText("testarFalhou")}`) };
  }
}
