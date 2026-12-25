import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

import { arrives, db, now, shop, START, wait, world } from "@/features/reviews/auto-reply/auto-reply-world";

const requestStub = new URL("../request-stub.ts", import.meta.url).href;

registerHooks({ resolve: (specifier, context, nextResolve) => nextResolve(specifier === "next/headers" ? requestStub : specifier, context) });
globalThis.fetch = () => Promise.reject(new Error("The network is off in tests."));

const { actionByName, AccountApiError } = await import("@/features/account-api/tools");
const { runAccountAction } = await import("@/features/account-api/run");
const { generateAccountKey } = await import("@/features/account-api/keys");
const { handleMcpMessages } = await import("@/features/account-api/mcp");
const { runAutoReplies } = await import("@/features/reviews/auto-reply/auto-reply-run");

type Json = Record<string, unknown>;
type Key = Awaited<ReturnType<typeof db.accountApiKey.create>>;
type Place = Awaited<ReturnType<typeof shop>>;

const ALL_SCOPES = ["read", "write", "run", "billing"];

async function keyOf(place: Place, options: { role?: string; scopes?: string[]; sees?: string[] } = {}): Promise<Key> {
  const generated = generateAccountKey();
  const user = await db.user.create({ data: { accountId: place.accountId, email: `${generated.prefix}@auto-reply.test`, name: "Person", passwordHash: "unused", role: options.role ?? "dono" } });
  for (const profileId of options.sees ?? []) await db.profileAccess.create({ data: { userId: user.id, profileId } });
  return db.accountApiKey.create({ data: { accountId: place.accountId, name: "agent", prefix: generated.prefix, hash: generated.hash, scopes: options.scopes ?? ALL_SCOPES, createdById: user.id } });
}

async function call(key: Key, name: string, args: Json = {}): Promise<Json> {
  return (await runAccountAction({ accountId: key.accountId, key, locked: false }, actionByName(name)!, args)) as Json;
}

async function runTool(key: Key, name: string, args: Json = {}): Promise<Json> {
  const action = actionByName(name)!;
  return (await action.run({ accountId: key.accountId, key, locked: false }, action.input.parse(args))) as Json;
}

async function refusal(run: Promise<unknown>): Promise<{ status: number; code: string; message: string }> {
  try {
    await run;
  } catch (error) {
    if (error instanceof AccountApiError) return { status: error.status, code: error.code, message: error.message };
    throw error;
  }
  return { status: 200, code: "ok", message: "" };
}

const only = (answer: Json) => (answer.profiles as Json[])[0]!;

