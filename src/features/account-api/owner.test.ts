import assert from "node:assert/strict";
import { before, describe, it } from "node:test";

import { z } from "zod";

import { bearer, call, context, createKey, db, failureOf, mainProfileId, secondProfileId, type Context, type Json } from "./live-test-account";

const { ACCOUNT_ACTIONS, AccountApiError, actionByName } = await import("./tools");
const { runAccountAction } = await import("./run");
const { handleMcpMessages } = await import("./mcp");
const { answerAccountRequest } = await import("./rest");
const { keyOwner, requireKeyViewer, requireKeyWriter } = await import("./owner");
const { authenticateMcp } = await import("@/features/mcp-auth/mcp-guard");
const { updateMember } = await import("@/features/team/team");

type Action = (typeof ACCOUNT_ACTIONS)[number];
type Person = { userId: string; bearer: string; context: Context };

const TEAM_TOOLS = ["invite_team_member", "list_team_members", "remove_team_member", "revoke_team_invite", "update_team_member"];
const ALL_TOOLS = ACCOUNT_ACTIONS.map((action) => action.name).sort();
const OPEN_TO_MANAGERS = ALL_TOOLS.filter((name) => !TEAM_TOOLS.includes(name));

let serial = 0;

async function person(role: string, profiles: string[] = []): Promise<Person> {
  serial += 1;
  const user = await db.user.create({ data: { accountId: context.accountId, name: `Person ${serial}`, email: `person-${serial}@example.com`, passwordHash: "unused", role } });
  for (const profileId of profiles) await db.profileAccess.create({ data: { userId: user.id, profileId } });
  const key = await createKey(context.accountId, user.id, user.id);
  return { userId: user.id, bearer: bearer[user.id]!, context: { accountId: context.accountId, key, locked: false } };
}

async function answerOf(holder: Context, action: Action, input: Json = {}): Promise<string> {
  const { status, code } = await failureOf(runAccountAction({ ...holder, key: { ...holder.key, id: `${holder.key.id}-${action.name}` } }, action, input));
  return `${status} ${code}`;
}

const reachable = (action: Action): Action => ({ ...action, input: z.object({}), run: () => Promise.reject(new AccountApiError(418, "reached", "The tool ran.")) });

async function everyAnswer(holder: Context, prepare: (action: Action) => Action = (action) => action): Promise<Record<string, string>> {
  const answers: Record<string, string> = {};
  for (const action of ACCOUNT_ACTIONS) answers[action.name] = await answerOf(holder, prepare(action));
  return answers;
}

const expected = (others: string, team: string = others) => Object.fromEntries(ACCOUNT_ACTIONS.map(({ name }) => [name, TEAM_TOOLS.includes(name) ? team : others]));

async function mcp(holder: Context, method: string, params: Json = {}): Promise<Json> {
  const [reply] = (await handleMcpMessages(holder, [{ jsonrpc: "2.0", id: 1, method, params }])) as [{ result: Json }];
  return reply.result;
}

const listedTools = async (holder: Context) => ((await mcp(holder, "tools/list")).tools as Array<{ name: string }>).map((tool) => tool.name).sort();

const accountTools = async (holder: Context) => ((await runAccountAction(holder, actionByName("get_account")!, {})) as { actions: Array<{ name: string }> }).actions.map((action) => action.name).sort();

async function rest(token: string, path: string): Promise<{ status: number; code: string }> {
  const response = await answerAccountRequest(new Request(`http://localhost/api/account/v1${path}`, { headers: { authorization: `Bearer ${token}` } }), path.split("/").filter(Boolean));
  const body = (await response.json()) as { error?: { code: string } };
  return { status: response.status, code: body.error?.code ?? "ok" };
}

const signsInToMcp = async (token: string) => (await authenticateMcp(new Request("http://localhost/api/account/mcp", { method: "POST", headers: { authorization: `Bearer ${token}` } }))).ok;

describe("every tool checks the person behind the key", () => {
  it("refuses each tool when that person is no longer in the account", async () => {
    const gone = await person("dono");
    await db.user.delete({ where: { id: gone.userId } });
    assert.deepEqual(await everyAnswer(gone.context), expected("401 invalid_key"));
  });

  it("refuses each tool when that person now belongs to another account", async () => {
    const moved = await person("dono");
    const other = await db.account.create({ data: { name: "Other account" } });
    await db.user.update({ where: { id: moved.userId }, data: { accountId: other.id } });
    assert.deepEqual(await everyAnswer(moved.context), expected("401 invalid_key"));
  });

  for (const role of ["analista", "leitor"]) {
    it(`refuses each tool while that person has the role ${role}`, async () => {
      const lowered = await person(role, [mainProfileId, secondProfileId]);
      assert.deepEqual(await everyAnswer(lowered.context), expected("403 manager_only", "403 owner_only"));
    });
  }

  it("opens each tool but the team ones to a manager", async () => {
    const manager = await person("gerente");
    assert.deepEqual(await everyAnswer(manager.context, reachable), expected("418 reached", "403 owner_only"));
  });

  it("opens each tool to an owner", async () => {
    assert.deepEqual(await everyAnswer((await person("dono")).context, reachable), expected("418 reached"));
  });

  it("leaves a key with no recorded person to the scopes and to the tools that name a person", async () => {
    const unnamed: Context = { accountId: context.accountId, key: await createKey(context.accountId, "unnamed", null), locked: false };
    assert.deepEqual(await everyAnswer(unnamed, reachable), expected("418 reached"));
    assert.equal(await answerOf(unnamed, actionByName("list_profiles")!), "200 ok");
    assert.equal(await answerOf(unnamed, actionByName("list_clients")!), "403 manager_only");
    assert.equal(await answerOf(unnamed, actionByName("remove_team_member")!, { id: "someone" }), "403 owner_only");
    assert.equal(await answerOf(unnamed, actionByName("get_my_profile")!), "403 no_person");
  });
});

