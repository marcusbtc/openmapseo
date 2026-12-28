import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

import { context, createKey, db, secondProfileId, type Context, type Json } from "../live-test-account";

const { handleMcpMessages } = await import("../mcp");
const { ACCOUNT_ACTIONS } = await import("../tools");
const { EVERYDAY_SET } = await import("./sets");
const { searchActions } = await import("./find-tools");

type Tool = { name: string };
type Answer = { isError: boolean; structuredContent: Json; content: Array<{ text: string }>; _meta?: Json };

const LIST_CEILING = 22_000;

async function mcp(method: string, params: Json = {}, key: Context["key"] = context.key, tools: string | null = EVERYDAY_SET) {
  const [reply] = (await handleMcpMessages({ accountId: context.accountId, key, locked: false }, [{ jsonrpc: "2.0", id: 1, method, params }], tools)) as Array<{ result: Json; error?: { message: string } }>;
  return reply!;
}
const run = async (name: string, args: Json = {}, key?: Context["key"]) => (await mcp("tools/call", { name, arguments: args }, key)).result as unknown as Answer;
const names = async (key?: Context["key"], tools?: string | null) => ((await mcp("tools/list", {}, key, tools)).result.tools as Tool[]).map((tool) => tool.name);

describe("everyday tools", () => {
  it("leaves the server as it was when the address does not ask for them", async () => {
    assert.deepEqual(await names(context.key, null), ACCOUNT_ACTIONS.map((action) => action.name));
    assert.deepEqual(await names(context.key, "unknown"), await names(context.key, null));
    assert.match(String((await mcp("initialize", {}, context.key, null)).result.instructions), /Start with get_account/);
  });

  it("lists a small set that a model can read whole", async () => {
    const tools = (await mcp("tools/list")).result.tools as Array<Json>;
    assert.equal(tools.length, 22);
    const read = JSON.stringify(tools.map(({ name, description, inputSchema }) => ({ name, description, inputSchema }))).length;
    assert.ok(read < LIST_CEILING, `${read} characters`);
  });

  it("finds each hidden tool by the words of its own name", () => {
    const lost = ACCOUNT_ACTIONS.filter((action) => !searchActions(ACCOUNT_ACTIONS, action.name.replace(/_/g, " ")).includes(action)).map((action) => action.name);
    assert.deepEqual(lost, []);
  });

  it("runs a found tool, and changes nothing through the tool that only reads", async () => {
    const found = (await run("find_tools", { query: "list webhooks" })).structuredContent.tools as Array<Json>;
    assert.equal(found.find((tool) => tool.name === "list_webhooks")?.use, "use_read_tool");
    assert.equal((await run("use_read_tool", { name: "list_webhooks" })).isError, false);
    const refused = await run("use_read_tool", { name: "create_client", arguments: { name: "Refused" } });
    assert.match(refused.content[0]!.text, /changes something/);
    assert.equal(await db.agencyClient.count({ where: { accountId: context.accountId, name: "Refused" } }), 0);
  });

  it("explains a wrong name and does not run itself", async () => {
    for (const name of ["no_such_tool", "use_tool"]) assert.match((await run("use_tool", { name })).content[0]!.text, /No tool is named/);
    assert.match((await mcp("tools/call", { name: "no_such_tool" })).error!.message, /Unknown tool/);
  });

  it("says what the connection may not do, instead of only hiding those tools", async () => {
    const reader = { ...context.key, scopes: ["read"] };
    const tools = await names(reader);
    assert.deepEqual(tools.filter((name) => name.startsWith("use_")), ["use_read_tool"]);
    assert.match(String((await mcp("initialize", {}, reader)).result.instructions), /without permission to change anything in the account or to spend credits or publish/);
    assert.match(String((await run("find_tools", { query: "publish review reply" }, reader)).structuredContent.hint), /connect again and allow it/);
    assert.doesNotMatch(String((await mcp("initialize")).result.instructions), /without permission/);
  });

  it("keeps the scopes of the key on a tool that runs through another", async () => {
    const reader = { ...context.key, scopes: ["read"] };
    assert.equal((await names(reader)).includes("suggest_review_replies"), false);
    const refused = await run("use_tool", { name: "create_client", arguments: { name: "Refused" } }, reader);
    assert.match(refused.content[0]!.text, /^missing_scope/);
  });
});

describe("business by name", () => {
  let restricted: Context["key"];

  before(async () => {
    await db.googleProfile.create({ data: { accountId: context.accountId, name: "Hidden Café", city: "Paris", source: "manual" } });
    const employee = await db.user.create({ data: { accountId: context.accountId, name: "Employee", email: `employee-${Date.now()}@example.com`, passwordHash: "unused", role: "analista" } });
    await db.profileAccess.create({ data: { userId: employee.id, profileId: secondProfileId } });
    restricted = await createKey(context.accountId, "employee", employee.id);
  });

  it("takes part of the name, without accents or capitals", async () => {
    const { profileNamed } = await import("./names");
    const holder = { accountId: context.accountId, key: context.key, locked: false };
    assert.equal(await profileNamed(holder, "second"), secondProfileId);
    assert.ok(await profileNamed(holder, "hidden cafe"));
    await assert.rejects(profileNamed(holder, "nobody"), /No business matches "nobody".*Second location/);
  });

  it("does not name a business that the person of the key may not see", async () => {
    const { profileNamed } = await import("./names");
    const holder = { accountId: context.accountId, key: restricted, locked: false };
    await assert.rejects(profileNamed(holder, "hidden"), (error: Error) => !error.message.includes("Hidden Café"));
  });
});

