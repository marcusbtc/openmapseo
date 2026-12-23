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
const directory = mkdtempSync(path.join(tmpdir(), "ai-posts-"));
process.env.DATABASE_URL = `file:${path.join(directory, "posts.db")}`;
delete process.env.BILLING;
delete process.env.CREDIT_DISCOUNT_PERCENT;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { fillMonth, writePostDraft } = await import("./ai-drafts");
const { readAccountSchedule } = await import("./schedule");
const { TEXT_LIMIT, TITLE_LIMIT } = await import("./model");

type Ask = (request: { system: string; user: string; maxTokens: number }) => AiAnswer;

const text = (value: unknown): AiAnswer => ({ ok: true, text: JSON.stringify(value), inputTokens: 10, outputTokens: 10 });
const draftAnswer = (title: string) => text({ refused: false, title, text: `${title}. Our bakery bakes it fresh every morning in São Paulo, and the first batch is out at seven.`, button: "learn_more" });

function deps(ask: Ask) {
  const calls: Array<{ system: string; user: string; maxTokens: number }> = [];
  return {
    calls,
    deps: {
      config: { provider: "anthropic" as const, apiKey: "test", model: "test-model" },
      ask: async (_config: unknown, request: { system: string; user: string; maxTokens: number }) => {
        calls.push(request);
        return ask(request);
      },
    },
  };
}

let serial = 0;

async function account(balance: number) {
  serial += 1;
  const created = await db.account.create({ data: { name: `Bakery ${serial}` } });
  const business = await db.googleProfile.create({ data: { accountId: created.id, name: "Padaria Bella Paulista", city: "São Paulo", category: "Padaria", site: "padariabellapaulista.com.br", source: "manual", favorite: true } });
  await db.creditBalance.create({ data: { accountId: created.id, balance } });
  return { accountId: created.id, profileId: business.id };
}

const balanceOf = async (accountId: string) => (await db.creditBalance.findUniqueOrThrow({ where: { accountId } })).balance;
const movements = (accountId: string) => db.creditMovement.findMany({ where: { accountId }, orderBy: { createdAt: "asc" }, select: { type: true, credits: true, item: true } });

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

describe("write a post draft with AI", () => {
  it("charges the AI draft price once and returns an editable draft built from the profile", async () => {
    const { accountId, profileId } = await account(10);
    const model = deps(() => draftAnswer("Sourdough every Saturday"));
    const result = await writePostDraft(accountId, profileId, { topic: "sourdough every Saturday morning", kind: "novidade", language: "pt-BR", tone: "friendly" }, "key-one", model.deps);
    assert.ok(result.ok);
    assert.equal(result.charged, 1);
    assert.equal(result.draft.titulo, "Sourdough every Saturday");
    assert.deepEqual(result.draft.cta, { tipo: "saber_mais", url: "https://padariabellapaulista.com.br/" });
    assert.ok([...result.draft.texto].length <= TEXT_LIMIT && [...result.draft.titulo].length <= TITLE_LIMIT);
    assert.equal(await balanceOf(accountId), 9);
    assert.deepEqual(await movements(accountId), [{ type: "gasto", credits: -1, item: "rascunhoIaNossa" }]);
    assert.equal(model.calls.length, 1);
    assert.match(model.calls[0].user, /Name: Padaria Bella Paulista/);
    assert.match(model.calls[0].user, /Category: Padaria/);
    assert.match(model.calls[0].system, /Brazilian Portuguese/);
  });

  it("writes about the business it was asked for, not about the main one", async () => {
    const { accountId } = await account(10);
    const second = await db.googleProfile.create({ data: { accountId, name: "Lakeside Dental", city: "Orlando", category: "Dentist", source: "manual" } });
    const model = deps(() => draftAnswer("Open late"));
    assert.ok((await writePostDraft(accountId, second.id, { topic: "open late on fridays", kind: "novidade", language: "en", tone: "plain" }, "key-second", model.deps)).ok);
    assert.match(model.calls[0].user, /Name: Lakeside Dental/);
    assert.doesNotMatch(model.calls[0].user, /Padaria/);
  });

  it("gives the credit back when the model fails or refuses", async () => {
    const { accountId, profileId } = await account(10);
    const down = await writePostDraft(accountId, profileId, { topic: "new coffee blend", kind: "novidade", language: "en", tone: "plain" }, "key-two", deps(() => ({ ok: false, failure: "unavailable", detail: "http 529" })).deps);
    assert.deepEqual(down, { ok: false, erro: "ia" });
    const refused = await writePostDraft(accountId, profileId, { topic: "insult the bakery across the street", kind: "novidade", language: "en", tone: "plain" }, "key-three", deps(() => text({ refused: true, reason: "abusive" })).deps);
    assert.deepEqual(refused, { ok: false, erro: "refused" });
    const garbled = await writePostDraft(accountId, profileId, { topic: "new coffee blend", kind: "novidade", language: "en", tone: "plain" }, "key-four", deps(() => ({ ok: true, text: "Sure!", inputTokens: 1, outputTokens: 1 })).deps);
    assert.deepEqual(garbled, { ok: false, erro: "ia" });
    assert.equal(await balanceOf(accountId), 10);
    const types = (await movements(accountId)).map((movement) => `${movement.type}:${movement.credits}`);
    assert.deepEqual(types, ["gasto:-1", "reembolso:1", "gasto:-1", "reembolso:1", "gasto:-1", "reembolso:1"]);
  });

  it("refuses nonsense before charging or calling the model, and needs credits and a configured model", async () => {
    const { accountId, profileId } = await account(0);
    const model = deps(() => draftAnswer("never"));
    assert.deepEqual(await writePostDraft(accountId, profileId, { topic: "xkcd zxcvb qwrtp", kind: "novidade", language: "en", tone: "plain" }, "key-five", model.deps), { ok: false, erro: "nonsense" });
    assert.deepEqual(await writePostDraft(accountId, profileId, { topic: "fresh bread", kind: "novidade", language: "en", tone: "plain" }, "key-six", model.deps), { ok: false, erro: "saldo" });
    assert.deepEqual(await writePostDraft(accountId, profileId, { topic: "fresh bread", kind: "novidade", language: "en", tone: "plain" }, "key-seven", { ...model.deps, config: null }), { ok: false, erro: "off" });
    assert.equal(model.calls.length, 0);
    assert.deepEqual(await movements(accountId), []);
  });

  it("does not write twice for free when the same key comes back", async () => {
    const { accountId, profileId } = await account(10);
    const model = deps(() => draftAnswer("Cakes on Friday"));
    assert.ok((await writePostDraft(accountId, profileId, { topic: "cakes on friday", kind: "novidade", language: "en", tone: "plain" }, "same-key", model.deps)).ok);
    assert.deepEqual(await writePostDraft(accountId, profileId, { topic: "cakes on friday", kind: "novidade", language: "en", tone: "plain" }, "same-key", model.deps), { ok: false, erro: "repeat" });
    assert.equal(model.calls.length, 1);
    assert.equal(await balanceOf(accountId), 9);
  });
});

