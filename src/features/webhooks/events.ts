import type { AlertKind } from "@/features/alerts/rules";

export const WEBHOOK_EVENTS = ["review.new", "rank.changed", "profile.changed", "run.finished", "balance.low", "post.failed"] as const;
export type WebhookEvent = (typeof WEBHOOK_EVENTS)[number];

export const WEBHOOK_KINDS = ["webhook", "slack", "discord"] as const;
export type WebhookKind = (typeof WEBHOOK_KINDS)[number];

export const EVENT_ATTR: Record<WebhookEvent, string> = {
  "review.new": "reviewNew",
  "rank.changed": "rankChanged",
  "profile.changed": "profileChanged",
  "run.finished": "runFinished",
  "balance.low": "balanceLow",
  "post.failed": "postFailed",
};

const ALERT_EVENT: Record<AlertKind, WebhookEvent> = {
  avaliacao_nova: "review.new",
  avaliacao_negativa: "review.new",
  posicao: "rank.changed",
  ficha: "profile.changed",
  suspensao: "profile.changed",
  recuperado: "profile.changed",
  protection: "profile.changed",
  campaign_balance: "balance.low",
  post_failed: "post.failed",
};

export function eventOfAlert(kind: AlertKind): WebhookEvent {
  return ALERT_EVENT[kind];
}

export function isWebhookEvent(value: unknown): value is WebhookEvent {
  return typeof value === "string" && (WEBHOOK_EVENTS as readonly string[]).includes(value);
}

export function isWebhookKind(value: unknown): value is WebhookKind {
  return typeof value === "string" && (WEBHOOK_KINDS as readonly string[]).includes(value);
}

function parsed(raw: unknown): unknown {
  if (typeof raw !== "string") return raw;
  try {
    return JSON.parse(raw);
  } catch {
    return [];
  }
}

export function readEvents(raw: unknown): WebhookEvent[] {
  const list = parsed(raw);
  const chosen = Array.isArray(list) ? new Set(list.filter(isWebhookEvent)) : new Set<WebhookEvent>();
  return chosen.size ? WEBHOOK_EVENTS.filter((event) => chosen.has(event)) : [...WEBHOOK_EVENTS];
}