describe("replies written by the agent", () => {
  const review = (id: string, more: Json = {}) => ({ accountId: context.accountId, reviewName: id, location: "accounts/7/locations/7", author: "Ana", stars: 5, text: "Great", reviewedAt: new Date(), syncedAt: new Date(), state: "none", ...more });

  before(async () => {
    await db.googleProfile.update({ where: { id: secondProfileId }, data: { googleLocation: "accounts/7/locations/7" } });
    await db.profileReview.createMany({ data: [review("r-open"), review("r-answered", { googleReply: "Thanks", state: "published" })] as never });
  });

  it("saves them as drafts and leaves an answered review alone", async () => {
    const answer = await run("suggest_review_replies", { items: ["r-open", "r-answered", "r-unknown"].map((id) => ({ id, text: "Thank you, Ana!" })) });
    assert.equal(answer.isError, false, answer.content[0]?.text);
    assert.equal(answer.structuredContent.total, 1);
    assert.deepEqual(answer.structuredContent.notSaved, ["r-answered", "r-unknown"]);
    const rows = await db.profileReview.findMany({ where: { accountId: context.accountId }, orderBy: { reviewName: "desc" }, select: { reviewName: true, state: true, draft: true, googleReply: true } });
    assert.deepEqual(rows, [{ reviewName: "r-open", state: "awaiting", draft: "Thank you, Ana!", googleReply: null }, { reviewName: "r-answered", state: "published", draft: null, googleReply: "Thanks" }]);
  });
});

describe("an account with many businesses", () => {
  const named = (name: string, city: string) => db.googleProfile.create({ data: { accountId: context.accountId, name, city, active: true, source: "google", googleLocation: `accounts/1/locations/${name}-${city}` } });

  before(async () => {
    const [centro] = await Promise.all([named("Aurora Centro", "Curitiba"), named("Aurora Centro", "Santos"), named("Aurora Norte", "Santos")]);
    const review = (stars: number, slug: string) => ({ accountId: context.accountId, reviewName: `${centro.googleLocation}/reviews/${slug}`, location: centro.googleLocation!, author: "Ana", stars, text: "Ok", reviewedAt: new Date(), syncedAt: new Date(), googleReply: null });
    await db.profileReview.createMany({ data: [review(1, "one"), review(5, "two")] });
  });

  it("finds one by the words of its name and city", async () => {
    const answer = (await run("list_locations", { query: "Aurora Centro de Curitiba" })).structuredContent as { total: number; locations: Array<Json> };
    assert.deepEqual([answer.total, answer.locations[0]!.city, answer.locations[0]!.unansweredByStars], [1, "Curitiba", { 1: 1, 5: 1 }]);
  });

  it("puts the most one-star reviews without a reply first and gives a page at a time", async () => {
    const answer = (await run("list_locations", { sort: "unanswered_1_star", limit: 1 })).structuredContent as { total: number; locations: Array<Json> };
    assert.equal(answer.locations.length, 1);
    assert.ok(answer.total > 1);
    assert.equal(answer.locations[0]!.city, "Curitiba");
  });

  it("tells same names apart by city, in the error and in the name", async () => {
    const refused = await run("list_grids", { profile_id: "Aurora Centro" });
    assert.match(refused.content[0]!.text, /Aurora Centro, Curitiba \(\w+\); Aurora Centro, Santos \(\w+\)/);
    assert.equal((await run("list_grids", { profile_id: "Aurora Centro, Santos" })).isError, false);
  });

  it("writes a post draft for the business the person named", async () => {
    const draft = (await run("create_post_draft", { title: "Open", text: "Open on Sunday", day: "2030-01-05", profile_id: "aurora norte" })).structuredContent as { id: string };
    const asked = await run("schedule_post", { id: draft.id, time: "10:00" });
    assert.match(asked.content[0]!.text, /at Aurora Norte, Santos, on 2030-01-05 at 10:00/);
  });
});

describe("tools found by a search", () => {
  it("run what spends or publishes apart from what does not, so a standing permission covers neither by accident", async () => {
    assert.match((await run("use_tool", { name: "delete_campaign", arguments: { id: "x" } })).content[0]!.text, /Run it with use_tool_with_approval/);
    assert.match((await run("use_tool_with_approval", { name: "delete_campaign", arguments: { id: "x" } })).content[0]!.text, /^confirmation_required/);
  });
});
