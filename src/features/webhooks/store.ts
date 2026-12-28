import "server-only";

import { randomBytes, randomUUID } from "node:crypto";

import { decryptSecret, encryptSecret } from "@/platform/ai/vault";
import { db } from "@/platform/db/db";
import { reportJobError } from "@/platform/observability/jobs";
import { limitExceeded } from "@/platform/rate-limit";

import { checkUrl, type UrlProblem } from "./address";
import { chatBody, type ChatMessage } from "./chat";
import { isWebhookEvent, readEvents, WEBHOOK_EVENTS, type WebhookEvent, type WebhookKind } from "./events";
import { eventBody, type EventContent } from "./payload";
import { MAX_ATTEMPTS, nextAttempt } from "./retry";
import { signatureHeader, SIGNATURE_HEADER } from "./signature";
import { isProduction, pinnedSender, type Sender } from "./transport";

export const MAX_ENDPOINTS = 10;
export const TESTS_PER_HOUR = 10;
const LOG_SIZE = 20;
const CLAIM_MS = 60_000;
const BATCH = 50;

export type DeliveryDeps = { send: Sender; now: () => Date };
const liveDeliveryDeps = (): DeliveryDeps => ({ send: pinnedSender(), now: () => new Date() });

export type EndpointView = { id: string; kind: WebhookKind; name: string; urlHint: string; events: WebhookEvent[]; active: boolean; createdAt: string };
type DeliveryStatus = "pending" | "delivered" | "failed";
export type DeliveryView = { id: string; event: string; status: DeliveryStatus; attempts: number; responseCode: number | null; error: string | null; nextAttemptAt: string | null; deliveredAt: string | null; createdAt: string };
export type { EventContent };

type EndpointRow = { id: string; kind: string; name: string; urlHint: string; eventsJson: string; active: boolean; createdAt: Date };
type DeliveryRow = { id: string; event: string; status: string; attempts: number; responseCode: number | null; error: string | null; nextAttemptAt: Date; deliveredAt: Date | null; createdAt: Date };

const kindOf = (value: string): WebhookKind => (value === "slack" || value === "discord" ? value : "webhook");

function endpointView(row: EndpointRow): EndpointView {
  return { id: row.id, kind: kindOf(row.kind), name: row.name, urlHint: row.urlHint, events: readEvents(row.eventsJson), active: row.active, createdAt: row.createdAt.toISOString() };
}

