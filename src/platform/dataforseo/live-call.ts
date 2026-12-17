import "server-only";

import { callDataForSeoLogged } from "@/platform/dataforseo/logged-call";
import { runLiveTasks, type QueuedTask } from "@/platform/dataforseo/queue";
import { dataForSeoCredentials } from "@/features/engines/store";

export async function runLiveDataForSeo(accountId: string, endpoint: string, bodies: readonly unknown[], quotedMicroUsdPerTask: number): Promise<QueuedTask[]> {
  if (!dataForSeoCredentials()) return bodies.map(() => ({ ok: false, corpo: null, costMicroUsd: 0, erro: "DataForSEO not configured" }));
  return runLiveTasks(endpoint, bodies, (liveEndpoint, tasks) => callDataForSeoLogged(accountId, { endpoint: liveEndpoint, corpo: tasks }, quotedMicroUsdPerTask, { ignoreLogFailure: true }));
}
