import "server-only";

import type { Alert } from "@/features/alerts/rules";
import { reportJobError } from "@/platform/observability/jobs";

import { eventOfAlert, type WebhookEvent } from "./events";
import { alertContent, type EventContent } from "./payload";
import { emitEvent } from "./store";

export async function forwardAlerts(accountId: string, alerts: ReadonlyArray<Alert & { id: string }>, link: string | null): Promise<void> {
  for (const alert of alerts) {
    await emitEvent(accountId, eventOfAlert(alert.kind), alert.key, alertContent(alert, link)).catch((error: unknown) => reportJobError("webhook-delivery", error, { accountId }));
  }
}

export async function forwardEvent(accountId: string, event: WebhookEvent, key: string, content: EventContent): Promise<void> {
  await emitEvent(accountId, event, key, content).catch((error: unknown) => reportJobError("webhook-delivery", error, { accountId }));
}
