import "server-only";

import { callDataForSeo, dataForSeoCredentials } from "@/platform/dataforseo/client";
import { callDataForSeoLogged } from "@/platform/dataforseo/logged-call";
import { runHeldTasks, runQueuedTasks, type QueueEndpoints, type QueuedTask, type TaskArrived } from "@/platform/dataforseo/queue";
import { microUsd } from "@/platform/money";

const QUEUE_TIMEOUT_MS = 4 * 60_000;
const QUEUE_INTERVAL_MS = 10_000;

export async function runQueuedDataForSeo(
  accountId: string,
  endpoints: QueueEndpoints,
  bodies: readonly unknown[],
  quotedMicroUsdPerTask: number,
  arrived?: TaskArrived,
): Promise<QueuedTask[]> {
  const cred = dataForSeoCredentials();
  if (!cred) return bodies.map(() => ({ ok: false, corpo: null, costMicroUsd: 0, erro: "DataForSEO not configured" }));
  const post = (endpoint: string, tasks: unknown[]) => callDataForSeoLogged(accountId, { endpoint, corpo: tasks }, quotedMicroUsdPerTask * tasks.length, { ignoreLogFailure: true });
  if ("hosted" in cred) return runHeldTasks(bodies, (tasks) => post(endpoints.post, tasks), arrived);
  return runQueuedTasks(
    endpoints,
    bodies,
    {
      post,
      async get(endpoint) {
        const r = await callDataForSeo({ endpoint, body: null, quotedCostMicroUsd: microUsd(0), metodo: "GET" }, { fetch, access: cred });
        return { ok: r.registro.ok, corpo: r.body, costMicroUsd: 0 };
      },
      now: () => Date.now(),
      wait: (ms) => new Promise((resolve) => setTimeout(resolve, ms)),
    },
    { timeoutMs: QUEUE_TIMEOUT_MS, intervalMs: QUEUE_INTERVAL_MS },
    arrived,
  );
}
