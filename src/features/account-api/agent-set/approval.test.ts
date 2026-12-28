import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { context, db, secondProfileId, type Json } from "../live-test-account";

const { handleMcpMessages } = await import("../mcp");
const { ACCOUNT_ACTIONS } = await import("../tools");
const { costsCredits } = await import("./approval-question");
const { approvalCode, codeHolds, needsApproval } = await import("./approval");
const { decide, waitingWith } = await import("./approval-request");

type Answer = { isError?: boolean; resultType?: string; requestState?: string; inputRequests?: Record<string, { params: { message: string } }>; content: Array<{ text: string }>; structuredContent: Json; _meta?: { error?: { code: string } } };

const DIALOG = { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": { elicitation: { form: {} } } };
const FREE_TOOLS_THAT_MENTION_CREDITS = ["approve_review_reply", "create_post_draft"];

async function call(name: string, args: Json, more: Json = {}): Promise<Answer> {
  const [reply] = (await handleMcpMessages({ accountId: context.accountId, key: context.key, locked: false }, [{ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args, ...more } }], "best")) as Array<{ result: Answer }>;
  return reply!.result;
}
const campaigns = () => db.gridCampaign.count({ where: { accountId: context.accountId } });
const linkIn = (answer: Answer) => /\/oauth\/approval\?id=(\w+)/.exec(answer.content[0]!.text)![1]!;
const approve = (id: string, yes = true) => decide(context.accountId, "person", [id], yes);
const errorOf = (answer: Answer) => answer._meta?.error?.code;
const wanted = (keyword: string) => ({ profile_id: secondProfileId, keywords: [keyword], first_run: "next_slot" });

