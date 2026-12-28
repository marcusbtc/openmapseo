import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "sentiment-"));
process.env.DATABASE_URL = `file:${path.join(directory, "sentiment.db")}`;
delete process.env.BILLING;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { quote } = await import("@/features/gbp/prices");
const run = await import("./run");
type SentimentDeps = import("./run").SentimentDeps;
type Request = { system: string; user: string; maxTokens: number };

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

const NOW = new Date("2027-01-10T12:00:00Z");
let serial = 0;

async function account(balance = 100, reviews = 20) {
  serial += 1;
  const created = await db.account.create({ data: { name: `Sentiment ${serial}` } });
  await db.creditBalance.create({ data: { accountId: created.id, balance } });
  const profile = await db.googleProfile.create({ data: { accountId: created.id, name: "Bakery", source: "google", googleLocation: `accounts/1/locations/${serial}`, latitude: -25.5, longitude: -54.5 } });
  for (let index = 0; index < reviews; index += 1) {
    await db.profileReview.create({
      data: { accountId: created.id, location: `accounts/1/locations/${serial}`, reviewName: `r-${serial}-${index}`, author: `Person ${index}`, stars: index % 2 ? 5 : 2, text: index % 2 ? "Kind staff and fair price" : "Waited forever", reviewedAt: new Date(NOW.getTime() - index * 3_600_000), syncedAt: NOW },
    });
  }
  await db.profileReview.create({ data: { accountId: created.id, location: `accounts/1/locations/${serial}`, reviewName: `r-${serial}-empty`, author: "Silent", stars: 5, text: "", reviewedAt: NOW, syncedAt: NOW } });
  return { accountId: created.id, profileId: profile.id };
}

function model(answer: (request: Request, call: number) => string | null) {
  const calls: Request[] = [];
  const ask = async (request: Request) => {
    calls.push(request);
    const text = answer(request, calls.length);
    return text === null ? ({ ok: false, failure: "unavailable", detail: "http 529" } as const) : ({ ok: true, text, inputTokens: 1, outputTokens: 1 } as const);
  };
  return { calls, ask };
}

