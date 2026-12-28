import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import type { AiAnswer } from "@/platform/ai/text";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "keyword-lists-"));
process.env.DATABASE_URL = `file:${path.join(directory, "lists.db")}`;
delete process.env.BILLING;
delete process.env.DATAFORSEO_LOGIN;
delete process.env.DATAFORSEO_PASSWORD;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { addListVolumes, clusterListWithAi, createKeywordList, deleteKeywordList, freeClusters, listKeywordLists, readKeywordList, updateKeywordList } = await import("./store");
const { LISTS_MAX } = await import("./model");

const item = (keyword: string, volume: number | null = null) => ({ keyword, volume, cpc: null });

function model(reply: () => AiAnswer) {
  let calls = 0;
  return { count: () => calls, deps: { config: { provider: "anthropic" as const, apiKey: "test", model: "test-model" }, ask: async () => ((calls += 1), reply()) } };
}

async function account(balance = 5) {
  const created = await db.account.create({ data: { name: "Agency" } });
  const profile = await db.googleProfile.create({ data: { accountId: created.id, name: "Clinic", city: "Campinas", source: "manual", favorite: true } });
  const other = await db.googleProfile.create({ data: { accountId: created.id, name: "Second", city: "Sorocaba", source: "manual" } });
  await db.creditBalance.create({ data: { accountId: created.id, balance } });
  return { accountId: created.id, profileId: profile.id, otherId: other.id };
}

const balanceOf = async (accountId: string) => (await db.creditBalance.findUniqueOrThrow({ where: { accountId } })).balance;

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

describe("keyword lists", () => {
  it("are created, renamed, filled, emptied and deleted", async () => {
    const { accountId, profileId } = await account();
    const made = await createKeywordList(accountId, null, { name: " Ideas ", profileId, items: [item("dentista campinas", 880), item("Dentista Campinas")] });
    assert.ok(made.ok);
    assert.equal(made.list.name, "Ideas");
    assert.equal(made.list.count, 1);
    assert.equal(made.list.city, "Campinas");
    const changed = await updateKeywordList(accountId, made.list.id, null, { name: "Dentist ideas", add: [item("implante"), item("clareamento")], remove: ["DENTISTA campinas"] });
    assert.ok(changed.ok);
    assert.deepEqual(changed.list.items.map((i) => i.keyword), ["implante", "clareamento"]);
    assert.equal(changed.added, 2);
    assert.deepEqual((await listKeywordLists(accountId)).map((l) => [l.name, l.count]), [["Dentist ideas", 2]]);
    assert.equal(await deleteKeywordList(accountId, made.list.id), true);
    assert.equal(await readKeywordList(accountId, made.list.id, null), null);
    assert.equal(await deleteKeywordList(accountId, made.list.id), false);
  });

  it("keep both changes when two people change the same list at once", async () => {
    const { accountId } = await account();
    const made = await createKeywordList(accountId, null, { name: "Shared", items: [item("old")] });
    assert.ok(made.ok);
    const changes = await Promise.all([
      updateKeywordList(accountId, made.list.id, null, { add: [item("from ana")] }),
      updateKeywordList(accountId, made.list.id, null, { add: [item("from ben")], remove: ["old"] }),
    ]);
    assert.deepEqual(changes.map((change) => change.ok && change.added), [1, 1]);
    const list = await readKeywordList(accountId, made.list.id, null);
    assert.deepEqual(list?.items.map(({ keyword }) => keyword).sort(), ["from ana", "from ben"]);
  });

  it("refuse a blank name, a profile of another account and more lists than the limit", async () => {
    const { accountId } = await account();
    const stranger = await account();
    assert.deepEqual(await createKeywordList(accountId, null, { name: "  " }), { ok: false, code: "name" });
    assert.deepEqual(await createKeywordList(accountId, null, { name: "x", profileId: stranger.profileId }), { ok: false, code: "no_profile" });
    for (let i = 0; i < LISTS_MAX; i += 1) await db.keywordList.create({ data: { accountId, name: `l${i}` } });
    assert.deepEqual(await createKeywordList(accountId, null, { name: "one too many" }), { ok: false, code: "limit" });
    const first = await db.keywordList.findFirstOrThrow({ where: { accountId } });
    assert.deepEqual(await updateKeywordList(stranger.accountId, first.id, null, { name: "taken" }), { ok: false, code: "not_found" });
  });

  it("hide lists of profiles a member cannot see", async () => {
    const { accountId, profileId, otherId } = await account();
    await createKeywordList(accountId, null, { name: "Main", profileId });
    await createKeywordList(accountId, null, { name: "Other", profileId: otherId });
    await createKeywordList(accountId, null, { name: "Shared" });
    assert.deepEqual((await listKeywordLists(accountId, [profileId])).map((l) => l.name).sort(), ["Main", "Shared"]);
  });
});

