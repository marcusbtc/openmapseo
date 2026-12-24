import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, readdirSync, rmSync, statSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { DEFAULT_OUTBOX_DIR, RESEND_ENDPOINT, chooseTransport, deliverEmail, outboxDir, outboxFileName, saveToOutbox, type EmailMessage } from "./email-transport";

const directory = mkdtempSync(path.join(tmpdir(), "outbox-"));
after(() => rmSync(directory, { recursive: true, force: true }));

const message: EmailMessage = {
  from: "Open Map SEO <hello@example.com>",
  to: "ana@example.com",
  subject: "Confirm your email",
  html: "<p>Hi</p>",
  text: "Hi",
};

type Call = { url: string; init: RequestInit };

function fakeFetch(status: number, body = "{}"): { calls: Call[]; request: typeof fetch } {
  const calls: Call[] = [];
  const request = (async (url: string | URL | Request, init?: RequestInit) => {
    calls.push({ url: String(url), init: init ?? {} });
    return new Response(body, { status });
  }) as typeof fetch;
  return { calls, request };
}

describe("email transport choice", () => {
  it("uses Resend only when there is a key", () => {
    assert.equal(chooseTransport("re_123"), "resend");
    assert.equal(chooseTransport(undefined), "outbox");
    assert.equal(chooseTransport(null), "outbox");
    assert.equal(chooseTransport(""), "outbox");
    assert.equal(chooseTransport("   "), "outbox");
  });

  it("with a key posts to Resend with HTML and plain text and writes no file", async () => {
    const outbox = path.join(directory, "with-key");
    const { calls, request } = fakeFetch(200);
    const delivery = await deliverEmail(message, { apiKey: " re_123 ", outbox, request });
    assert.deepEqual(delivery, { transport: "resend" });
    assert.equal(calls.length, 1);
    assert.equal(calls[0].url, RESEND_ENDPOINT);
    assert.equal(calls[0].init.method, "POST");
    assert.equal((calls[0].init.headers as Record<string, string>).authorization, "Bearer re_123");
    assert.deepEqual(JSON.parse(String(calls[0].init.body)), {
      from: message.from,
      to: ["ana@example.com"],
      subject: "Confirm your email",
      html: "<p>Hi</p>",
      text: "Hi",
    });
    assert.throws(() => readdirSync(outbox), /ENOENT/);
  });

  it("sends the reply address and the attachments when a message has them", async () => {
    const { calls, request } = fakeFetch(200);
    const attachments = [{ filename: "screenshot.jpg", content: "aGk=" }];
    await deliverEmail({ ...message, replyTo: "owner@example.com", attachments }, { apiKey: "re_123", outbox: directory, request });
    const body = JSON.parse(String(calls[0].init.body));
    assert.equal(body.reply_to, "owner@example.com");
    assert.deepEqual(body.attachments, attachments);
  });

  it("without a key never calls the network and saves the message", async () => {
    const outbox = path.join(directory, "without-key");
    const { calls, request } = fakeFetch(200);
    const delivery = await deliverEmail(message, { apiKey: "", outbox, request });
    assert.equal(calls.length, 0);
    assert.equal(delivery.transport, "outbox");
    assert.equal(readdirSync(outbox).length, 1);
  });

  it("a Resend error reaches the caller instead of passing as sent", async () => {
    const { request } = fakeFetch(422, "invalid from");
    await assert.rejects(deliverEmail(message, { apiKey: "re_123", outbox: directory, request }), /Resend answered 422: invalid from/);
  });
});

describe("email outbox", () => {
  it("writes one private JSON file per message", async () => {
    const outbox = path.join(directory, "files");
    const now = new Date("2026-12-16T10:20:30.456Z");
    const first = await saveToOutbox(outbox, message, now);
    const second = await saveToOutbox(outbox, { ...message, to: "bia@example.com" }, now);
    assert.ok(first && second);
    assert.notEqual(first, second);
    assert.match(path.basename(first), /^2026-12-16T10-20-30-456Z-[0-9a-f]{8}\.json$/);
    assert.deepEqual(JSON.parse(readFileSync(first, "utf8")), { createdAt: "2026-12-16T10:20:30.456Z", ...message });
    assert.equal(JSON.parse(readFileSync(second, "utf8")).to, "bia@example.com");
    assert.equal(statSync(first).mode & 0o777, 0o600);
    assert.equal(readdirSync(outbox).length, 2);
  });

  it("file names sort by time", () => {
    const earlier = outboxFileName(new Date("2026-12-16T10:20:30.456Z"), "ffffffff");
    const later = outboxFileName(new Date("2026-12-16T10:20:31.000Z"), "00000000");
    assert.ok(earlier < later);
  });

  it("a folder that cannot be written does not throw", async () => {
    const blocker = path.join(directory, "blocker");
    writeFileSync(blocker, "not a folder");
    const errors: unknown[][] = [];
    const original = console.error;
    console.error = (...items: unknown[]) => {
      errors.push(items);
    };
    try {
      assert.equal(await saveToOutbox(path.join(blocker, "outbox"), message), null);
      assert.deepEqual(await deliverEmail(message, { apiKey: undefined, outbox: path.join(blocker, "outbox") }), { transport: "outbox", file: null });
    } finally {
      console.error = original;
    }
    assert.equal(errors.length, 2);
  });

  it("uses dados/outbox unless EMAIL_OUTBOX_DIR points elsewhere", () => {
    assert.equal(DEFAULT_OUTBOX_DIR, "dados/outbox");
    assert.equal(outboxDir(undefined, "/srv/app"), "/srv/app/dados/outbox");
    assert.equal(outboxDir("  ", "/srv/app"), "/srv/app/dados/outbox");
    assert.equal(outboxDir("mail/out", "/srv/app"), "/srv/app/mail/out");
    assert.equal(outboxDir("/var/outbox", "/srv/app"), "/var/outbox");
  });
});
