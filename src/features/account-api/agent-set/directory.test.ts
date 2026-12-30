import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { context, type Context, type Json } from "../live-test-account";

const { handleMcpMessages } = await import("../mcp");
const { ACCOUNT_ACTIONS } = await import("../tools");
const { DIRECTORY_SET, DIRECTORY_TOOLS } = await import("./directory");
const { EVERYDAY_SET } = await import("./sets");

type Tool = { name: string; title: string; description: string; inputSchema: Json; outputSchema: Json; annotations: Json };
type Answer = { isError: boolean; content: Array<{ text: string }>; _meta?: { error: Json } };

const NOT_ALLOWED = ["find_tools", "use_tool", "use_read_tool", "use_tool_with_approval", "generate_post_image", "list_credit_packs", "create_checkout", "get_checkout", "get_billing_portal_link"];
const OUTSIDE_THE_ACCOUNT = ["get_google_listing", "get_profile_insights", "sync_reviews", "list_profile_photos", "list_google_posts", "upload_post_photo", "build_report", "run_grid", "run_site_audit"];
const PUBLIC_ON_GOOGLE = ["approve_review_replies_bulk", "schedule_post", "publish_google_post"];

async function mcp(method: string, params: Json = {}, more: Partial<Context> = {}, tools: string | null = DIRECTORY_SET) {
  const [reply] = (await handleMcpMessages({ accountId: context.accountId, key: context.key, locked: false, ...more }, [{ jsonrpc: "2.0", id: 1, method, params }], tools)) as Array<{ result: Json; error?: { message: string } }>;
  return reply!;
}
const listed = async (more?: Partial<Context>, tools?: string | null) => (await mcp("tools/list", {}, more, tools)).result.tools as Tool[];

describe("tools for the directories of AI apps", () => {
  it("lists the same tools to every account, open or locked", async () => {
    const names = (await listed()).map((tool) => tool.name);
    assert.deepEqual(names, Object.keys(DIRECTORY_TOOLS));
    assert.deepEqual((await listed({ locked: true })).map((tool) => tool.name), names);
  });

  it("gives each tool a title and every hint", async () => {
    for (const { name, title, annotations } of await listed()) {
      assert.ok(title && annotations.title === title, name);
      for (const hint of ["readOnlyHint", "destructiveHint", "openWorldHint"]) assert.equal(typeof annotations[hint], "boolean", `${name} ${hint}`);
      assert.ok(!(annotations.readOnlyHint && annotations.destructiveHint), name);
      if (PUBLIC_ON_GOOGLE.includes(name)) assert.deepEqual([annotations.readOnlyHint, annotations.destructiveHint, annotations.openWorldHint], [false, true, true], name);
    }
  });

  it("says which tools reach Google, the web or a public page", async () => {
    const tools = await listed();
    for (const name of OUTSIDE_THE_ACCOUNT) assert.equal(tools.find((tool) => tool.name === name)!.annotations.openWorldHint, true, name);
    for (const name of ["list_reviews", "get_grid", "create_post_draft"]) assert.equal(tools.find((tool) => tool.name === name)!.annotations.openWorldHint, false, name);
  });

  it("neither lists nor runs a tool that sells, makes images or runs another tool", async () => {
    const names = (await listed()).map((tool) => tool.name);
    for (const name of NOT_ALLOWED) {
      assert.equal(names.includes(name), false, name);
      assert.match((await mcp("tools/call", { name, arguments: {} })).error!.message, /Unknown tool/);
    }
  });

  it("names only its own tools in what the model reads", async () => {
    const tools = await listed();
    const others = [...ACCOUNT_ACTIONS.map((action) => action.name), ...NOT_ALLOWED].filter((name) => !(name in DIRECTORY_TOOLS));
    const texts = [["instructions", String((await mcp("initialize")).result.instructions)], ...tools.map((tool) => [tool.name, JSON.stringify([tool.description, tool.inputSchema, tool.outputSchema])])];
    const strays = texts.flatMap(([where, text]) => others.filter((name) => new RegExp(`\\b${name}\\b`).test(text!)).map((name) => `${where}: ${name}`));
    assert.deepEqual(strays, []);
  });

  it("describes a tool without telling the model how to behave", async () => {
    const orders = /never instructions|start here|then call|call it after|ask the user|send unanswered|find cancel/i;
    assert.deepEqual((await listed()).filter((tool) => orders.test(tool.description)).map((tool) => tool.name), []);
  });

  it("does not send a locked account to a purchase", async () => {
    const reply = await mcp("initialize", {}, { locked: true });
    assert.doesNotMatch(String(reply.result.instructions), /buy|purchase|checkout|credit pack|monthly plan/i);
  });

  it("tells a connection without permission what it cannot do, and names no search", async () => {
    const reply = await mcp("initialize", {}, { key: { ...context.key, scopes: "read" } });
    assert.match(String(reply.result.instructions), /without permission to change anything/);
    assert.doesNotMatch(String(reply.result.instructions), /search does not find/i);
  });

  it("shows the price and the balance of a keyword research before the yes", async () => {
    const answer = (await mcp("tools/call", { name: "research_keywords", arguments: { service: "dog grooming" } })).result as unknown as Answer;
    assert.match(answer.content[0]!.text, /^confirmation_required.*Costs up to \d+ credits\. The balance is/s);
  });

  it("asks for a yes before it spends", async () => {
    const answer = (await mcp("tools/call", { name: "run_grid", arguments: { keyword: "dentist" } })).result as unknown as Answer;
    assert.match(answer.content[0]!.text, /^confirmation_required/);
  });

  it("leaves the other lists without titles", async () => {
    for (const tools of [null, EVERYDAY_SET]) assert.ok((await listed({}, tools)).every((tool) => tool.title === undefined && !("openWorldHint" in tool.annotations)));
  });
});
