import assert from "node:assert/strict";
import { afterEach, beforeEach, describe, it } from "node:test";

import type { ErrorContext } from "@/platform/observability/errors";
import { replaceJobReporter } from "@/platform/observability/jobs";

import { cronHandler } from "./route-handler";

const SECRET = "s".repeat(40);

describe("cron route handler", () => {
  const sent: Array<{ error: unknown; ctx: ErrorContext }> = [];
  let restore: () => void = () => undefined;
  beforeEach(() => {
    process.env.CRON_SECRET = SECRET;
    sent.length = 0;
    restore = replaceJobReporter(async (error, ctx) => {
      sent.push({ error, ctx });
    });
  });
  afterEach(() => restore());

  it("accepts the secret only in the Authorization header", async () => {
    const handler = cronHandler("scheduled-posts", async () => ({ ran: 1 }));
    const inQuery = await handler(new Request(`http://app/api/cron/scheduled-posts?secret=${SECRET}`));
    assert.equal(inQuery.status, 401);
    const inHeader = await handler(new Request("http://app/api/cron/scheduled-posts", { headers: { authorization: `Bearer ${SECRET}` } }));
    assert.equal(inHeader.status, 200);
    assert.equal((await inHeader.json()).ran, 1);
  });

  it("reports a job that throws under its name and answers 500", async () => {
    const error = new Error("db down");
    const handler = cronHandler("client-reports", async () => {
      throw error;
    });
    const answer = await handler(new Request("http://app/api/cron/client-reports", { headers: { authorization: `Bearer ${SECRET}` } }));
    assert.equal(answer.status, 500);
    assert.deepEqual(await answer.json(), { error: "failed" });
    assert.equal(sent.length, 1);
    assert.equal(sent[0]!.error, error);
    assert.equal(sent[0]!.ctx.tags?.job, "client-reports");
  });
});
