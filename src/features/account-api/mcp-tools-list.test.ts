import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { handleMcpMessages } = await import("./mcp");
const { ACCOUNT_SCOPES } = await import("./scopes");

type Json = Record<string, unknown>;
type Tool = { name: string; inputSchema: Json };
type Context = Parameters<typeof handleMcpMessages>[0];

const context = {
  accountId: "budget-account",
  key: { id: "budget-key", accountId: "budget-account", name: "budget", prefix: "oms_budget", hash: "hash", scopes: [...ACCOUNT_SCOPES], createdById: null, createdAt: new Date(), lastUsedAt: null, revokedAt: null },
  locked: false,
} as unknown as Context;

async function result(method: string, params?: Json): Promise<Json> {
  const [reply] = await handleMcpMessages(context, [{ jsonrpc: "2.0", id: 1, method, params }]);
  return (reply as { result: Json }).result;
}

const listTools = async () => (await result("tools/list")).tools as Tool[];
const errorCode = (answer: Json) => (answer._meta as { error: { code: string } }).error.code;

describe("tools/list input schemas", () => {
  it("leaves out of inputSchema the limits that the server still enforces", async () => {
    const runGrid = (await listTools()).find((tool) => tool.name === "run_grid")!;
    assert.deepEqual(runGrid.inputSchema.additionalProperties, undefined);
    assert.deepEqual((runGrid.inputSchema.properties as Record<string, Json>).keyword, { type: "string" });
    assert.equal(errorCode(await result("tools/call", { name: "run_grid", arguments: { keyword: "x".repeat(81) } })), "invalid_params");
    assert.equal(errorCode(await result("tools/call", { name: "run_grid", arguments: { keyword: "" } })), "invalid_params");
    assert.equal(errorCode(await result("tools/call", { name: "run_grid", arguments: { keyword: "dentist", colour: "red" } })), "invalid_params");
  });

  it("keeps long text limits a model needs to write content", async () => {
    const publish = (await listTools()).find((tool) => tool.name === "publish_review_reply")!;
    assert.equal(((publish.inputSchema.properties as Record<string, Json>).text as Json).maxLength, 4000);
  });
});