describe("automatic replies over the API", () => {
  it("is off by default and shows the price, the limit and how soon a reply goes out", async () => {
    const place = await shop();
    const answer = await call(await keyOf(place), "get_review_auto_reply");
    assert.deepEqual(answer, {
      creditsPerReply: 1,
      maxRepliesPerRun: 10,
      fetchFrequency: "every_6_hours",
      repliesWithinHours: 7,
      profiles: [{ profileId: place.profile.id, name: "Bakery", status: "off", reason: null, since: null, acceptedCredits: null, waiting: 0 }],
    });
  });

  it("states the price and changes nothing until confirm is true", async () => {
    const place = await shop();
    const key = await keyOf(place);
    for (const confirm of [undefined, false]) {
      const refused = await refusal(call(key, "set_review_auto_reply", { profile_id: place.profile.id, status: "on", ...(confirm === undefined ? {} : { confirm }) }));
      assert.deepEqual([refused.status, refused.code], [400, "confirm_required"]);
      assert.match(refused.message, /takes 1 credit at the price in force/);
    }
    assert.equal(await db.reviewAutoReply.count({ where: { accountId: place.accountId } }), 0);
    const turnedOn = only(await call(key, "set_review_auto_reply", { profile_id: place.profile.id, status: "on", confirm: true }));
    assert.deepEqual([turnedOn.status, turnedOn.acceptedCredits], ["on", 1]);
  });

  it("refuses a price over max_credits", async () => {
    const place = await shop();
    const refused = await refusal(call(await keyOf(place), "set_review_auto_reply", { profile_id: place.profile.id, status: "on", confirm: true, max_credits: 0 }));
    assert.deepEqual([refused.status, refused.code], [409, "confirmation_failed"]);
    assert.equal(await db.reviewAutoReply.count({ where: { accountId: place.accountId } }), 0);
  });

  it("asks for the scope and the role that publishing a reply asks for", async () => {
    const place = await shop();
    const publish = actionByName("approve_review_replies_bulk")!;
    const set = actionByName("set_review_auto_reply")!;
    assert.deepEqual([set.scope, set.destructive], [publish.scope, publish.destructive]);
    const on = { profile_id: place.profile.id, status: "on", confirm: true };
    const keys: Array<[Key, Json, number, string]> = [
      [await keyOf(place, { scopes: ["read", "write"] }), on, 403, "missing_scope"],
      [await keyOf(place, { role: "leitor" }), on, 403, "manager_only"],
      [await keyOf(place, { role: "analista", sees: [place.profile.id] }), on, 403, "manager_only"],
      [await keyOf(place), { ...on, profile_id: "not-here" }, 404, "no_profile"],
    ];
    for (const [key, args, status, code] of keys) {
      const refused = await refusal(call(key, "set_review_auto_reply", args));
      assert.deepEqual([refused.status, refused.code], [status, code]);
    }
    assert.equal(await db.reviewAutoReply.count({ where: { accountId: place.accountId } }), 0);
  });

  it("keeps to the profiles that the person behind the key sees", async () => {
    const place = await shop();
    const other = await db.googleProfile.create({ data: { accountId: place.accountId, name: "Released", source: "google_empresa", googleLocation: `${place.location}-2` } });
    const analyst = await keyOf(place, { role: "analista", sees: [other.id] });
    const on = { status: "on", confirm: true };
    const refused = await refusal(runTool(analyst, "set_review_auto_reply", { ...on, profile_id: place.profile.id }));
    assert.deepEqual([refused.status, refused.code], [403, "forbidden"]);
    assert.deepEqual((await runTool(analyst, "get_review_auto_reply")).profiles, [{ profileId: other.id, name: "Released", status: "off", reason: null, since: null, acceptedCredits: null, waiting: 0 }]);
    assert.equal(only(await runTool(analyst, "set_review_auto_reply", { ...on, profile_id: other.id })).status, "on");
  });

  it("shows each automatic reply with its text and time, and one left for a person with the reason", async () => {
    const place = await shop();
    const key = await keyOf(place);
    const google = world();
    await place.turnOn();
    const sent = await arrives(place, google, "sent");
    await runAutoReplies(google.deps);
    wait(1000);
    const refused = await arrives(place, google, "refused");
    google.answerWith(() => ({ ok: true, text: "Call +1 512 555 0100 for a refund", inputTokens: 1, outputTokens: 1 }));
    await runAutoReplies(google.deps);
    const listed = (await call(key, "list_reviews", { all_profiles: true })).reviews as Array<{ id: string; automaticReply: Json | null }>;
    const automatic = new Map(listed.map((item) => [item.id, item.automaticReply]));
    assert.deepEqual(automatic.get(sent), { state: "published", text: google.sent[0]!.text, at: new Date(START).toISOString(), reason: null });
    assert.deepEqual(automatic.get(refused), { state: "held", text: null, at: now().toISOString(), reason: "text_refused" });
  });

  it("stops what was not sent when it is turned off", async () => {
    const place = await shop();
    const key = await keyOf(place);
    const google = world();
    await place.turnOn();
    await arrives(place, google, "r1");
    assert.equal(only(await call(key, "get_review_auto_reply", { profile_id: place.profile.id })).status, "on");
    assert.equal(only(await call(key, "set_review_auto_reply", { profile_id: place.profile.id, status: "off" })).status, "off");
    await runAutoReplies(google.deps);
    assert.equal(google.sent.length, 0);
    assert.equal(await place.balanceNow(), 20);
  });

  it("says why it is paused when the credits run out", async () => {
    const place = await shop(0);
    await place.turnOn();
    const answer = only(await call(await keyOf(place), "get_review_auto_reply"));
    assert.deepEqual([answer.status, answer.reason], ["paused", "no_credits"]);
  });

  it("is listed over MCP as a tool that changes what the public sees", async () => {
    const place = await shop();
    const [answer] = (await handleMcpMessages({ accountId: place.accountId, key: await keyOf(place), locked: false }, [{ jsonrpc: "2.0", id: 1, method: "tools/list" }])) as Json[];
    const tools = (answer!.result as { tools: Array<{ name: string; annotations: Json }> }).tools;
    assert.equal(tools.find((tool) => tool.name === "set_review_auto_reply")!.annotations.destructiveHint, true);
    assert.equal(tools.find((tool) => tool.name === "get_review_auto_reply")!.annotations.readOnlyHint, true);
  });
});