describe("approval before a call that spends or publishes", () => {
  it("does nothing first and says what the call costs", async () => {
    const before = await campaigns();
    const asked = await call("create_campaign", wanted("asked first"));
    assert.equal(asked._meta?.error?.code, "confirmation_required");
    assert.match(asked.content[0]!.text, /Each run costs 17 credits, about \d+ a month/);
    assert.equal(await campaigns(), before);
  });

  it("runs once after the person approves on the page, also when the call is repeated", async () => {
    const before = await campaigns();
    const id = linkIn(await call("create_campaign", wanted("on the page")));
    const waiting = await call("create_campaign", wanted("on the page"));
    assert.equal(linkIn(waiting), id);
    assert.match(waiting.content[0]!.text, /has not approved it on the page yet/);
    assert.equal(await approve(id), 1);
    const first = await call("create_campaign", wanted("on the page"));
    const again = await call("create_campaign", wanted("on the page"));
    assert.equal(first.isError, false, first.content[0]!.text);
    assert.deepEqual(again.structuredContent, first.structuredContent);
    assert.equal(await campaigns(), before + 1);
  });

  it("asks again for the same call when the approved one is half an hour old", async () => {
    const id = linkIn(await call("create_campaign", wanted("old yes")));
    await approve(id);
    assert.equal((await call("create_campaign", wanted("old yes"))).isError, false);
    await db.agentApproval.update({ where: { id }, data: { usedAt: new Date(Date.now() - 31 * 60_000) } });
    assert.notEqual(linkIn(await call("create_campaign", wanted("old yes"))), id);
  });

  it("does not take the yes for another call or another agent, nor a yes from another account", async () => {
    const id = linkIn(await call("create_campaign", wanted("one thing")));
    assert.equal(await decide("another account", "person", [id], true), 0);
    assert.equal(errorOf(await call("create_campaign", wanted("one thing"))), "confirmation_required");
    await approve(id);
    assert.equal(errorOf(await call("create_campaign", wanted("another thing"))), "confirmation_required");
    const others = { ...context.key, id: "another agent" };
    const [reply] = (await handleMcpMessages({ accountId: context.accountId, key: others, locked: false }, [{ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name: "create_campaign", arguments: wanted("one thing") } }], "best")) as Array<{ result: Answer }>;
    assert.equal(errorOf(reply!.result), "confirmation_required");
  });

  it("does nothing after a no, and asks again when the person wants it after all", async () => {
    const id = linkIn(await call("create_campaign", wanted("no thanks")));
    await approve(id, false);
    assert.equal(await approve(id), 0);
    assert.equal(errorOf(await call("create_campaign", wanted("no thanks"))), "declined");
    assert.notEqual(linkIn(await call("create_campaign", wanted("no thanks"))), id);
  });

  it("shows on one page all that the agent asked for, and nothing after a day", async () => {
    const id = linkIn(await call("create_campaign", wanted("first of two")));
    await call("create_campaign", wanted("second of two"));
    const page = await waitingWith(context.accountId, id);
    const words = "requests" in page ? page.requests.flatMap(({ shown }) => ("keywords" in shown ? shown.keywords : [])) : [];
    assert.ok(words.includes("first of two") && words.includes("second of two"));
    assert.deepEqual(await waitingWith("another account", id), { state: "expired" });
    assert.deepEqual(await waitingWith(context.accountId, id, Date.now() + 25 * 3600_000), { state: "expired" });
    assert.equal(await decide(context.accountId, "person", [id], true, Date.now() + 25 * 3600_000), 0);
  });

  it("does not check the box of an older request, unless the agent asks for it again", async () => {
    const old = linkIn(await call("create_campaign", wanted("older")));
    await db.agentApproval.update({ where: { id: old }, data: { createdAt: new Date(Date.now() - 5 * 60_000) } });
    const id = linkIn(await call("create_campaign", wanted("newer")));
    const earlier = async () => {
      const page = await waitingWith(context.accountId, id);
      return "requests" in page ? page.requests.filter((request) => request.earlier).map((request) => request.id) : [];
    };
    assert.deepEqual(await earlier(), [old]);
    assert.equal(linkIn(await call("create_campaign", wanted("older"))), old);
    assert.deepEqual(await earlier(), []);
  });

  it("never gives the agent a way to approve by itself", async () => {
    const asked = await call("create_campaign", wanted("by itself"));
    assert.equal(asked._meta && "openmapseo/approval" in asked._meta, false);
    const { args, what } = { args: wanted("by itself"), what: "" };
    const forged = approvalCode({ context, action: ACCOUNT_ACTIONS.find((item) => item.name === "create_campaign")!, args, what });
    assert.equal((await call("create_campaign", { ...args, confirm_code: forged })).isError, true);
    assert.equal(ACCOUNT_ACTIONS.some((action) => /approv.*agent|allowance/.test(action.name)), false);
  });

  it("signs the code of a window or a card for one call, one agent and half an hour", () => {
    const action = ACCOUNT_ACTIONS.find((item) => item.name === "run_grid")!;
    const mine = { context, action, args: { keyword: "a" }, what: "It costs 17 credits." };
    const signed = approvalCode(mine);
    assert.equal(codeHolds(mine, signed), true);
    assert.equal(codeHolds({ ...mine, args: { keyword: "b" } }, signed), false);
    assert.equal(codeHolds({ ...mine, what: "It costs 170 credits." }, signed), false);
    assert.equal(codeHolds({ ...mine, context: { ...context, key: { ...context.key, id: "other" } } }, signed), false);
    assert.equal(codeHolds(mine, signed, Date.now() + 31 * 60_000), false);
    assert.equal(codeHolds(mine, "nonsense"), false);
  });

  it("holds inside use_tool too", async () => {
    const asked = await call("use_tool_with_approval", { name: "delete_campaign", arguments: { id: "none" } });
    assert.equal(asked._meta?.error?.code, "confirmation_required");
  });

  it("asks in a window of the app when the app has one, and ignores a code from the assistant", async () => {
    const before = await campaigns();
    const asked = await call("create_campaign", wanted("window"), { _meta: DIALOG });
    assert.equal(asked.resultType, "input_required");
    assert.match(asked.inputRequests!.approval!.params.message, /17 credits/);
    const answer = (action: string) => call("create_campaign", wanted("window"), { _meta: DIALOG, requestState: asked.requestState, inputResponses: { approval: { action } } });
    assert.equal((await call("create_campaign", { ...wanted("window"), confirm_code: asked.requestState! }, { _meta: DIALOG })).isError, true);
    assert.equal((await answer("decline"))._meta?.error?.code, "declined");
    assert.equal(await campaigns(), before);
    assert.equal((await answer("accept")).isError, false);
    assert.equal(await campaigns(), before + 1);
  });

  const inWindow = (keyword: string, action?: string, requestState?: string) =>
    call("create_campaign", wanted(keyword), { _meta: DIALOG, ...(action ? { requestState, inputResponses: { approval: { action } } } : {}) });

  it("gives the page when the window closed without an answer, and never calls it a no", async () => {
    const before = await campaigns();
    const { requestState } = await inWindow("closed");
    const closed = await inWindow("closed", "cancel", requestState);
    assert.equal(errorOf(closed), "confirmation_required");
    assert.match(closed.content[0]!.text, /closed without an answer, which is not a no/);
    assert.equal((await inWindow("closed")).resultType, "input_required");
    await approve(linkIn(closed));
    assert.equal(await campaigns(), before);
    assert.equal((await inWindow("closed")).isError, false);
    assert.equal(await campaigns(), before + 1);
    assert.equal((await inWindow("closed")).resultType, "input_required");
  });

  it("runs once when the person says yes in the window and on the page", async () => {
    const before = await campaigns();
    const { requestState } = await inWindow("both");
    const link = linkIn(await inWindow("both", "cancel", requestState));
    const second = await inWindow("both");
    await approve(link);
    assert.equal((await inWindow("both", "accept", second.requestState)).isError, false);
    assert.equal((await inWindow("both")).resultType, "input_required");
    assert.equal(await campaigns(), before + 1);
  });

  it("does not run after a no on the page that followed a closed window", async () => {
    const { requestState } = await inWindow("no on the page");
    await approve(linkIn(await inWindow("no on the page", "cancel", requestState)), false);
    assert.equal(errorOf(await inWindow("no on the page")), "declined");
  });

  it("covers every tool that can spend credits", () => {
    const loose = ACCOUNT_ACTIONS.filter((action) => action.method === "POST" && !needsApproval(action) && /(costs?|charges?) .*credit/i.test(action.description)).map((action) => action.name);
    assert.deepEqual(loose.filter((name) => !FREE_TOOLS_THAT_MENTION_CREDITS.includes(name)), []);
  });

  it("has a name in every language for each tool that the page can show", () => {
    const shownApart = ["run_grid", "create_campaign", "schedule_post", "approve_review_replies_bulk", "publish_review_reply"];
    for (const locale of ["en", "pt-BR", "es"]) {
      const names = JSON.parse(readFileSync(new URL(`../../../../messages/${locale}/mcp-auth.json`, import.meta.url), "utf8")).mcpAuth.approval.toolName as Record<string, string>;
      assert.deepEqual(ACCOUNT_ACTIONS.filter((action) => needsApproval(action) && !names[action.name] && !shownApart.includes(action.name)).map((action) => action.name), [], locale);
    }
  });

  it("does not take a text of the person for the cost of the call", () => {
    assert.equal(costsCredits('It publishes on Google: "We take credit cards, \\"always\\""'), false);
    assert.equal(costsCredits('It measures "padaria" on 49 pins and costs 17 credits.'), true);
  });
});
