import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { healthResponse } from "./live-db";

describe("GET /api/health", () => {
  it("returns 200 when the database responds", async () => {
    const response = await healthResponse(async () => [{ "1": 1 }]);
    assert.equal(response.status, 200);
    assert.deepEqual(await response.json(), { ok: true });
    assert.equal(response.headers.get("cache-control"), "no-store");
  });

  it("returns 503 when the database fails, without echoing the error", async () => {
    const response = await healthResponse(async () => {
      throw new Error("connect ECONNREFUSED postgresql://usuario:senha@banco:5432/app (pg 8.23.1)");
    });
    assert.equal(response.status, 503);
    assert.equal(await response.text(), '{"ok":false}');
  });

  it("returns 503 when the database does not respond in time", async () => {
    const response = await healthResponse(() => new Promise(() => {}), 20);
    assert.equal(response.status, 503);
    assert.deepEqual(await response.json(), { ok: false });
  });
});
