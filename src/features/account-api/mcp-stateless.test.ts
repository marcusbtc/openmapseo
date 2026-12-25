import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { context } from "./live-test-account";

const { handleMcpMessages } = await import("./mcp");

const VERSION_FIELD = "io.modelcontextprotocol/protocolVersion";

type Reply = { result?: { resultType?: string }; error?: { code: number } };

async function ask(method: string, params: object = {}, version?: string): Promise<Reply> {
  const message = { jsonrpc: "2.0", id: 1, method, params: { ...params, ...(version ? { _meta: { [VERSION_FIELD]: version } } : {}) } };
  return (await handleMcpMessages({ accountId: context.accountId, key: context.key, locked: false }, [message], "best"))[0] as Reply;
}

const REQUESTS: Array<[string, object?]> = [
  ["server/discover"],
  ["tools/list"],
  ["tools/call", { name: "get_credits", arguments: {} }],
  ["tools/call", { name: "get_grid", arguments: { id: "none" } }],
  ["resources/list"],
  ["resources/templates/list"],
];

describe("the stateless version of the protocol", () => {
  it("says in every result that it is complete, because the client refuses a result without it", async () => {
    for (const [method, params] of REQUESTS) assert.equal((await ask(method, params, "2026-07-28")).result?.resultType, "complete", method);
  });

  it("leaves the results of older clients as they were", async () => {
    for (const [method, params] of REQUESTS.slice(1)) assert.equal((await ask(method, params)).result?.resultType, undefined, method);
  });

  it("refuses a version that it does not know", async () => {
    assert.equal((await ask("tools/list", {}, "2027-01-01")).error?.code, -32022);
  });
});