describe("clusters", () => {
  it("free ones use the list's city", async () => {
    const { accountId, profileId } = await account();
    const made = await createKeywordList(accountId, null, { name: "c", profileId, items: [item("dentista campinas", 100), item("dentista perto de mim", 50)] });
    assert.ok(made.ok);
    assert.deepEqual(freeClusters(made.list).map((c) => [c.name, c.intent, c.keywords.length]), [["dentista", "local", 2]]);
  });

  it("AI ones charge one draft per 100 keywords, are kept until the list changes, and are refunded on failure", async () => {
    const { accountId, profileId } = await account();
    const items = Array.from({ length: 150 }, (_, i) => item(`dentista ${i}`));
    const made = await createKeywordList(accountId, null, { name: "big", profileId, items });
    assert.ok(made.ok);
    const ai = model(() => ({ ok: true, text: `Dentists: ${items.map((_, i) => i + 1).join(", ")}`, inputTokens: 1, outputTokens: 1 }));
    const done = await clusterListWithAi(accountId, made.list.id, null, "en", "clusters-1", null, ai.deps);
    assert.ok(done.ok);
    assert.equal(done.charged, 2);
    assert.equal(await balanceOf(accountId), 3);
    assert.deepEqual(done.clusters.map((c) => [c.name, c.keywords.length]), [["Dentists", 150]]);
    const again = await clusterListWithAi(accountId, made.list.id, null, "en", "clusters-2", null, ai.deps);
    assert.ok(again.ok);
    assert.equal(again.charged, 0);
    assert.equal(ai.count(), 1);
    await updateKeywordList(accountId, made.list.id, null, { add: [item("new one")] });
    assert.equal((await readKeywordList(accountId, made.list.id, null))!.aiClusters, null);
    const broken = model(() => ({ ok: true, text: "no clusters here", inputTokens: 1, outputTokens: 1 }));
    assert.deepEqual(await clusterListWithAi(accountId, made.list.id, null, "en", "clusters-3", null, broken.deps), { ok: false, error: "ai" });
    assert.equal(await balanceOf(accountId), 3);
  });

  it("refuse a list with fewer than two keywords and work without AI only for free", async () => {
    const { accountId } = await account();
    const made = await createKeywordList(accountId, null, { name: "tiny", items: [item("a")] });
    assert.ok(made.ok);
    assert.deepEqual(await clusterListWithAi(accountId, made.list.id, null, "en", "k", null, model(() => ({ ok: false, failure: "unavailable", detail: "" })).deps), { ok: false, error: "empty" });
  });
});

describe("search volume for a list", () => {
  it("is off and charges nothing when the data provider is not configured", async () => {
    const { accountId, profileId } = await account();
    const made = await createKeywordList(accountId, null, { name: "v", profileId, items: [item("dentista")] });
    assert.ok(made.ok);
    assert.deepEqual(await addListVolumes(accountId, made.list.id, null, "vol-1"), { ok: false, code: "off" });
    assert.equal(await balanceOf(accountId), 5);
  });
});
