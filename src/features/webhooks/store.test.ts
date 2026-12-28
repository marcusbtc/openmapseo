import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "webhooks-"));
process.env.DATABASE_URL = `file:${path.join(directory, "webhooks.db")}`;
process.env.APP_SECRET = "webhook-test-secret-0123456789abcdef";
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const store = await import("./store");
const { verifySignature } = await import("./signature");
const { pinnedSender } = await import("./transport");
const { replaceJobReporter } = await import("@/platform/observability/jobs");
type SendRequest = import("./transport").SendRequest;
type SendAnswer = import("./transport").SendAnswer;

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

const NOW = new Date("2027-01-01T12:00:00Z");
let serial = 0;

async function account() {
  serial += 1;
  return (await db.account.create({ data: { name: `Hooks ${serial}` } })).id;
}

function sender(answers: Array<SendAnswer> = [{ status: 200, error: null, permanent: false }]) {
  const sent: SendRequest[] = [];
  return {
    sent,
    send: async (request: SendRequest) => {
      sent.push(request);
      return answers[Math.min(sent.length - 1, answers.length - 1)];
    },
  };
}

const sample = { title: "New 2-star review on Bakery", lines: ["Ana: cold bread"], link: "https://app.example.com/app/alerts", profileId: null, data: { rating: 2 } };

describe("webhook endpoints", () => {
  it("creates a webhook with a secret shown once, and stores the address encrypted", async () => {
    const accountId = await account();
    const created = await store.createEndpoint(accountId, { kind: "webhook", url: "https://hooks.example.com/in?token=abc", name: "CRM", events: ["review.new"] }, { production: true });
    assert.ok(created.ok);
    assert.match(created.secret ?? "", /^whsec_[A-Za-z0-9_-]{32}$/);
    const row = await db.webhookEndpoint.findUniqueOrThrow({ where: { id: created.endpoint.id } });
    assert.ok(!row.urlEncrypted.includes("hooks.example.com"));
    assert.equal(created.endpoint.urlHint, "https://hooks.example.com/in");
    const [listed] = await store.listEndpoints(accountId);
    assert.deepEqual([listed.kind, listed.name, listed.events, listed.active], ["webhook", "CRM", ["review.new"], true]);
    assert.equal("secret" in listed, false);
  });

  it("refuses private, plain http in production, wrong chat addresses and more than the limit", async () => {
    const accountId = await account();
    assert.deepEqual(await store.createEndpoint(accountId, { kind: "webhook", url: "https://10.0.0.8/in" }, { production: true }), { ok: false, code: "private" });
    assert.deepEqual(await store.createEndpoint(accountId, { kind: "webhook", url: "http://hooks.example.com/in" }, { production: true }), { ok: false, code: "https" });
    assert.deepEqual(await store.createEndpoint(accountId, { kind: "slack", url: "https://hooks.example.com/in" }, { production: true }), { ok: false, code: "slack" });
    const slack = await store.createEndpoint(accountId, { kind: "slack", url: "https://hooks.slack.com/services/T0/B0/xyzsecret" }, { production: true });
    assert.ok(slack.ok);
    assert.equal(slack.secret, null);
    assert.equal(slack.endpoint.urlHint, "hooks.slack.com/…cret");
    for (let index = 1; index < store.MAX_ENDPOINTS; index += 1) assert.ok((await store.createEndpoint(accountId, { kind: "webhook", url: `https://hooks.example.com/${index}` }, { production: true })).ok);
    assert.deepEqual(await store.createEndpoint(accountId, { kind: "webhook", url: "https://hooks.example.com/over" }, { production: true }), { ok: false, code: "limit" });
  });

  it("changes events, pauses, rotates the secret and deletes only inside the account", async () => {
    const accountId = await account();
    const other = await account();
    const created = await store.createEndpoint(accountId, { kind: "webhook", url: "https://hooks.example.com/in" }, { production: true });
    assert.ok(created.ok);
    assert.equal(await store.updateEndpoint(other, created.endpoint.id, { active: false }), null);
    const updated = await store.updateEndpoint(accountId, created.endpoint.id, { active: false, events: ["rank.changed", "balance.low"] });
    assert.deepEqual([updated?.active, updated?.events], [false, ["rank.changed", "balance.low"]]);
    const rotated = await store.rotateSecret(accountId, created.endpoint.id);
    assert.ok(rotated && rotated !== created.secret);
    assert.equal(await store.deleteEndpoint(other, created.endpoint.id), false);
    assert.equal(await store.deleteEndpoint(accountId, created.endpoint.id), true);
    assert.deepEqual(await store.listEndpoints(accountId), []);
  });
});

