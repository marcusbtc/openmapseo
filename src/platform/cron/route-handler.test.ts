import assert from "node:assert/strict";
import crypto from "node:crypto";
import { registerHooks, syncBuiltinESMExports } from "node:module";
import { afterEach, beforeEach, describe, it } from "node:test";

import type { ErrorContext } from "@/platform/observability/errors";
import { replaceJobReporter } from "@/platform/observability/jobs";

registerHooks({
  resolve: (specifier, context, nextResolve) => nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { cronHandler } = await import("./route-handler");

const SECRET = "s".repeat(40);

function call(authorization?: string): Request {
  return new Request("http://app/api/cron/scheduled-posts", { headers: authorization === undefined ? {} : { authorization } });
}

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

  it("answers 401 to every header but the exact secret, and to all of them while CRON_SECRET is empty", async () => {
    const handler = cronHandler("scheduled-posts", async () => ({ ran: 1 }));
    for (const header of [undefined, "", "Bearer ", SECRET, `Bearer ${SECRET.slice(1)}`, `Bearer ${SECRET}s`, `Bearer ${"x".repeat(SECRET.length)}`, `Basic ${SECRET}`]) {
      assert.equal((await handler(call(header))).status, 401, header);
    }
    process.env.CRON_SECRET = "";
    for (const header of [undefined, "Bearer ", `Bearer ${SECRET}`]) assert.equal((await handler(call(header))).status, 401, header);
  });

  it("compares the secret in constant time", async (t) => {
    const compare = t.mock.method(crypto, "timingSafeEqual");
    syncBuiltinESMExports();
    t.after(() => {
      compare.mock.restore();
      syncBuiltinESMExports();
    });
    const handler = cronHandler("scheduled-posts", async () => ({ ran: 1 }));
    assert.equal((await handler(call(`Bearer ${"x".repeat(SECRET.length)}`))).status, 401);
    assert.equal(compare.mock.callCount(), 1);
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
