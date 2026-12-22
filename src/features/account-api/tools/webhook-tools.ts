import "server-only";

import { z } from "zod";

import { WEBHOOK_EVENTS, WEBHOOK_KINDS } from "@/features/webhooks/events";
import { createEndpoint, deleteEndpoint, deliveryLog, listEndpoints, MAX_ENDPOINTS, rotateSecret, testEndpoint, updateEndpoint, type EndpointView } from "@/features/webhooks/store";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { isoDate, fail } from "@/features/account-api/shared";

const webhookId = z.string().min(1).max(64).describe("Destination id from list_webhooks.");
const events = z.array(z.enum(WEBHOOK_EVENTS)).min(1).max(WEBHOOK_EVENTS.length);

const endpoint = z.object({
  id: z.string(),
  kind: z.enum(WEBHOOK_KINDS).describe("webhook gets signed JSON; slack and discord get a formatted chat message."),
  name: z.string(),
  urlHint: z.string().describe("The address without its query string; chat addresses keep only the host and the last characters."),
  events: z.array(z.enum(WEBHOOK_EVENTS)),
  active: z.boolean(),
  createdAt: isoDate,
});

const delivery = z.object({
  id: z.string().describe("Same value as the X-OpenMapSEO-Delivery header and the id in the JSON body."),
  event: z.string().describe("The event name, or test."),
  status: z.enum(["pending", "delivered", "failed"]).describe("pending waits for a retry; failed gave up."),
  attempts: z.number(),
  responseCode: z.number().nullable().describe("HTTP status the destination answered, null when it could not be reached."),
  error: z.string().nullable(),
  nextAttemptAt: isoDate.nullable(),
  deliveredAt: isoDate.nullable(),
  createdAt: isoDate,
});

const out = (row: EndpointView) => row;

const listWebhooks = defineAction({
  name: "list_webhooks",
  description: "The destinations that receive this account's alerts: webhooks (signed JSON), Slack and Discord channels. Free.",
  scope: "read",
  method: "GET",
  path: "/webhooks",
  input: z.object({}),
  output: z.object({ webhooks: z.array(endpoint), events: z.array(z.enum(WEBHOOK_EVENTS)).describe("Every event a destination can take.") }),
  async run({ accountId }) {
    return { webhooks: (await listEndpoints(accountId)).map(out), events: [...WEBHOOK_EVENTS] };
  },
});

const createWebhook = defineAction({
  name: "create_webhook",
  description: `Add a destination for the account's alerts, up to ${MAX_ENDPOINTS}. A webhook gets a POST with JSON {id, event, createdAt, data} and the header X-OpenMapSEO-Signature: t=<unix time>,v1=<hex HMAC-SHA256 of "<time>.<raw body>" with the secret>. The secret is returned only here. Slack and Discord take their incoming-webhook address and get a formatted message. Failed deliveries are retried after 1, 5 and 30 minutes, 2 and 12 hours. Private, loopback and link-local addresses are refused, also after the DNS lookup. Free.`,
  scope: "write",
  method: "POST",
  path: "/webhooks",
  input: z.object({
    kind: z.enum(WEBHOOK_KINDS).default("webhook"),
    url: z.string().min(8).max(2000).describe("https address. For slack, https://hooks.slack.com/services/...; for discord, https://discord.com/api/webhooks/..."),
    name: z.string().max(60).optional(),
    events: events.optional().describe("Events to send. Omit for all."),
  }),
  output: endpoint.extend({ secret: z.string().nullable().describe("Signing secret of a webhook, shown only once. null for slack and discord.") }),
  async run({ accountId }, args) {
    const created = await createEndpoint(accountId, { kind: args.kind as (typeof WEBHOOK_KINDS)[number], url: String(args.url), name: typeof args.name === "string" ? args.name : "", events: args.events ?? [] });
    if (!created.ok) return fail(`webhook_${created.code}`);
    return { ...created.endpoint, secret: created.secret };
  },
});

const updateWebhook = defineAction({
  name: "update_webhook",
  description: "Turn a destination on or off, rename it or change its events. Only the fields sent change. Free.",
  scope: "write",
  method: "POST",
  path: "/webhooks/{id}",
  input: z.object({ id: webhookId, active: z.boolean().optional(), name: z.string().max(60).optional(), events: events.optional() }),
  output: endpoint,
  async run({ accountId }, args) {
    const updated = await updateEndpoint(accountId, String(args.id), { ...(typeof args.active === "boolean" ? { active: args.active } : {}), ...(typeof args.name === "string" ? { name: args.name } : {}), ...(args.events ? { events: args.events } : {}) });
    return updated ? out(updated) : fail("nao_encontrado");
  },
});

const deleteWebhook = defineAction({
  name: "delete_webhook",
  description: "Delete a destination and its delivery log. Free.",
  scope: "write",
  method: "POST",
  path: "/webhooks/{id}/delete",
  destructive: true,
  input: z.object({ id: webhookId }),
  output: z.object({ deleted: z.literal(true) }),
  async run({ accountId }, args) {
    return (await deleteEndpoint(accountId, String(args.id))) ? { deleted: true as const } : fail("nao_encontrado");
  },
});

const rotateWebhookSecret = defineAction({
  name: "rotate_webhook_secret",
  description: "Make a new signing secret for a webhook. The old one stops working at once. The new secret is returned only here. Free.",
  scope: "write",
  method: "POST",
  path: "/webhooks/{id}/secret",
  input: z.object({ id: webhookId }),
  output: z.object({ id: z.string(), secret: z.string() }),
  async run({ accountId }, args) {
    const secret = await rotateSecret(accountId, String(args.id));
    return secret ? { id: String(args.id), secret } : fail("nao_encontrado");
  },
});

const testWebhook = defineAction({
  name: "test_webhook",
  description: "Send a test event to a destination now and return the delivery, with the answer the destination gave. A failed test is not retried. At most 10 tests per destination an hour. Free.",
  scope: "write",
  method: "POST",
  path: "/webhooks/{id}/test",
  input: z.object({ id: webhookId }),
  output: delivery,
  async run({ accountId }, args) {
    const result = await testEndpoint(accountId, String(args.id), { title: "Test from Open Map SEO", lines: ["This destination receives your alerts."], link: null });
    if (result === "limit") fail("webhook_teste_limite");
    return result ?? fail("nao_encontrado");
  },
});

const listWebhookDeliveries = defineAction({
  name: "list_webhook_deliveries",
  description: "The latest deliveries to a destination, newest first: event, status, tries and the answer. Free.",
  scope: "read",
  method: "GET",
  path: "/webhooks/{id}/deliveries",
  input: z.object({ id: webhookId, limit: z.coerce.number().int().min(1).max(100).default(20) }),
  output: z.object({ deliveries: z.array(delivery) }),
  async run({ accountId }, args) {
    if (!(await listEndpoints(accountId)).some((row) => row.id === args.id)) return fail("nao_encontrado");
    return { deliveries: await deliveryLog(accountId, String(args.id), Number(args.limit)) };
  },
});

export const WEBHOOK_ACTIONS: AccountAction[] = [listWebhooks, createWebhook, updateWebhook, deleteWebhook, rotateWebhookSecret, testWebhook, listWebhookDeliveries];
