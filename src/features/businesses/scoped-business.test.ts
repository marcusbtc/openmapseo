import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "scoped-business-"));
process.env.DATABASE_URL = `file:${path.join(directory, "scope.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });

const { db } = await import("@/platform/db/db");
const { actionBusiness, mainBusinessFor, requestedBusiness, scopedBusiness } = await import("./scoped-business");

const refusal = (key: string) => (error: unknown) => (error as { chave?: string }).chave === key;

describe("which business a page or an action works on", () => {
  const ids = { account: "", main: "", second: "", inactive: "", foreign: "" };

  before(async () => {
    const [account, other] = await Promise.all([db.account.create({ data: { name: "Agency" } }), db.account.create({ data: { name: "Other agency" } })]);
    const add = (accountId: string, name: string, extra: { favorite?: boolean; active?: boolean; googleLocation?: string } = {}) =>
      db.googleProfile.create({ data: { accountId, name, city: "Asunción", source: "busca", ...extra } });
    ids.account = account.id;
    ids.main = (await add(account.id, "Main bakery", { favorite: true, googleLocation: "locations/1" })).id;
    ids.second = (await add(account.id, "Second bakery", { googleLocation: "locations/2" })).id;
    ids.inactive = (await add(account.id, "Closed bakery", { active: false })).id;
    ids.foreign = (await add(other.id, "Foreign bakery")).id;
  });

  after(async () => {
    await db.$disconnect();
    rmSync(directory, { recursive: true, force: true });
  });

  const owner = () => ({ accountId: ids.account, papel: "dono" as const, perfis: null });
  const member = (role: "analista" | "leitor", profiles: string[]) => ({ accountId: ids.account, papel: role, perfis: profiles });

  it("opens the main business only when the page names none", async () => {
    const result = await requestedBusiness(owner(), undefined);
    assert.equal(result.state === "found" && result.business.id, ids.main);
  });

  it("opens the business named in the page", async () => {
    const result = await requestedBusiness(owner(), ids.second);
    assert.deepEqual(result, { state: "found", business: { id: ids.second, name: "Second bakery", city: "Asunción", googleLocation: "locations/2" } });
  });

  it("refuses a wrong, empty, repeated, inactive or foreign id instead of opening the main business", async () => {
    for (const wrong of ["missing", "", [ids.main, ids.second], ids.inactive, ids.foreign]) assert.deepEqual(await requestedBusiness(owner(), wrong), { state: "refused" });
  });

  it("gives a limited member the first business they may see", async () => {
    const result = await requestedBusiness(member("analista", [ids.second]), undefined);
    assert.equal(result.state === "found" && result.business.id, ids.second);
    assert.deepEqual(await requestedBusiness(member("analista", [ids.second]), ids.main), { state: "refused" });
    assert.deepEqual(await requestedBusiness(member("analista", []), undefined), { state: "none" });
  });

  it("names the main business as open only to a person who may see it", async () => {
    assert.equal((await mainBusinessFor(owner()))?.name, "Main bakery");
    assert.equal((await mainBusinessFor(member("leitor", [ids.main, ids.second])))?.name, "Main bakery");
    assert.equal(await mainBusinessFor(member("analista", [ids.second])), null);
    assert.equal(await mainBusinessFor(member("analista", [])), null);
  });

  it("never falls back to the main business in an action", async () => {
    assert.equal((await actionBusiness(owner(), ids.second, "escrever")).id, ids.second);
    for (const wrong of [undefined, null, "", 7, "missing", ids.inactive, ids.foreign]) await assert.rejects(actionBusiness(owner(), wrong, "escrever"), refusal("clienteFora"));
  });

  it("asks for the permission and for the business in the same step", async () => {
    await assert.rejects(actionBusiness(member("leitor", [ids.second]), ids.second, "escrever"), refusal("semPermissao"));
    await assert.rejects(actionBusiness(member("analista", [ids.second]), ids.main, "escrever"), refusal("clienteFora"));
    assert.equal((await actionBusiness(member("analista", [ids.second]), ids.second, "escrever")).id, ids.second);
    assert.equal(await scopedBusiness(member("leitor", [ids.second]), ids.main), null);
  });
});
