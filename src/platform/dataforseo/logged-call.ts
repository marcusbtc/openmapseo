import "server-only";

import { callDataForSeo } from "@/platform/dataforseo/client";
import { db } from "@/platform/db/db";
import { microUsd } from "@/features/gbp/money";
import { dataForSeoCredentials } from "@/features/engines/store";

type LoggedCallRequest = { endpoint: string; corpo: unknown };

type LoggedCallResult = { ok: boolean; corpo: unknown; costMicroUsd: number; erro: string | null };

export async function callDataForSeoLogged(
  accountId: string,
  request: LoggedCallRequest,
  quotedMicroUsd: number,
  options: { ignoreLogFailure?: boolean } = {},
): Promise<LoggedCallResult> {
  const cred = dataForSeoCredentials();
  if (!cred) return { ok: false, corpo: null, costMicroUsd: 0, erro: "DataForSEO not configured" };
  const r = await callDataForSeo(
    { endpoint: request.endpoint, body: request.corpo, quotedCostMicroUsd: microUsd(quotedMicroUsd) },
    { fetch, access: cred },
  );
  const log = db.providerCall.create({
    data: {
      accountId,
      provider: "dataforseo",
      endpoint: r.registro.endpoint,
      costMicroUsd: r.registro.costMicroUsd,
      durationMs: r.registro.durationMs,
      credits: 0,
      httpStatus: r.registro.statusHttp,
      taskId: r.registro.taskId,
      error: r.registro.error,
    },
  });
  await (options.ignoreLogFailure ? log.catch(() => undefined) : log);
  return { ok: r.registro.ok, corpo: r.body, costMicroUsd: r.registro.costMicroUsd, erro: r.registro.error };
}
