import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { context, db, secondProfileId, type Json } from "../live-test-account";

const { handleMcpMessages } = await import("../mcp");
const { ACCOUNT_ACTIONS } = await import("../tools");
const { costsCredits } = await import("./approval-question");
const { approvalCode, codeHolds, needsApproval } = await import("./approval");

type Answer = { isError?: boolean; resultType?: string; requestState?: string; inputRequests?: Record<string, { params: { message: string } }>; content: Array<{ text: string }>; structuredContent: Json; _meta?: { error?: { code: string } } };

const DIALOG = { "io.modelcontextprotocol/protocolVersion": "2026-07-28", "io.modelcontextprotocol/clientCapabilities": { elicitation: { form: {} } } };
const FREE_TOOLS_THAT_MENTION_CREDITS = ["approve_review_reply", "create_post_draft"];

async function call(name: string, args: Json, more: Json = {}): Promise<Answer> {
  const [reply] = (await handleMcpMessages({ accountId: context.accountId, key: context.key, locked: false }, [{ jsonrpc: "2.0", id: 1, method: "tools/call", params: { name, arguments: args, ...more } }], "best")) as Array<{ result: Answer }>;
  return reply!.result;
}
const campaigns = () => db.gridCampaign.count({ where: { accountId: context.accountId } });
const codeIn = (answer: Answer) => /confirm_code "([^"]+)"/.exec(answer.content[0]!.text)![1]!;
const wanted = (keyword: string) => ({ profile_id: secondProfileId, keywords: [keyword], first_run: "next_slot" });

describe("approval before a call that spends or publishes", () => {
  it("does nothing first and says what the call costs", async () => {
    const before = await campaigns();
    const asked = await call("create_campaign", wanted("asked first"));
    assert.equal(asked._meta?.error?.code, "confirmation_required");
    assert.match(asked.content[0]!.text, /Each run costs 17 credits, about \d+ a month/);
    assert.equal(await campaigns(), before);
  });

  it("runs once with the code, also when the call is repeated", async () => {
    const before = await campaigns();
    const code = codeIn(await call("create_campaign", wanted("with a code")));
    const first = await call("create_campaign", { ...wanted("with a code"), confirm_code: code });
    const again = await call("create_campaign", { ...wanted("with a code"), confirm_code: code });
    assert.equal(first.isError, false, first.content[0]!.text);
    assert.deepEqual(again.structuredContent, first.structuredContent);
    assert.equal(await campaigns(), before + 1);
  });

  it("does not take the code for another call, another person or after its time", async () => {
    const code = codeIn(await call("create_campaign", wanted("one thing")));
    assert.equal((await call("create_campaign", { ...wanted("another thing"), confirm_code: code }))._meta?.error?.code, "confirmation_required");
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

  it("covers every tool that can spend credits", () => {
    const loose = ACCOUNT_ACTIONS.filter((action) => action.method === "POST" && !needsApproval(action) && /(costs?|charges?) .*credit/i.test(action.description)).map((action) => action.name);
    assert.deepEqual(loose.filter((name) => !FREE_TOOLS_THAT_MENTION_CREDITS.includes(name)), []);
  });

  it("does not take a text of the person for the cost of the call", () => {
    assert.equal(costsCredits('It publishes on Google: "We take credit cards, \\"always\\""'), false);
    assert.equal(costsCredits('It measures "padaria" on 49 pins and costs 17 credits.'), true);
  });
});