describe("webhook deliveries", () => {
  it("sends signed JSON only to active endpoints that take the event, once per key", async () => {
    const accountId = await account();
    const hook = await store.createEndpoint(accountId, { kind: "webhook", url: "https://hooks.example.com/in", events: ["review.new"] }, { production: true });
    const ranks = await store.createEndpoint(accountId, { kind: "webhook", url: "https://hooks.example.com/ranks", events: ["rank.changed"] }, { production: true });
    const paused = await store.createEndpoint(accountId, { kind: "webhook", url: "https://hooks.example.com/paused", events: ["review.new"] }, { production: true });
    assert.ok(hook.ok && ranks.ok && paused.ok);
    await store.updateEndpoint(accountId, paused.endpoint.id, { active: false });
    const mock = sender();
    const queued = await store.emitEvent(accountId, "review.new", "review:1", sample, { send: mock.send, now: () => NOW });
    assert.equal(queued, 1);
    assert.equal(await store.emitEvent(accountId, "review.new", "review:1", sample, { send: mock.send, now: () => NOW }), 0);
    assert.equal(mock.sent.length, 1);
    const [request] = mock.sent;
    assert.equal(request.url, "https://hooks.example.com/in");
    assert.equal(request.headers["Content-Type"], "application/json");
    assert.equal(request.headers["X-OpenMapSEO-Event"], "review.new");
    const body = JSON.parse(request.body) as { id: string; event: string; createdAt: string; data: { title: string; data: { rating: number } } };
    assert.deepEqual([body.event, body.createdAt, body.data.title, body.data.data.rating], ["review.new", NOW.toISOString(), sample.title, 2]);
    assert.equal(body.id, request.headers["X-OpenMapSEO-Delivery"]);
    assert.ok(verifySignature(hook.secret!, request.headers["X-OpenMapSEO-Signature"], request.body, NOW.getTime() / 1000));
    const [log] = await store.deliveryLog(accountId, hook.endpoint.id);
    assert.deepEqual([log.status, log.attempts, log.responseCode, log.event], ["delivered", 1, 200, "review.new"]);
  });

  it("formats Slack and Discord messages instead of the raw JSON", async () => {
    const accountId = await account();
    assert.ok((await store.createEndpoint(accountId, { kind: "slack", url: "https://hooks.slack.com/services/T0/B0/abc" }, { production: true })).ok);
    assert.ok((await store.createEndpoint(accountId, { kind: "discord", url: "https://discord.com/api/webhooks/1/abc" }, { production: true })).ok);
    const mock = sender();
    assert.equal(await store.emitEvent(accountId, "balance.low", "balance:1", sample, { send: mock.send, now: () => NOW }), 2);
    const slack = mock.sent.find((request) => request.url.includes("slack"));
    const discord = mock.sent.find((request) => request.url.includes("discord"));
    assert.ok(JSON.parse(slack!.body).blocks);
    assert.ok(JSON.parse(discord!.body).embeds);
    assert.equal(slack!.headers["X-OpenMapSEO-Signature"], undefined);
  });

  it("retries a failed delivery with backoff, then gives up after the last attempt", async () => {
    const accountId = await account();
    const hook = await store.createEndpoint(accountId, { kind: "webhook", url: "https://hooks.example.com/down" }, { production: true });
    assert.ok(hook.ok);
    const mock = sender([{ status: 503, error: "http 503", permanent: false }]);
    await store.emitEvent(accountId, "post.failed", "post:1", sample, { send: mock.send, now: () => NOW });
    let [log] = await store.deliveryLog(accountId, hook.endpoint.id);
    assert.deepEqual([log.status, log.attempts, log.responseCode, log.nextAttemptAt], ["pending", 1, 503, new Date(NOW.getTime() + 60_000).toISOString()]);
    assert.equal((await store.retryDue({ send: mock.send, now: () => new Date(NOW.getTime() + 30_000) })).attempted, 0);
    let at = NOW;
    for (const minutes of [1, 5, 30, 120, 720]) {
      at = new Date(at.getTime() + minutes * 60_000);
      const moment = at;
      assert.equal((await store.retryDue({ send: mock.send, now: () => moment })).attempted, 1);
    }
    [log] = await store.deliveryLog(accountId, hook.endpoint.id);
    assert.deepEqual([log.status, log.attempts, log.nextAttemptAt], ["failed", 6, null]);
    assert.equal(mock.sent.length, 6);
  });

  it("closes a delivery whose last attempt was interrupted, without sending it again", async () => {
    const accountId = await account();
    const hook = await store.createEndpoint(accountId, { kind: "webhook", url: "https://hooks.example.com/stopped" }, { production: true });
    assert.ok(hook.ok);
    const mock = sender([{ status: 503, error: "http 503", permanent: false }]);
    await store.emitEvent(accountId, "post.failed", "post:stopped", sample, { send: mock.send, now: () => NOW });
    await db.webhookDelivery.updateMany({ where: { endpointId: hook.endpoint.id }, data: { attempts: 6, claimedUntil: new Date(NOW.getTime() + 60_000) } });
    await store.retryDue({ send: mock.send, now: () => new Date(NOW.getTime() + 30_000) });
    assert.equal((await store.deliveryLog(accountId, hook.endpoint.id))[0].status, "pending");
    await store.retryDue({ send: mock.send, now: () => new Date(NOW.getTime() + 61_000) });
    const [log] = await store.deliveryLog(accountId, hook.endpoint.id);
    assert.deepEqual([log.status, log.error, mock.sent.length], ["failed", "interrupted", 1]);
  });

  for (const [late, final] of [["a failure", { status: 503, error: "http 503", permanent: false }], ["a success", { status: 200, error: null, permanent: false }]] as const) {
    it(`keeps a delivery delivered when an older attempt ends late with ${late}`, async () => {
      const accountId = await account();
      const hook = await store.createEndpoint(accountId, { kind: "webhook", url: "https://hooks.example.com/slow" }, { production: true });
      assert.ok(hook.ok);
      const newer = sender();
      let release = () => {};
      const waiting = new Promise<void>((resolve) => void (release = resolve));
      let started = () => {};
      const sending = new Promise<void>((resolve) => void (started = resolve));
      const first = store.emitEvent(accountId, "review.new", `review:${late}`, sample, {
        now: () => NOW,
        send: async () => {
          started();
          await waiting;
          return final;
        },
      });
      await sending;
      await store.retryDue({ send: newer.send, now: () => new Date(NOW.getTime() + 61_000) });
      release();
      await first;
      await store.retryDue({ send: newer.send, now: () => new Date(NOW.getTime() + 86_400_000) });
      const [log] = await store.deliveryLog(accountId, hook.endpoint.id);
      assert.deepEqual([log.status, log.attempts, newer.sent.length], ["delivered", 2, 1]);
    });
  }

  it("reports a retry that breaks on our side, with the job and the account, and goes on with the batch", async () => {
    const sent: Array<{ error: unknown; tags: Record<string, string> | undefined }> = [];
    const restore = replaceJobReporter(async (error, ctx) => {
      sent.push({ error, tags: ctx.tags });
    });
    try {
      const accountId = await account();
      const hook = await store.createEndpoint(accountId, { kind: "webhook", url: "https://hooks.example.com/flaky" }, { production: true });
      assert.ok(hook.ok);
      const mock = sender([{ status: 503, error: "http 503", permanent: false }]);
      await store.emitEvent(accountId, "post.failed", "post:flaky", sample, { send: mock.send, now: () => NOW });
      const failure = new TypeError("boom");
      let calls = 0;
      const later = new Date(NOW.getTime() + 10 * 86_400_000);
      const summary = await store.retryDue({
        send: mock.send,
        now: () => {
          calls += 1;
          if (calls >= 3) throw failure;
          return later;
        },
      });
      assert.equal(summary.attempted, 0);
      assert.deepEqual(sent, [{ error: failure, tags: { job: "webhook-retries", account_id: accountId } }]);
    } finally {
      restore();
    }
  });

  it("stops at once when the address resolves to a private network", async () => {
    const accountId = await account();
    const hook = await store.createEndpoint(accountId, { kind: "webhook", url: "https://rebind.example.com/in" }, { production: true });
    assert.ok(hook.ok);
    const send = pinnedSender(async () => [{ address: "169.254.169.254", family: 4 }], () => true);
    await store.emitEvent(accountId, "rank.changed", "rank:1", sample, { send, now: () => NOW });
    const [log] = await store.deliveryLog(accountId, hook.endpoint.id);
    assert.deepEqual([log.status, log.error, log.attempts], ["failed", "private", 1]);
  });

  it("sends a test event on request and records it in the log", async () => {
    const accountId = await account();
    const hook = await store.createEndpoint(accountId, { kind: "webhook", url: "https://hooks.example.com/in", events: ["rank.changed"] }, { production: true });
    assert.ok(hook.ok);
    const mock = sender();
    const result = await store.testEndpoint(accountId, hook.endpoint.id, { title: "Test from Open Map SEO", lines: [], link: null }, { send: mock.send, now: () => NOW });
    assert.deepEqual(result && result !== "limit" && [result.status, result.responseCode], ["delivered", 200]);
    assert.equal(JSON.parse(mock.sent[0].body).event, "test");
    assert.equal(await store.testEndpoint(await account(), hook.endpoint.id, { title: "x", lines: [], link: null }, { send: mock.send, now: () => NOW }), null);
  });

  it("allows 10 tests per destination an hour, then refuses without sending", async () => {
    const accountId = await account();
    const hook = await store.createEndpoint(accountId, { kind: "webhook", url: "https://hooks.example.com/busy" }, { production: true });
    assert.ok(hook.ok);
    const mock = sender();
    const content = { title: "Test", lines: [], link: null };
    for (let i = 0; i < store.TESTS_PER_HOUR; i += 1) assert.notEqual(await store.testEndpoint(accountId, hook.endpoint.id, content, { send: mock.send, now: () => NOW }), "limit");
    assert.equal(await store.testEndpoint(accountId, hook.endpoint.id, content, { send: mock.send, now: () => NOW }), "limit");
    assert.equal(mock.sent.length, store.TESTS_PER_HOUR);
    assert.equal(store.TESTS_PER_HOUR, 10);
  });
});
