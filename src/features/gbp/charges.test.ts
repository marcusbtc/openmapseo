import assert from "node:assert/strict";
import { globSync, readFileSync } from "node:fs";
import path from "node:path";
import { beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { balanceOf, connectedInstall, db, movementsOf, payingAccount, plainInstall } from "@/platform/hosted/test-install";
import { callsTo, hosted } from "@/platform/hosted/test-server";

const { readBalance } = await import("./balance");
const { chargedWork } = await import("./charged-work");
const { askThenPay, refundCharge, resumeCharge, withFreeLookup } = await import("./charges");
const { creditCharge, repeatableCharge } = await import("./credit-charge");
const { microUsd } = await import("@/platform/money");
const { quote } = await import("./prices");
const { keepRunOpen, inPaidScope } = await import("@/platform/hosted/paid-scope");
const { hostedState } = await import("@/platform/hosted/state");
const { callDataForSeo } = await import("@/platform/dataforseo/client");
const { callDataForSeoLogged } = await import("@/platform/dataforseo/logged-call");

const ROOT = fileURLToPath(new URL("../../../", import.meta.url));
const INFO = "business_data/google/my_business_info/live";
const RUNS = "/api/gateway/v1/runs";
const paths = () => hosted.seen.map(({ path }) => path.replace("/api/gateway/v1/", "").replace(/[0-9a-f-]{36}/, "ID"));
const runsOf = (path: string) => callsTo(`/api/gateway/v1/${path}`).map(({ runs }) => runs);

let accountId = "";
let serial = 0;
const ask = () => callDataForSeoLogged(accountId, { endpoint: INFO, corpo: [{ keyword: "place_id:place-1" }] }, 5_400);
const nextKey = () => `saude:profile:key-${(serial += 1)}` as const;

type Read = { reference?: `saude:${string}`; repeatable?: boolean; work?: () => Promise<{ ok: boolean }> };

function readHealth({ reference = nextKey(), repeatable = false, work = ask }: Read = {}) {
  const order = { accountId, item: "saude", reference, source: "real" } as const;
  const deliver = async ({ charged }: { charged: number }) => ({ ok: (await work()).ok, charged });
  return repeatable ? chargedWork(repeatableCharge(order), (refusal) => refusal, deliver) : chargedWork(creditCharge(order), (refusal) => refusal, deliver);
}

const answers = hosted.provider;
const providerDown = () => ({ status: 502, body: { error: { code: "provider_unavailable", message: "Fake." } } });

beforeEach(async () => {
  await connectedInstall();
  accountId = (await payingAccount(500)).accountId;
});

describe("a paid function of an install that uses openmapseo.com", () => {
  it("opens one run, sends its calls with it, closes it and leaves the local balance alone", async () => {
    assert.deepEqual(await readHealth(), { ok: true, charged: 3 });
    assert.deepEqual(paths(), ["runs", `data/${INFO}`, "runs/ID/close"]);
    assert.deepEqual(runsOf(`data/${INFO}`), [[hosted.runs[0]!.id]]);
    assert.deepEqual([hosted.balance, await readBalance(accountId), await balanceOf(accountId), await movementsOf(accountId)], [97, 97, 500, []]);
  });

  it("sends the item, the price that the person saw and a reference that says nothing about the business", async () => {
    await readHealth({ reference: "saude:bella-bakery:key-named" });
    const { item, quantity, credits, reference } = callsTo(RUNS)[0]!.body;
    assert.deepEqual([item, quantity, credits], ["health", 1, 3]);
    assert.match(String(reference), /^[0-9a-f]{64}$/);
  });

  it("gets the credits back when the provider did not answer", async () => {
    hosted.provider = providerDown;
    assert.equal((await readHealth()).ok, false);
    assert.deepEqual([hosted.balance, hostedState().problem], [100, null]);
  });

  it("says how many credits stayed when the answer counted and the install could not use it", async () => {
    const lost = async () => ({ ok: (await ask()).ok && false });
    assert.equal((await readHealth({ work: lost })).ok, false);
    assert.deepEqual([hosted.balance, hostedState().problem?.kind, hostedState().problem?.credits], [97, "kept", 3]);
  });

  it("is not charged again for a repeated request, and starts again only when the function may repeat", async () => {
    const reference = nextKey();
    assert.equal((await readHealth({ reference })).ok, true);
    assert.deepEqual(await readHealth({ reference }), { ok: false, code: "repeat" });
    assert.equal(hosted.balance, 97);
    assert.deepEqual(await readHealth({ reference, repeatable: true }), { ok: true, charged: 3 });
    assert.equal(hosted.balance, 94);
  });

  it("is refused with the balance of openmapseo.com when that one is short", async () => {
    hosted.balance = 2;
    assert.deepEqual(await readHealth(), { ok: false, code: "balance", balance: 2 });
    assert.deepEqual([paths(), await readBalance(accountId)], [["runs"], 2]);
  });

  it("stops at a higher price that nobody saw, shows it from then on, and accepts a lower one", async () => {
    hosted.prices = { ...hosted.prices, health: { credits: 5, units: 1 } };
    assert.equal((await readHealth()).ok, false);
    assert.deepEqual([hosted.balance, quote("saude"), hostedState().problem?.kind, runsOf(`data/${INFO}`)], [100, 5, "price", []]);
    hosted.prices = { ...hosted.prices, health: { credits: 2, units: 1 } };
    assert.equal((await readHealth()).ok, true);
    assert.equal(hosted.balance, 98);
  });

  it("costs nothing while openmapseo.com cannot be reached", async () => {
    hosted.before = ({ path }) => (path === RUNS ? { status: 503, body: "down" } : null);
    assert.equal((await readHealth()).ok, false);
    assert.deepEqual([hosted.balance, hostedState().problem?.kind, runsOf(`data/${INFO}`)], [100, "down", []]);
  });

  it("keeps a delivered result when the run cannot be closed, or when its rows cannot be saved", async () => {
    hosted.before = ({ path }) => (path.endsWith("/close") ? { status: 503, body: "down" } : null);
    assert.deepEqual(await readHealth(), { ok: true, charged: 3 });
    hosted.before = null;
    await db.$executeRawUnsafe(`CREATE TRIGGER no_account_row BEFORE UPDATE ON "Config" WHEN NEW."chave" = 'hosted.account' BEGIN SELECT RAISE(ABORT, 'disk full'); END`);
    const answer = await readHealth();
    await db.$executeRawUnsafe("DROP TRIGGER no_account_row");
    assert.deepEqual([answer, hostedState().balance], [{ ok: true, charged: 3 }, 94]);
  });

  it("never mixes the runs of two requests at the same time", async () => {
    const waits: Array<() => void> = [];
    hosted.provider = (request) => new Promise((resolve) => waits.push(() => resolve({ body: { status_code: 20000, tasks: [{ status_code: 20000, result: [{ items: [{ title: request.runs[0] }] }] }] } })));
    const both = Promise.all([readHealth(), readHealth()]);
    while (waits.length < 2) await new Promise((resolve) => setTimeout(resolve, 5));
    for (const answer of waits.reverse()) answer();
    assert.deepEqual((await both).map(({ ok }) => ok), [true, true]);
    const used = runsOf(`data/${INFO}`);
    assert.deepEqual([used.every((ids) => ids.length === 1), new Set(used.flat()).size, hosted.balance], [true, 2, 94]);
  });

  it("does equal requests of the same moment once, and gives both the same answer", async () => {
    for (const [index, repeatable] of [false, true].entries()) {
      const reference = nextKey();
      hosted.seen = [];
      assert.deepEqual(await Promise.all([readHealth({ reference, repeatable }), readHealth({ reference, repeatable })]), [{ ok: true, charged: 3 }, { ok: true, charged: 3 }]);
      assert.deepEqual([paths(), hosted.balance], [["runs", `data/${INFO}`, "runs/ID/close"], 97 - 3 * index]);
    }
  });

  it("gives equal requests the same failure, and the next one starts again", async () => {
    const reference = nextKey();
    hosted.provider = providerDown;
    const failed = await Promise.all([readHealth({ reference }), readHealth({ reference })]);
    assert.deepEqual([failed.map(({ ok }) => ok), hosted.balance, hosted.runs.length], [[false, false], 100, 1]);
    hosted.provider = answers;
    assert.deepEqual(await readHealth({ reference }), { ok: true, charged: 3 });
  });

  it("sends no provider call without a run", async () => {
    await readHealth();
    hosted.seen = [];
    assert.equal((await ask()).ok, false);
    assert.equal((await inPaidScope(ask)).ok, false);
    assert.deepEqual(paths(), []);
  });
});

describe("a function that pays after it asked", () => {
  const order = ["concorrentes", () => `concorrentes:profile:${(serial += 1)}` as const] as const;
  const search = (work: () => Promise<string>) => askThenPay(accountId, order[0], order[1](), work, (balance) => `short ${balance}`);

  it("opens the run with the first provider call, and none when it asks no provider", async () => {
    assert.equal(await search(async () => "nothing to ask"), "nothing to ask");
    assert.deepEqual(paths(), []);
    await search(async () => String((await ask()).ok));
    assert.deepEqual(paths(), ["runs", `data/${INFO}`, "runs/ID/close"]);
  });

  it("does equal requests of the same moment once", async () => {
    const same = "concorrentes:profile:same" as const;
    const ask15 = () => askThenPay(accountId, order[0], same, async () => String((await ask()).ok), (balance) => `short ${balance}`);
    assert.deepEqual([await Promise.all([ask15(), ask15()]), paths()], [["true", "true"], ["runs", `data/${INFO}`, "runs/ID/close"]]);
  });

  it("answers with the balance when it is short, before a provider is asked", async () => {
    hosted.balance = 4;
    assert.equal(await search(async () => String((await ask()).ok)), "short 4");
    assert.deepEqual(paths(), ["runs"]);
  });
});

describe("work that ends in a later request", () => {
  const reference = "sentiment:later-1" as const;
  const start = () =>
    chargedWork(repeatableCharge({ accountId, item: "saude", reference: reference as never, source: "real" }), (refusal) => refusal, async () => {
      keepRunOpen(reference);
      return { ok: true };
    });

  it("goes on with the open run, without a second charge", async () => {
    await start();
    assert.deepEqual([paths(), hosted.balance], [["runs"], 97]);
    assert.equal((await resumeCharge(accountId, { reference, credits: 3 }, ask)).ok, true);
    assert.deepEqual([paths(), hosted.balance], [["runs", "runs/resume", `data/${INFO}`, "runs/ID/close"], 97]);
  });

  it("gives the credits back when it is given up", async () => {
    await start();
    await refundCharge(accountId, "saude", 3, `reembolso:${reference}`);
    assert.deepEqual([paths(), hosted.balance], [["runs", "runs/resume", "runs/ID/close"], 100]);
    assert.equal(hostedState().problem, null);
  });
});

describe("money that stays on the install", () => {
  it("asks openmapseo.com nothing and costs nothing when the function runs on an own key", async () => {
    await connectedInstall({ services: ["text"] });
    assert.deepEqual([quote("saude"), quote("rascunhoIaNossa")], [0, 1]);
    assert.equal((await readHealth({ work: async () => ({ ok: true }) })).ok, true);
    assert.deepEqual([paths(), hosted.balance], [[], 100]);
  });

  it("refunds a charge of the local ledger there, also after the install was connected", async () => {
    await plainInstall();
    delete process.env.BILLING;
    const reference = nextKey();
    await readHealth({ reference, work: async () => ({ ok: true }) });
    process.env.BILLING = "off";
    await connectedInstall();
    await refundCharge(accountId, "saude", 3, `reembolso:${reference}`);
    assert.deepEqual([await balanceOf(accountId), paths()], [500, []]);
  });

  it("waits less than a minute for a list that costs nothing, so that a screen does not hang on it", async () => {
    const waits: number[] = [];
    const { timeout } = AbortSignal;
    AbortSignal.timeout = (ms) => {
      waits.push(ms);
      return timeout.call(AbortSignal, ms);
    };
    const list = await callDataForSeo({ endpoint: "keywords_data/google_ads/locations/us", body: null, quotedCostMicroUsd: microUsd(0), metodo: "GET" }, { fetch, access: { hosted: true } });
    AbortSignal.timeout = timeout;
    assert.deepEqual([list.registro.ok, paths(), waits.length], [true, ["data/keywords_data/google_ads/locations/us"], 1]);
    assert.ok(waits[0]! < 60_000);
  });

  it("looks a business up for free, with one run of no credits", async () => {
    assert.equal((await withFreeLookup(ask)).ok, true);
    assert.deepEqual([paths(), hosted.balance, callsTo(RUNS)[0]!.body.item], [["runs", `data/${INFO}`, "runs/ID/close"], 100, "connectProfile"]);
  });
});

const HOSTED_SIDE = "src/features/gateway/";

describe("the way to the ledger", () => {
  it("is the same for every paid function, so none of them charges the install for what openmapseo.com already charged", () => {
    const sources = globSync("src/{app,features,platform,ui}/**/*.{ts,tsx}", { cwd: ROOT }).filter((file) => !/\.test\.tsx?$/.test(file) && !file.endsWith("gbp/record.ts") && !file.startsWith(HOSTED_SIDE));
    const direct = sources.filter((file) => {
      const imports = readFileSync(path.join(ROOT, file), "utf8").matchAll(/import (type )?([^;]+?) from "(?:@\/features\/gbp|\.|\.\.\/gbp)\/record"/g);
      return [...imports].some(([, typeOnly, names]) => !typeOnly && /\*|bookCharge|spendCredits|connectProfile|[rR]efund/.test(names!));
    });
    assert.deepEqual(direct.sort(), ["src/features/gbp/charges.ts", "src/features/gbp/interrupted-charges.ts"]);
  });
});
