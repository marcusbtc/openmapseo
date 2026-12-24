import type { Alert } from "@/features/alerts/rules";
import type { CampaignSummary } from "@/features/campaigns/model";
import type { Translate } from "@/platform/i18n/translator";

import type { WebhookEvent } from "./events";

export type EventContent = { title: string; lines: string[]; link: string | null; profileId?: string | null; data?: Record<string, unknown> };

export function eventBody(id: string, event: WebhookEvent | "test", content: EventContent, at: Date): string {
  return JSON.stringify({ id, event, createdAt: at.toISOString(), data: { title: content.title, lines: content.lines, link: content.link, profileId: content.profileId ?? null, data: content.data ?? {} } });
}

function linesOf(detail: Record<string, unknown>): string[] {
  return ["texto", "text", "author", "keyword"].flatMap((key) => (typeof detail[key] === "string" && detail[key] ? [String(detail[key]).slice(0, 300)] : []));
}

export function alertContent(alert: Alert & { id: string }, link: string | null): EventContent {
  return { title: alert.title, lines: linesOf(alert.detail), link, data: { alertId: alert.id, kind: alert.kind, severity: alert.severity, detail: alert.detail } };
}

export type RunFinishedInput = { name: string; campaignId: string; profileId: string; slotAt: Date; summary: CampaignSummary | null; base: string };

export function runFinishedContent(input: RunFinishedInput, t: Translate): EventContent {
  const { summary } = input;
  const title = t("runFinished", { name: input.name, done: summary?.done ?? 0, grids: summary?.grids ?? 0 });
  const lines = summary?.average !== null && summary?.average !== undefined ? [t("runFinishedAverage", { average: summary.average })] : [];
  return {
    title,
    lines,
    link: input.base ? `${input.base}/app/grid/scheduled` : null,
    profileId: input.profileId,
    data: { campaignId: input.campaignId, slotAt: input.slotAt.toISOString(), summary },
  };
}