describe("REST and MCP share the check", () => {
  let manager: Person;
  let analyst: Person;
  let gone: Person;

  before(async () => {
    [manager, analyst, gone] = [await person("gerente"), await person("analista", [mainProfileId]), await person("gerente")];
    await db.user.delete({ where: { id: gone.userId } });
  });

  it("answers a REST call by the person behind the key", async () => {
    assert.deepEqual(await rest(manager.bearer, "/profiles"), { status: 200, code: "ok" });
    assert.deepEqual(await rest(manager.bearer, "/team"), { status: 403, code: "owner_only" });
    assert.deepEqual(await rest(analyst.bearer, "/profiles"), { status: 403, code: "manager_only" });
    assert.deepEqual(await rest(gone.bearer, "/profiles"), { status: 401, code: "invalid_key" });
  });

  it("opens the MCP server to the key only while that person may use it", async () => {
    assert.equal(await signsInToMcp(manager.bearer), true);
    assert.equal(await signsInToMcp(analyst.bearer), false);
    assert.equal(await signsInToMcp(gone.bearer), false);
  });

  it("answers tools/call with the code of the refusal", async () => {
    const answer = await mcp(analyst.context, "tools/call", { name: "list_profiles", arguments: {} });
    assert.equal(answer.isError, true);
    assert.equal((answer._meta as { error: { code: string } }).error.code, "manager_only");
  });

  it("lists only the tools that person may use, in tools/list and in get_account", async () => {
    assert.deepEqual(await listedTools(manager.context), OPEN_TO_MANAGERS);
    assert.deepEqual(await accountTools(manager.context), OPEN_TO_MANAGERS);
    assert.deepEqual(await listedTools(context), ALL_TOOLS);
    assert.deepEqual(await accountTools(context), ALL_TOOLS);
  });
});

describe("a key follows the role of its person", () => {
  const changeRole = (target: Person, role: "gerente" | "leitor") => updateMember(context.accountId, context.key.createdById!, target.userId, role, role === "leitor" ? [mainProfileId] : []);

  it("stops with the role of viewer and works again with the role of manager", async () => {
    const holder = await person("gerente");
    assert.deepEqual(await changeRole(holder, "leitor"), { ok: true });
    assert.deepEqual(await rest(holder.bearer, "/profiles"), { status: 403, code: "manager_only" });
    assert.deepEqual(await changeRole(holder, "gerente"), { ok: true });
    assert.deepEqual(await rest(holder.bearer, "/profiles"), { status: 200, code: "ok" });
  });

  it("does not repeat a stored answer to a person who may no longer use the tool", async () => {
    const holder = await person("gerente");
    const input = { name: "Northside", profile_ids: [mainProfileId], idempotency_key: "northside" };
    const createClient = actionByName("create_client")!;
    assert.equal(await answerOf(holder.context, createClient, input), "200 ok");
    assert.equal(await answerOf(holder.context, createClient, input), "200 ok");
    await changeRole(holder, "leitor");
    assert.equal(await answerOf(holder.context, createClient, input), "403 manager_only");
  });

  it("is revoked when remove_team_member removes its person", async () => {
    const [leaving, staying] = [await person("gerente"), await person("gerente")];
    await call("remove_team_member", { id: leaving.userId });
    const revoked = async (holder: Person) => (await db.accountApiKey.findUniqueOrThrow({ where: { id: holder.context.key.id } })).revokedAt !== null;
    assert.deepEqual([await revoked(leaving), await revoked(staying)], [true, false]);
    assert.deepEqual(await rest(leaving.bearer, "/profiles"), { status: 401, code: "invalid_key" });
    assert.deepEqual(await rest(staying.bearer, "/profiles"), { status: 200, code: "ok" });
  });
});

describe("the profiles of the person behind the key", () => {
  it("limit what a tool may read and change for a person who sees only some", async () => {
    const [analyst, viewer] = [await person("analista", [mainProfileId]), await person("leitor", [mainProfileId])];
    assert.deepEqual((await keyOwner(analyst.context))?.profiles, [mainProfileId]);
    assert.equal((await failureOf(requireKeyViewer(viewer.context, mainProfileId))).code, "ok");
    assert.equal((await failureOf(requireKeyViewer(viewer.context, secondProfileId))).code, "forbidden");
    assert.equal((await failureOf(requireKeyWriter(analyst.context, mainProfileId))).code, "ok");
    assert.equal((await failureOf(requireKeyWriter(analyst.context, secondProfileId))).code, "forbidden");
    assert.equal((await failureOf(requireKeyWriter(viewer.context, mainProfileId))).code, "forbidden");
  });

  it("are not opened by a person who left", async () => {
    const gone = await person("dono");
    await db.user.delete({ where: { id: gone.userId } });
    assert.equal((await failureOf(keyOwner(gone.context))).code, "invalid_key");
  });
});
