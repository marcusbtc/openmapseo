import "server-only";

import { runLiveDataForSeo } from "@/platform/dataforseo/live-call";
import type { QueuedTask, TaskArrived } from "@/platform/dataforseo/queue";
import { runQueuedDataForSeo } from "@/platform/dataforseo/queued-call";

import { DEFAULT_LEVEL, type GridLevel } from "./model";
import { levelRoute } from "./scan";

export function runPointsQueue(accountId: string, tasks: unknown[], level: GridLevel = DEFAULT_LEVEL, arrived?: TaskArrived): Promise<QueuedTask[]> {
  const route = levelRoute(level);
  if (route.mode === "queue") return runQueuedDataForSeo(accountId, route.endpoints, tasks, route.costMicroUsd, arrived);
  return runLiveDataForSeo(accountId, route.endpoint, tasks, route.costMicroUsd, arrived);
}
