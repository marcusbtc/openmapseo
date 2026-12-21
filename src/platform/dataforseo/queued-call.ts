import "server-only";

import { callDataForSeo } from "@/platform/dataforseo/client";
import { runLiveDataForSeo } from "@/platform/dataforseo/live-call";
import { callDataForSeoLogged } from "@/platform/dataforseo/logged-call";
import { runQueuedTasks, type QueueEndpoints, type QueuedTask } from "@/platform/dataforseo/queue";
import { microUsd } from "@/features/gbp/money";
import { dataForSeoCredentials } from "@/features/engines/store";

const QUEUE_TIMEOUT_MS = 4 * 60_000;
const QUEUE_INTERVAL_MS = 10_000;

export async function runQueuedDataForSeo(
  accountId: string,
  endpoints: QueueEndpoints,
  bodies: readonly unknown[],
  quotedMicroUsdPerTask: number,
): Promise<QueuedTask[]> {
  const cred = dataForSeoCredentials();
  if (!cred) return bodies.map(() => ({ ok: false, corpo: null, costMicroUsd: 0, erro: "DataForSEO not configured" }));
  if (cred.via === "monid") return runLiveDataForSeo(accountId, endpoints.post, bodies, quotedMicroUsdPerTask);
  return runQueuedTasks(
    endpoints,
    bodies,
    {
      post: (endpoint, tasks) => callDataForSeoLogged(accountId, { endpoint, corpo: tasks }, quotedMicroUsdPerTask * tasks.length, { ignoreLogFailure: true }),
      async get(endpoint) {
        const r = await callDataForSeo({ endpoint, body: null, quotedCostMicroUsd: microUsd(0), metodo: "GET" }, { fetch, access: cred });
        return { ok: r.registro.ok, corpo: r.body, costMicroUsd: 0 };
      },
      now: () => Date.now(),
      wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    },
    { timeoutMs: QUEUE_TIMEOUT_MS, intervalMs: QUEUE_INTERVAL_MS },
  );
}
