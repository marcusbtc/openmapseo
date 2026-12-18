import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import { envelopeSentry, logLine, type ErrorContext } from "./errors";
import { replaceJobReporter, reportJobError } from "./jobs";

type Sent = { error: unknown; ctx: ErrorContext };

function capture() {
  const sent: Sent[] = [];
  const restore = replaceJobReporter(async (error, ctx) => {
    sent.push({ error, ctx });
  });
  return { sent, restore };
}

describe("background job errors", () => {
  let restore: () => void = () => undefined;
  afterEach(() => restore());

  it("sends the error with the job name and the account id as tags", async () => {
    const box = capture();
    restore = box.restore;
    const error = new Error("boom");
    await reportJobError("review-auto-sync", error, { accountId: "acc_1" });
    assert.equal(box.sent.length, 1);
    assert.equal(box.sent[0]!.error, error);
    assert.deepEqual(box.sent[0]!.ctx, { metodo: "CRON", rota: "cron/review-auto-sync", tipo: "job", tags: { job: "review-auto-sync", account_id: "acc_1" } });
  });

  it("leaves the account tag out when the failure is not tied to one account", async () => {
    const box = capture();
    restore = box.restore;
    await reportJobError("scheduled-runs", new Error("x"));
    assert.deepEqual(box.sent[0]!.ctx.tags, { job: "scheduled-runs" });
  });

  it("never throws, even when the reporter fails", async () => {
    restore = replaceJobReporter(async () => {
      throw new Error("network down");
    });
    await reportJobError("insights-history", new Error("x"), { accountId: "a" });
  });

  it("puts the tags on the Sentry event and on the log line", () => {
    const ctx: ErrorContext = { metodo: "CRON", rota: "cron/webhook-retries", tipo: "job", tags: { job: "webhook-retries", account_id: "acc_9" } };
    const event = JSON.parse(envelopeSentry(new Error("x"), ctx, "https://k@h/1", new Date(0), "id1").split("\n")[2]!);
    assert.deepEqual(event.tags, { origem: "job", job: "webhook-retries", account_id: "acc_9" });
    assert.deepEqual(JSON.parse(logLine(new Error("x"), ctx)).tags, { job: "webhook-retries", account_id: "acc_9" });
  });

  it("masks tokens, keys and email addresses in the message and the stack before sending", () => {
    const error = new Error("GET https://x.test/v1?key=AIzaSecret123&b=1 failed for owner@example.com with Bearer abc.def and ya29.a0AfH6SMBxyz");
    error.stack = `Error: ${error.message}\n    at run (file.ts:1:1)`;
    const ctx: ErrorContext = { metodo: "CRON", rota: "cron/x", tipo: "job" };
    const text = envelopeSentry(error, ctx, "https://k@h/1", new Date(0), "id1") + logLine(error, ctx);
    for (const secret of ["AIzaSecret123", "owner@example.com", "abc.def", "ya29.a0AfH6SMBxyz"]) assert.equal(text.includes(secret), false, secret);
    assert.match(text, /key=\[redacted\]/);
  });
});