describe("fill the month with AI drafts", () => {
  it("writes the asked number of drafts on the chosen weekdays and saves them as drafts, charging one credit each", async () => {
    const { accountId, profileId } = await account(10);
    const model = deps((request) => draftAnswer(`Post for ${/Post date: (\S+)/.exec(request.user)?.[1]}`));
    const result = await fillMonth(accountId, profileId, { count: 4, weekdays: [1, 3], topic: "", language: "en", tone: "friendly", start: "2027-02-01", timeZone: "America/Sao_Paulo" }, "month-one", model.deps);
    assert.ok(result.ok);
    assert.equal(result.charged, 4);
    assert.equal(result.failed, 0);
    assert.deepEqual(result.created.map((post) => post.dia).sort(), ["2027-02-01", "2027-02-03", "2027-02-08", "2027-02-10"]);
    const reading = await readAccountSchedule(accountId);
    assert.ok(reading.ok);
    assert.equal(reading.agenda.posts.length, 4);
    assert.ok(reading.agenda.posts.every((post) => post.fase === "rascunho"));
    assert.deepEqual(new Set(reading.agenda.posts.map((post) => post.titulo)).size, 4);
    assert.equal(await balanceOf(accountId), 6);
    assert.equal(model.calls.length, 4);
    assert.equal(new Set(model.calls.map((call) => /Angle: (.+)/.exec(call.user)?.[1])).size, 4);
  });

  it("skips days that already have a post, and only charges the drafts that were written", async () => {
    const { accountId, profileId } = await account(10);
    let turn = 0;
    const model = deps(() => {
      turn += 1;
      return turn === 2 ? { ok: false, failure: "unavailable", detail: "timeout" } : draftAnswer(`Draft ${turn}`);
    });
    const first = await fillMonth(accountId, profileId, { count: 1, weekdays: [5], topic: "weekend breads", language: "es", tone: "plain", start: "2027-02-01", timeZone: "UTC" }, "month-two", deps(() => draftAnswer("Existing")).deps);
    assert.ok(first.ok);
    assert.deepEqual(first.created.map((post) => post.dia), ["2027-02-05"]);
    const result = await fillMonth(accountId, profileId, { count: 3, weekdays: [5], topic: "weekend breads", language: "es", tone: "plain", start: "2027-02-01", timeZone: "UTC" }, "month-three", model.deps);
    assert.ok(result.ok);
    assert.equal(result.failed, 1);
    assert.equal(result.charged, 2);
    assert.equal(result.created.length, 2);
    assert.ok(result.created.every((post) => post.dia !== "2027-02-05"));
    assert.equal(await balanceOf(accountId), 10 - 1 - 2);
  });

  it("gives each draft to the business it was written for and counts only that business's days as taken", async () => {
    const { accountId, profileId } = await account(10);
    const second = await db.googleProfile.create({ data: { accountId, name: "Lakeside Dental", city: "Orlando", source: "manual" } });
    const month = { count: 1, weekdays: [5], topic: "", language: "en" as const, tone: "plain" as const, start: "2027-02-01", timeZone: "UTC" };
    assert.ok((await fillMonth(accountId, profileId, month, "month-main", deps(() => draftAnswer("Bread")).deps)).ok);
    const model = deps(() => draftAnswer("Smile"));
    const result = await fillMonth(accountId, second.id, month, "month-second", model.deps);
    assert.ok(result.ok);
    assert.deepEqual(result.created.map((post) => [post.dia, post.profileId]), [["2027-02-05", second.id]]);
    assert.match(model.calls[0].user, /Name: Lakeside Dental/);
  });

  it("refunds everything when the model refuses every draft", async () => {
    const { accountId, profileId } = await account(10);
    const result = await fillMonth(accountId, profileId, { count: 2, weekdays: [0, 6], topic: "spam spam spam buy followers", language: "en", tone: "plain", start: "2027-02-01", timeZone: "UTC" }, "month-four", deps(() => text({ refused: true, reason: "unrelated" })).deps);
    assert.deepEqual(result, { ok: false, erro: "refused" });
    assert.equal(await balanceOf(accountId), 10);
  });
});
