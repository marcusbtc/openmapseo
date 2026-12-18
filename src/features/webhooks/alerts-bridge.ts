import "server-only";

import type { Alert } from "@/features/alerts/rules";

import { eventOfAlert, type WebhookEvent } from "./events";
import { emitEvent, type EventContent } from "./store";

function linesOf(detail: Record<string, unknown>): string[] {
  return ["texto", "text", "author", "keyword"].flatMap((key) => (typeof detail[key] === "string" && detail[key] ? [String(detail[key]).slice(0, 300)] : []));
}

export async function forwardAlerts(accountId: string, alerts: ReadonlyArray<Alert & { id: string }>, link: string | null): Promise<void> {
  for (const alert of alerts) {
    const content: EventContent = { title: alert.title, lines: linesOf(alert.detail), link, data: { alertId: alert.id, kind: alert.kind, severity: alert.severity, detail: alert.detail } };
    await emitEvent(accountId, eventOfAlert(alert.kind), alert.key, content).catch((error: unknown) => console.error(`[webhooks] forward failed: ${error instanceof Error ? error.name : "error"}`));
  }
}

export async function forwardEvent(accountId: string, event: WebhookEvent, key: string, content: EventContent): Promise<void> {
  await emitEvent(accountId, event, key, content).catch((error: unknown) => console.error(`[webhooks] forward failed: ${error instanceof Error ? error.name : "error"}`));
}