function deliveryView(row: DeliveryRow): DeliveryView {
  return {
    id: row.id,
    event: row.event,
    status: row.status === "delivered" || row.status === "failed" ? row.status : "pending",
    attempts: row.attempts,
    responseCode: row.responseCode,
    error: row.error,
    nextAttemptAt: row.status === "pending" ? row.nextAttemptAt.toISOString() : null,
    deliveredAt: row.deliveredAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

function hintOf(kind: WebhookKind, url: URL): string {
  if (kind === "webhook") return `${url.origin}${url.pathname}`.slice(0, 120);
  return `${url.host}/…${url.pathname.slice(-4)}`;
}

const newSecret = () => `whsec_${randomBytes(24).toString("base64url")}`;

export type CreateInput = { kind: WebhookKind; url: string; name?: string; events?: unknown };
export type CreateResult = { ok: true; endpoint: EndpointView; secret: string | null } | { ok: false; code: UrlProblem | "limit" };

export async function createEndpoint(accountId: string, input: CreateInput, options: { production: boolean } = { production: isProduction() }): Promise<CreateResult> {
  const checked = checkUrl(input.url, { production: options.production, kind: input.kind });
  if (!checked.ok) return checked;
  if ((await db.webhookEndpoint.count({ where: { accountId } })) >= MAX_ENDPOINTS) return { ok: false, code: "limit" };
  const secret = input.kind === "webhook" ? newSecret() : null;
  const row = await db.webhookEndpoint.create({
    data: {
      accountId,
      kind: input.kind,
      name: (input.name ?? "").trim().slice(0, 60),
      urlEncrypted: encryptSecret(checked.url.href),
      urlHint: hintOf(input.kind, checked.url),
      secretEncrypted: secret ? encryptSecret(secret) : null,
      eventsJson: JSON.stringify(readEvents(input.events ?? [])),
    },
  });
  return { ok: true, endpoint: endpointView(row), secret };
}

export async function listEndpoints(accountId: string): Promise<EndpointView[]> {
  const rows = await db.webhookEndpoint.findMany({ where: { accountId }, orderBy: { createdAt: "asc" } });
  return rows.map(endpointView);
}

export async function updateEndpoint(accountId: string, id: string, change: { active?: boolean; events?: unknown; name?: string }): Promise<EndpointView | null> {
  const found = await db.webhookEndpoint.findFirst({ where: { id, accountId }, select: { id: true } });
  if (!found) return null;
  const row = await db.webhookEndpoint.update({
    where: { id },
    data: {
      ...(typeof change.active === "boolean" ? { active: change.active } : {}),
      ...(change.events !== undefined ? { eventsJson: JSON.stringify(readEvents(change.events)) } : {}),
      ...(typeof change.name === "string" ? { name: change.name.trim().slice(0, 60) } : {}),
    },
  });
  return endpointView(row);
}

export async function rotateSecret(accountId: string, id: string): Promise<string | null> {
  const found = await db.webhookEndpoint.findFirst({ where: { id, accountId, kind: "webhook" }, select: { id: true } });
  if (!found) return null;
  const secret = newSecret();
  await db.webhookEndpoint.update({ where: { id }, data: { secretEncrypted: encryptSecret(secret) } });
  return secret;
}

export async function deleteEndpoint(accountId: string, id: string): Promise<boolean> {
  return (await db.webhookEndpoint.deleteMany({ where: { id, accountId } })).count === 1;
}

export async function deliveryLog(accountId: string, endpointId: string, limit = LOG_SIZE): Promise<DeliveryView[]> {
  const rows = await db.webhookDelivery.findMany({ where: { accountId, endpointId }, orderBy: [{ createdAt: "desc" }, { id: "desc" }], take: Math.min(Math.max(limit, 1), 100) });
  return rows.map(deliveryView);
}

function payloadOf(kind: WebhookKind, id: string, event: WebhookEvent | "test", content: EventContent, at: Date): string {
  if (kind !== "webhook") {
    const message: ChatMessage = { event, title: content.title, lines: content.lines, link: content.link };
    return JSON.stringify(chatBody(kind, message));
  }
  return eventBody(id, event, content, at);
}

async function queue(endpoint: { id: string; accountId: string; kind: string }, event: WebhookEvent | "test", key: string, content: EventContent, now: Date): Promise<string | null> {
  const id = randomUUID();
  try {
    await db.webhookDelivery.create({ data: { id, endpointId: endpoint.id, accountId: endpoint.accountId, event, key: key.slice(0, 300), payloadJson: payloadOf(kindOf(endpoint.kind), id, event, content, now), nextAttemptAt: now, createdAt: now } });
    return id;
  } catch {
    return null;
  }
}

async function attempt(id: string, deps: DeliveryDeps): Promise<DeliveryRow | null> {
  const now = deps.now();
  const claimed = await db.webhookDelivery.updateMany({
    where: { id, OR: [{ status: "pending", nextAttemptAt: { lte: now }, claimedUntil: null }, { status: "pending", claimedUntil: { lt: now } }] },
    data: { claimedUntil: new Date(now.getTime() + CLAIM_MS), attempts: { increment: 1 } },
  });
  if (claimed.count !== 1) return null;
  const row = await db.webhookDelivery.findUniqueOrThrow({ where: { id }, include: { endpoint: true } });
  const headers: Record<string, string> = { "Content-Type": "application/json", "User-Agent": "OpenMapSEO-Webhooks/1", "X-OpenMapSEO-Event": row.event, "X-OpenMapSEO-Delivery": row.id };
  let answer;
  try {
    if (row.endpoint.kind === "webhook" && row.endpoint.secretEncrypted) headers[SIGNATURE_HEADER] = signatureHeader(decryptSecret(row.endpoint.secretEncrypted), Math.floor(now.getTime() / 1000), row.payloadJson);
    answer = await deps.send({ url: decryptSecret(row.endpoint.urlEncrypted), body: row.payloadJson, headers: row.endpoint.kind === "webhook" ? headers : { "Content-Type": "application/json", "User-Agent": headers["User-Agent"] } });
  } catch (error) {
    answer = { status: null, error: error instanceof Error ? error.message.slice(0, 120) : "error", permanent: false };
  }
  const done = deps.now();
  const retryAt = answer.error && !answer.permanent ? nextAttempt(row.attempts, done) : null;
  if (answer.error) {
    await db.webhookDelivery.updateMany({
      where: { id, status: "pending", attempts: row.attempts },
      data: { status: retryAt ? "pending" : "failed", claimedUntil: null, responseCode: answer.status, error: answer.error, ...(retryAt ? { nextAttemptAt: retryAt } : {}) },
    });
  } else {
    await db.webhookDelivery.updateMany({ where: { id, status: { not: "delivered" } }, data: { status: "delivered", claimedUntil: null, responseCode: answer.status, error: null, deliveredAt: done } });
  }
  return db.webhookDelivery.findUnique({ where: { id } });
}

export async function emitEvent(accountId: string, event: WebhookEvent, key: string, content: EventContent, deps: DeliveryDeps = liveDeliveryDeps()): Promise<number> {
  const endpoints = await db.webhookEndpoint.findMany({ where: { accountId, active: true }, select: { id: true, accountId: true, kind: true, eventsJson: true } });
  const now = deps.now();
  const ids: string[] = [];
  for (const endpoint of endpoints) {
    if (!readEvents(endpoint.eventsJson).includes(event)) continue;
    const id = await queue(endpoint, event, `${event}:${key}`, content, now);
    if (id) ids.push(id);
  }
  await Promise.all(ids.map((id) => attempt(id, deps).catch((error: unknown) => reportJobError("webhook-delivery", error, { accountId }).then(() => null))));
  return ids.length;
}

export async function testEndpoint(accountId: string, endpointId: string, content: EventContent, deps: DeliveryDeps = liveDeliveryDeps()): Promise<DeliveryView | null | "limit"> {
  const endpoint = await db.webhookEndpoint.findFirst({ where: { id: endpointId, accountId }, select: { id: true, accountId: true, kind: true } });
  if (!endpoint) return null;
  if (limitExceeded("webhook-test", endpoint.id, TESTS_PER_HOUR, 3_600_000)) return "limit";
  const id = await queue(endpoint, "test", `test:${randomUUID()}`, content, deps.now());
  if (!id) return null;
  const row = await attempt(id, deps);
  return row ? deliveryView(row) : null;
}

async function closeInterrupted(now: Date): Promise<void> {
  await db.webhookDelivery.updateMany({ where: { status: "pending", attempts: { gte: MAX_ATTEMPTS }, claimedUntil: { lt: now } }, data: { status: "failed", claimedUntil: null, error: "interrupted" } });
}

export async function retryDue(deps: DeliveryDeps = liveDeliveryDeps()): Promise<{ attempted: number; delivered: number }> {
  const now = deps.now();
  await closeInterrupted(now);
  const due = await db.webhookDelivery.findMany({
    where: { status: "pending", OR: [{ nextAttemptAt: { lte: now }, claimedUntil: null }, { claimedUntil: { lt: now } }], attempts: { lt: MAX_ATTEMPTS } },
    orderBy: { nextAttemptAt: "asc" },
    take: BATCH,
    select: { id: true, accountId: true },
  });
  let attempted = 0;
  let delivered = 0;
  for (const { id, accountId } of due) {
    const row = await attempt(id, deps).catch((error: unknown) => reportJobError("webhook-retries", error, { accountId }).then(() => null));
    if (!row) continue;
    attempted += 1;
    if (row.status === "delivered") delivered += 1;
  }
  return { attempted, delivered };
}

export function eventsFrom(raw: unknown): WebhookEvent[] {
  return Array.isArray(raw) ? WEBHOOK_EVENTS.filter((event) => raw.some((item) => isWebhookEvent(item) && item === event)) : [];
}