const lineFor = (request: Request) =>
  request.user
    .split("\n")
    .filter((line) => /^\d+ \(/.test(line))
    .map((line) => {
      const index = line.split(" ")[0];
      return line.includes("Waited") ? `${index}: wait_time-` : `${index}: staff+, price+`;
    })
    .join("\n");

const balanceOf = async (accountId: string) => (await db.creditBalance.findUniqueOrThrow({ where: { accountId } })).balance;

function deps(ask: SentimentDeps["ask"], call: SentimentDeps["call"] = async () => ({ ok: false, body: null, costMicroUsd: 0, error: "unused" })): SentimentDeps {
  return { now: () => NOW, ask, call, aiOn: true, readerOn: true };
}

describe("own review themes", () => {
  it("quotes the AI draft price for every 15 reviews with text before running", async () => {
    const { accountId, profileId } = await account(100, 20);
    const quoted = await run.ownQuote(accountId, profileId);
    assert.deepEqual(quoted, { reviews: 20, units: 2, credits: quote("rascunhoIaNossa", 2) });
    const mock = model(lineFor);
    assert.deepEqual(await run.runOwnSentiment(accountId, profileId, { confirmedCost: quoted.credits + 1, key: "own-confirm-1" }, deps(mock.ask)), { ok: false, code: "confirm", credits: quoted.credits });
    assert.equal(mock.calls.length, 0);
  });

  it("charges, classifies the reviews and stores the share of each theme, once per key", async () => {
    const { accountId, profileId } = await account(100, 20);
    const quoted = await run.ownQuote(accountId, profileId);
    const mock = model(lineFor);
    const result = await run.runOwnSentiment(accountId, profileId, { confirmedCost: quoted.credits, key: "own-run-0001" }, deps(mock.ask));
    assert.ok(result.ok);
    assert.equal(result.analysis.status, "ready");
    assert.equal(result.analysis.reviewCount, 20);
    assert.deepEqual(
      result.analysis.themes.map((row) => [row.theme, row.mentions, row.positiveShare]),
      [
        ["staff", 10, 100],
        ["price", 10, 100],
        ["wait_time", 10, 0],
      ],
    );
    assert.equal(await balanceOf(accountId), 100 - quoted.credits);
    assert.ok(!mock.calls[0].user.includes("Silent"));
    const again = await run.runOwnSentiment(accountId, profileId, { confirmedCost: quoted.credits, key: "own-run-0001" }, deps(mock.ask));
    assert.ok(again.ok);
    assert.equal(again.analysis.id, result.analysis.id);
    assert.equal(await balanceOf(accountId), 100 - quoted.credits);
    assert.equal((await run.latestSentiments(accountId, profileId)).own?.id, result.analysis.id);
  });

  it("refunds the charge when the model fails or answers nonsense", async () => {
    const { accountId, profileId } = await account(100, 20);
    const quoted = await run.ownQuote(accountId, profileId);
    for (const [key, answer] of [["own-fail-0001", () => null], ["own-junk-0001", () => "I cannot help with that"]] as const) {
      const result = await run.runOwnSentiment(accountId, profileId, { confirmedCost: quoted.credits, key }, deps(model(answer).ask));
      assert.deepEqual(result, { ok: false, code: "failed", credits: quoted.credits });
      assert.equal(await balanceOf(accountId), 100);
    }
  });

  it("refuses without the AI model, without reviews and without balance", async () => {
    const empty = await account(100, 0);
    assert.deepEqual(await run.runOwnSentiment(empty.accountId, empty.profileId, { confirmedCost: 0, key: "own-none-0001" }, deps(model(lineFor).ask)), { ok: false, code: "empty", credits: 0 });
    const poor = await account(0, 20);
    const quoted = await run.ownQuote(poor.accountId, poor.profileId);
    assert.deepEqual(await run.runOwnSentiment(poor.accountId, poor.profileId, { confirmedCost: quoted.credits, key: "own-poor-0001" }, deps(model(lineFor).ask)), { ok: false, code: "balance", credits: quoted.credits });
    assert.deepEqual(await run.runOwnSentiment(poor.accountId, poor.profileId, { confirmedCost: quoted.credits, key: "own-off-00001" }, { ...deps(model(lineFor).ask), aiOn: false }), { ok: false, code: "off", credits: quoted.credits });
  });
});

describe("reviews saved on the reviews screen", () => {
  it("uses the saved reviews of the main profile when none were synced from Google", async () => {
    const { accountId, profileId } = await account(100, 0);
    const { mkdirSync, writeFileSync } = await import("node:fs");
    mkdirSync(path.join(directory, "dados", "avaliacoes"), { recursive: true });
    const saved = Array.from({ length: 16 }, (_, index) => ({ id: `s${index}`, autor: "A", estrelas: 4, texto: index === 0 ? "" : "Lovely staff", criadaEm: `2026-12-${String(index + 1).padStart(2, "0")}T10:00:00Z`, respostaGoogle: null, sinal: "visto", fase: { tipo: "sem_rascunho" } }));
    writeFileSync(path.join(directory, "dados", "avaliacoes", `${accountId}.json`), JSON.stringify({ avaliacoes: saved, creditos: 0 }));
    assert.deepEqual(await run.ownQuote(accountId, profileId), { reviews: 15, units: 1, credits: quote("rascunhoIaNossa", 1) });
  });
});

describe("competitor review themes", () => {
  const competitor = { placeId: "ChIJrival", name: "Rival Bakery", latitude: -25.51, longitude: -54.51 };

  function reader(items: unknown[], states: number[] = [20000]) {
    const calls: Array<{ endpoint: string; body: unknown }> = [];
    const call: SentimentDeps["call"] = async (endpoint, body) => {
      calls.push({ endpoint, body });
      if (endpoint.endsWith("task_post")) return { ok: true, body: { tasks: [{ id: "task-1", status_code: 20100 }] }, costMicroUsd: 150, error: null };
      const code = states[Math.min(calls.length - 2, states.length - 1)];
      return { ok: true, body: { tasks: [{ id: "task-1", status_code: code, result: code === 20000 ? [{ items }] : null }] }, costMicroUsd: 0, error: null };
    };
    return { calls, call };
  }

  const items = Array.from({ length: 8 }, (_, index) => ({ rating: { value: index % 2 ? 5 : 1 }, review_text: index % 2 ? "Kind staff" : "Waited forever" }));

  it("charges the competitor price, reads its newest reviews and classifies them when the read is ready", async () => {
    const { accountId, profileId } = await account(100, 0);
    const price = quote("competitorReviewThemes");
    const source = reader(items, [20100, 20000]);
    const mock = model(lineFor);
    const started = await run.startCompetitorSentiment(accountId, profileId, competitor, { confirmedCost: price, key: "rival-0000001" }, deps(mock.ask, source.call));
    assert.ok(started.ok);
    assert.equal(started.analysis.status, "reading");
    assert.equal(await balanceOf(accountId), 100 - price);
    const body = source.calls[0].body as Array<{ place_id: string; depth: number; sort_by: string }>;
    assert.deepEqual([source.calls[0].endpoint, body[0].place_id, body[0].depth, body[0].sort_by], ["business_data/google/reviews/task_post", "ChIJrival", 100, "newest"]);
    assert.equal((await run.advanceSentiment(accountId, started.analysis.id, deps(mock.ask, source.call)))?.status, "reading");
    const done = await run.advanceSentiment(accountId, started.analysis.id, deps(mock.ask, source.call));
    assert.equal(done?.status, "ready");
    assert.equal(done?.reviewCount, 8);
    assert.deepEqual(done?.themes.map((row) => row.theme), ["staff", "price", "wait_time"]);
    assert.equal((await run.latestSentiments(accountId, profileId)).competitors[0]?.placeId, "ChIJrival");
  });

  it("ends an analysis whose worker stopped an hour after it began, and gives the credits back once", async () => {
    const { accountId, profileId } = await account(100, 0);
    const price = quote("competitorReviewThemes");
    const source = reader(items, [20000]);
    const started = await run.startCompetitorSentiment(accountId, profileId, competitor, { confirmedCost: price, key: "rival-stopped" }, deps(model(lineFor).ask, source.call));
    assert.ok(started.ok);
    let asked = () => {};
    const asking = new Promise<void>((resolve) => void (asked = resolve));
    let answer = (_text: string) => {};
    const late = run.advanceSentiment(accountId, started.analysis.id, deps(async (request) => {
      asked();
      const text = await new Promise<string>((resolve) => void (answer = () => resolve(lineFor(request))));
      return { ok: true, text, inputTokens: 1, outputTokens: 1 };
    }, source.call));
    await asking;
    const at = (minutes: number) => ({ ...deps(model(lineFor).ask), now: () => new Date(NOW.getTime() + minutes * 60_000) });
    assert.equal((await run.advanceSentiment(accountId, started.analysis.id, at(59)))?.status, "running");
    assert.equal((await run.advanceSentiment(accountId, started.analysis.id, at(61)))?.status, "failed");
    answer("");
    assert.equal((await late)?.status, "failed");
    assert.equal(await balanceOf(accountId), 100);
  });

  it("stays ready when the read of another tab fails later", async () => {
    const { accountId, profileId } = await account(100, 0);
    const price = quote("competitorReviewThemes");
    const source = reader(items, [20000]);
    const started = await run.startCompetitorSentiment(accountId, profileId, competitor, { confirmedCost: price, key: "rival-two-tabs" }, deps(model(lineFor).ask, source.call));
    assert.ok(started.ok);
    const { promise: failure, resolve: fail } = Promise.withResolvers<void>();
    const { promise: reading, resolve: read } = Promise.withResolvers<void>();
    const slow = run.advanceSentiment(accountId, started.analysis.id, deps(model(lineFor).ask, async () => {
      read();
      await failure;
      return { ok: false, body: null, costMicroUsd: 0, error: "timeout" };
    }));
    await reading;
    assert.equal((await run.advanceSentiment(accountId, started.analysis.id, deps(model(lineFor).ask, source.call)))?.status, "ready");
    fail();
    assert.equal((await slow)?.status, "ready");
    assert.equal(await balanceOf(accountId), 100 - price);
  });

  it("refunds a competitor read that fails or has no review text", async () => {
    const { accountId, profileId } = await account(100, 0);
    const price = quote("competitorReviewThemes");
    const failing = reader([], [40400]);
    const first = await run.startCompetitorSentiment(accountId, profileId, competitor, { confirmedCost: price, key: "rival-fail-01" }, deps(model(lineFor).ask, failing.call));
    assert.ok(first.ok);
    assert.equal((await run.advanceSentiment(accountId, first.analysis.id, deps(model(lineFor).ask, failing.call)))?.status, "failed");
    assert.equal(await balanceOf(accountId), 100);
    const silent = reader([{ rating: { value: 5 }, review_text: null }]);
    const second = await run.startCompetitorSentiment(accountId, profileId, competitor, { confirmedCost: price, key: "rival-empty-1" }, deps(model(lineFor).ask, silent.call));
    assert.ok(second.ok);
    assert.equal((await run.advanceSentiment(accountId, second.analysis.id, deps(model(lineFor).ask, silent.call)))?.status, "failed");
    assert.equal(await balanceOf(accountId), 100);
  });
});
