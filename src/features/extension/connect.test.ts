import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "extension-codes-"));
process.env.DATABASE_URL = `file:${path.join(directory, "codes.db")}`;
process.env.OPENMAPSEO_EXTENSION_PRIVATE_KEY = randomBytes(32).toString("base64url");
process.env.DATAFORSEO_LOGIN = "login";
process.env.DATAFORSEO_PASSWORD = "password";
process.env.BILLING = "off";
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });

let providerCalls = 0;
let providerKnows = true;
globalThis.fetch = (async (_address: unknown, options?: RequestInit) => {
  providerCalls += 1;
  const [{ keyword }] = JSON.parse(String(options?.body)) as [{ keyword: string }];
  const items = providerKnows ? [{ title: `Business ${keyword}`, category: "Pet shop", place_id: "ChIJpetshopdolago", cid: keyword.replace("cid:", ""), is_claimed: true }] : [];
  return Response.json({ status_code: 20000, tasks: [{ result: [{ items }] }] });
}) as typeof fetch;

const { db } = await import("@/platform/db/db");
const { issueForAccount } = await import("./connect");
const { HOURLY_LIMITS } = await import("./service");
const { GET, POST } = await import("@/app/api/extension/[action]/route");

after(async () => {
  await db.$disconnect();
  rmSync(directory, { recursive: true, force: true });
});

let serial = 0;

async function team(role = "dono") {
  serial += 1;
  const account = await db.account.create({ data: { name: `Agency ${serial}` } });
  const person = await db.user.create({ data: { accountId: account.id, name: "Ana", email: `ana-${serial}@example.com`, role } });
  const issued = await issueForAccount(account.id, person.id);
  assert.ok(issued.ok);
  return { accountId: account.id, person, token: issued.token };
}

function send(token: string, action: string, body?: object) {
  const request = new Request(`http://localhost/api/extension/${action}`, {
    method: body ? "POST" : "GET",
    headers: { Authorization: `Bearer ${token}`, "Content-Type": "application/json" },
    body: body && JSON.stringify(body),
  });
  return (body ? POST : GET)(request, { params: Promise.resolve({ action }) });
}

const place = (n: number) => ({ cid: String(1_000_000 + n), placeId: null, latitude: -25.5, longitude: -54.5, search: null, invite: false, kgId: null });
const list = (n: number) => ({
  search: `dentist ${n}`,
  items: [{ name: `Clinic ${n}`, rating: 5, reviewCount: 1, category: "", address: "", phone: "", website: "", mapsLink: "", cid: String(n + 1), placeId: null }],
});
const problem = { url: "https://www.google.com/maps", selector: "h1", message: "no button", version: "0.3.0" };

async function refusedToWait(answer: Response) {
  assert.equal(answer.status, 429);
  assert.deepEqual(await answer.json(), { ok: false, code: "rate_limited" });
  const seconds = Number(answer.headers.get("Retry-After"));
  assert.ok(seconds > 0 && seconds <= 3600, String(seconds));
}

describe("business lookups of the extension", () => {
  beforeEach(() => {
    providerCalls = 0;
    providerKnows = true;
  });

  it("asks the provider again only when the last answer is not recent or had no business", async () => {
    const { token } = await team();
    const first = await (await send(token, "profile", place(1))).json();
    assert.equal(first.name, "Business cid:1000001");
    assert.deepEqual(await (await send(token, "profile", place(1))).json(), first);
    assert.equal(providerCalls, 1);
    await send(token, "profile", place(2));
    assert.equal(providerCalls, 2);
    providerKnows = false;
    for (let i = 0; i < 2; i++) assert.equal((await (await send(token, "profile", place(3))).json()).source, "page");
    assert.equal(providerCalls, 4);
  });

  it("stops at the hourly limit of the account and leaves the other accounts alone", async () => {
    const busy = await team();
    const other = await team();
    for (let n = 0; n < HOURLY_LIMITS.profile; n++) assert.equal((await send(busy.token, "profile", place(100 + n))).status, 200);
    assert.equal(providerCalls, HOURLY_LIMITS.profile);
    await refusedToWait(await send(busy.token, "profile", place(900)));
    assert.equal(providerCalls, HOURLY_LIMITS.profile);
    assert.equal((await send(other.token, "profile", place(900))).status, 200);
  });
});

describe("what the extension stores", () => {
  it("saves up to the hourly limit of lists and problem reports", async () => {
    const { accountId, token } = await team();
    const reports = () => db.config.count({ where: { key: { startsWith: "extension.bug-report." } } });
    for (let n = 0; n < HOURLY_LIMITS.leads; n++) assert.equal((await send(token, "leads", list(n))).status, 200);
    await refusedToWait(await send(token, "leads", list(900)));
    assert.equal(await db.leadSearch.count({ where: { accountId } }), HOURLY_LIMITS.leads);
    for (let n = 0; n < HOURLY_LIMITS.report; n++) assert.equal((await send(token, "report", problem)).status, 200);
    await refusedToWait(await send(token, "report", problem));
    assert.equal(await reports(), HOURLY_LIMITS.report);
  });
});

describe("person who paired the browser", () => {
  const revoked = { ok: false, code: "revoked" };

  it("reads the role at each use", async () => {
    const { person, token } = await team("analista");
    assert.equal((await send(token, "account")).status, 200);
    await db.user.update({ where: { id: person.id }, data: { role: "leitor" } });
    const refused = await send(token, "account");
    assert.equal(refused.status, 401);
    assert.deepEqual(await refused.json(), revoked);
    assert.equal((await send(token, "leads", list(1))).status, 401);
    await db.user.update({ where: { id: person.id }, data: { role: "gerente" } });
    assert.equal((await send(token, "account")).status, 200);
  });

  it("stops when the person moves to another account or is removed", async () => {
    const { accountId, person, token } = await team();
    await db.user.create({ data: { accountId, name: "Bia", email: `bia-${serial}@example.com`, role: "dono" } });
    const elsewhere = await db.account.create({ data: { name: "Another agency" } });
    await db.user.update({ where: { id: person.id }, data: { accountId: elsewhere.id } });
    assert.deepEqual(await (await send(token, "account")).json(), revoked);
    await db.user.update({ where: { id: person.id }, data: { accountId } });
    assert.equal((await send(token, "account")).status, 200);
    await db.user.delete({ where: { id: person.id } });
    assert.deepEqual(await (await send(token, "account")).json(), revoked);
  });
});
