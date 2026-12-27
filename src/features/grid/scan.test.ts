import assert from "node:assert/strict";
import test from "node:test";

import { PROVIDER_DOWN, type QueuedTask } from "@/platform/dataforseo/queue";
import { shiftCenter } from "./grid-center";
import { gridCost, gridSize, GRID_LEVELS, type GridLevel } from "./model";
import {
  aggregateCompetitors,
  competitorsLimit,
  levelRoute,
  MAPS_LIVE,
  MAPS_QUEUE,
  infoCenter,
  isProfiles,
  searchLanguage,
  mapItems,
  pointTask,
  runGrid,
  type ArrivedPoint,
  type GridDeps,
  type NewGridReading,
} from "./scan";

type RawItem = Record<string, unknown>;

function mapBody(items: RawItem[]) {
  return { status_code: 20000, cost: 0.002, tasks: [{ id: "t", status_code: 20000, result: [{ items }] }] };
}

function item(rank: number, title: string, extra: RawItem = {}): RawItem {
  return { type: "maps_search", rank_group: rank, rank_absolute: rank, title, ...extra };
}

const INFO_BODY = {
  status_code: 20000,
  tasks: [{ status_code: 20000, result: [{ items: [{ type: "google_business_info", title: "Pet Shop do Largo", place_id: "PL1", cid: "111", latitude: -25.5, longitude: -54.6 }] }] }],
};

test("mapItems reads only the organic results, in order, up to 20", () => {
  const body = mapBody([
    { type: "maps_paid_item", rank_group: 1, title: "Anúncio" },
    item(2, "B", { cid: 22, rating: { value: 4.5, votes_count: 10 }, category: "Pet shop" }),
    item(1, "A", { place_id: "PA" }),
    item(21, "Longe"),
  ]);
  const items = mapItems(body);
  assert.deepEqual(
    items.map((i) => [i.rank, i.name, i.cid, i.placeId]),
    [
      [1, "A", null, "PA"],
      [2, "B", "22", null],
    ],
  );
  assert.equal(items[1].rating, 4.5);
  assert.equal(items[1].reviews, 10);
  assert.equal(items[1].category, "Pet shop");
  assert.deepEqual(mapItems(null), []);
  assert.deepEqual(mapItems({ tasks: [{ result: [{ items: null }] }] }), []);
});

test("isProfiles uses cid or place id and only falls back to the name when the profile has neither", () => {
  const base = { rank: 1, category: null, rating: null, reviews: null };
  assert.equal(isProfiles({ ...base, name: "X", cid: "1", placeId: null }, { name: "Y", cid: "1", placeId: null }), true);
  assert.equal(isProfiles({ ...base, name: "Y", cid: "2", placeId: null }, { name: "Y", cid: "1", placeId: null }), false);
  assert.equal(isProfiles({ ...base, name: "Y", cid: null, placeId: "P" }, { name: "Z", cid: "1", placeId: "P" }), true);
  assert.equal(isProfiles({ ...base, name: "Pet Shop do Largo", cid: null, placeId: null }, { name: "Z", cid: "1", placeId: null }), false);
  assert.equal(isProfiles({ ...base, name: "Pét  Shop do LARGO!", cid: "9", placeId: null }, { name: "Pet Shop do Largo", cid: null, placeId: null }), true);
});

test("infoCenter reads latitude, longitude and ids from my_business_info", () => {
  assert.deepEqual(infoCenter(INFO_BODY), { latitude: -25.5, longitude: -54.6, placeId: "PL1", cid: "111" });
  assert.equal(infoCenter({ tasks: [{ result: [{ items: [{ title: "x" }] }] }] }), null);
});

test("pointTask searches the keyword at the point's coordinate, up to 20 results", () => {
  const p = pointTask("banho e tosa", { latitude: -25.51630001, longitude: -54.5854 }, "pt");
  assert.deepEqual(p, { keyword: "banho e tosa", location_coordinate: "-25.5163000,-54.5854000,14z", language_code: "pt", depth: 20 });
  assert.equal(searchLanguage("pt-BR"), "pt");
  assert.equal(searchLanguage("es"), "es");
  assert.equal(searchLanguage(undefined), "pt");
});

test("aggregateCompetitors joins each business across points, without the profile, best nearby average first", () => {
  const profile = { name: "Eu", cid: "1", placeId: null };
  const base = { category: null, rating: null, reviews: null, placeId: null };
  const points = [0, 1, 2].flatMap((row) =>
    [0, 1, 2].map((column) => ({
      row: row,
      column: column,
      items: [
        { ...base, rank: 1, name: "Eu", cid: "1" },
        { ...base, rank: 2, name: "Forte", cid: "2" },
        ...(row === 0 ? [{ ...base, rank: 3, name: "Fraco", cid: "3" }] : []),
      ],
    })),
  );
  const c = aggregateCompetitors(points, 3, profile);
  assert.deepEqual(
    c.map((x) => x.name),
    ["Forte", "Fraco"],
  );
  assert.deepEqual(c[1].ranks, [3, 3, 3, null, null, null, null, null, null]);
  assert.equal(aggregateCompetitors(points, 3, profile, 1).length, 1);
});

const MAPS_TASK = "maps task";

type Daily = {
  debits: Array<[number, string]>;
  refunds: Array<[number, string]>;
  calls: string[];
  storedItems: NewGridReading[];
  debitLevels: GridLevel[];
  refundLevels: GridLevel[];
  queued: Array<{ level: GridLevel; tasks: unknown[] }>;
};

function deps(options: { balance?: number; center?: boolean; map?: (index: number, attempt: number) => unknown; credentials?: boolean; same?: boolean } = {}) {
  const daily: Daily = { debits: [], refunds: [], calls: [], storedItems: [], debitLevels: [], refundLevels: [], queued: [] };
  const attempts = new Map<string, number>();
  let index = 0;
  const d: GridDeps = {
    agora: () => new Date("2026-12-13T00:00:00Z"),
    credentials: () => options.credentials ?? true,
    async chamar(request) {
      daily.calls.push(request.endpoint);
      return { ok: true, corpo: INFO_BODY, costMicroUsd: 5400, erro: null };
    },
    async queue(tasks, level, arrived) {
      daily.queued.push({ level, tasks });
      const results = tasks.map((task): QueuedTask => {
        daily.calls.push(MAPS_TASK);
        const key = JSON.stringify(task);
        const attempt = attempts.get(key) ?? 0;
        attempts.set(key, attempt + 1);
        const i = attempt === 0 ? index++ : -1;
        const body = options.map ? options.map(i, attempt) : mapBody([item(1, "Outro", { cid: "9" }), item(2, "Pet Shop do Largo", { cid: "111" })]);
        if (body === "falha") return { ok: false, corpo: null, costMicroUsd: 600, erro: "task 50000" };
        return { ok: true, corpo: body, costMicroUsd: 600, erro: null };
      });
      results.forEach((result, position) => arrived(position, result));
      return results;
    },
    async same() {
      return options.same ? { id: "antiga" } : null;
    },
    async storedCenter() {
      return options.center ? { latitude: -25.5, longitude: -54.6, placeId: "PL1", cid: "111" } : null;
    },
    async debitar(_account, points, reference, level) {
      const charged = gridCost(level, points);
      if ((options.balance ?? 1000) < charged) return { ok: false, balance: options.balance ?? 0 };
      daily.debits.push([points, reference]);
      daily.debitLevels.push(level);
      return { ok: true, charged };
    },
    async refund(_account, credits, reference, level) {
      daily.refunds.push([credits, reference]);
      daily.refundLevels.push(level);
    },
    async gravar(l) {
      daily.storedItems.push(l);
      return { id: "nova" };
    },
  };
  return { d, daily };
}

const TARGET = { id: "perfil1", name: "Pet Shop do Largo", city: "Foz do Iguaçu", placeId: null, cid: null };
const INPUT = { accountId: "conta", alvo: TARGET, palavra: "  banho   e tosa ", tamanho: 3, chave: "chave-12345", idioma: "pt" };

test("runGrid charges one credit for every 3 points, searches each point and stores the profile's rank", async () => {
  const { d, daily } = deps();
  const r = await runGrid(INPUT, d);
  assert.deepEqual(r, { ok: true, id: "nova", charged: 3, repeated: false });
  assert.deepEqual(daily.debits, [[9, "grade:perfil1:chave-12345"]]);
  assert.equal(daily.refunds.length, 0);
  assert.equal(daily.calls.length, 10);
  const g = daily.storedItems[0];
  assert.equal(g.keyword, "banho e tosa");
  assert.equal(g.size, gridSize(3));
  assert.deepEqual(
    g.points.map((p) => p.rank),
    [2, 2, 2, 2, 2, 2, 2, 2, 2],
  );
  assert.equal(g.center.cid, "111");
  assert.deepEqual(
    g.competitors.map((c) => c.name),
    ["Outro"],
  );
  assert.equal(g.costMicroUsd, 5400 + 9 * 600);
  assert.deepEqual([g.points[4].latitude, g.points[4].longitude], [-25.5, -54.6]);
});

test("with a stored center it does not query my_business_info again", async () => {
  const { d, daily } = deps({ center: true });
  const r = await runGrid(INPUT, d);
  assert.equal(r.ok, true);
  assert.equal(daily.calls.length, 9);
  assert.ok(daily.calls.every((e) => e === MAPS_TASK));
});

test("without balance it searches nothing and says how much it costs", async () => {
  const { d, daily } = deps({ balance: 2 });
  const r = await runGrid(INPUT, d);
  assert.deepEqual(r, { ok: false, codigo: "saldo", balance: 2, request: 3 });
  assert.equal(daily.calls.length, 0);
});

test("no credentials, invalid key, empty keyword or out-of-range size do not charge", async () => {
  for (const [input, options, code] of [
    [INPUT, { credentials: false }, "sem_acesso"],
    [{ ...INPUT, chave: "x" }, {}, "invalido"],
    [{ ...INPUT, palavra: "   " }, {}, "invalido"],
    [{ ...INPUT, tamanho: 2 }, {}, "invalido"],
    [{ ...INPUT, tamanho: 16 }, {}, "invalido"],
  ] as const) {
    const { d, daily } = deps(options);
    const r = await runGrid(input, d);
    assert.deepEqual(r, { ok: false, codigo: code });
    assert.equal(daily.debits.length, 0);
  }
});

test("the same key returns the stored reading without charging again", async () => {
  const { d, daily } = deps({ same: true });
  assert.deepEqual(await runGrid(INPUT, d), { ok: true, id: "antiga", charged: 0, repeated: true });
  assert.equal(daily.debits.length, 0);
});

test("a failing point is retried; if it fails twice, the grid does not close and the credit comes back", async () => {
  const once = deps({ center: true, map: (i, attempt) => (i === 3 && attempt === 0 ? "falha" : mapBody([item(1, "Pet Shop do Largo", { cid: "111" })])) });
  const ok = await runGrid(INPUT, once.d);
  assert.equal(ok.ok, true);
  assert.equal(once.daily.calls.length, 10);

  const always = deps({ center: true, map: (i, attempt) => (i === 5 || attempt > 0 ? "falha" : mapBody([])) });
  const failed = await runGrid(INPUT, always.d);
  assert.deepEqual(failed, { ok: false, codigo: "api" });
  assert.deepEqual(always.daily.refunds, [[3, "reembolso:grade:perfil1:chave-12345"]]);
  assert.equal(always.daily.storedItems.length, 0);
});

test("a provider that is down is asked once: no second round, and the credit comes back", async () => {
  const allFailed = deps({ center: true, map: () => "falha" });
  assert.deepEqual(await runGrid(INPUT, allFailed.d), { ok: false, codigo: "api" });
  assert.equal(allFailed.daily.queued.length, 1);
  assert.deepEqual(allFailed.daily.refunds, [[3, "reembolso:grade:perfil1:chave-12345"]]);

  const wentDown = deps({ center: true });
  wentDown.d.queue = async (tasks, level) => {
    wentDown.daily.queued.push({ level, tasks });
    return tasks.map((_, i) => (i === 0 ? { ok: true, corpo: mapBody([]), costMicroUsd: 0, erro: null } : { ok: false, corpo: null, costMicroUsd: 0, erro: PROVIDER_DOWN }));
  };
  assert.deepEqual(await runGrid(INPUT, wentDown.d), { ok: false, codigo: "api" });
  assert.equal(wentDown.daily.queued.length, 1);
  assert.equal(wentDown.daily.refunds.length, 1);
});

test("a point without results (40102) counts as outside, not as a failure", async () => {
  const { d, daily } = deps({ center: true, map: () => ({ status_code: 20000, tasks: [{ status_code: 40102, result: null }] }) });
  const r = await runGrid(INPUT, d);
  assert.equal(r.ok, true);
  assert.ok(daily.storedItems[0].points.every((p) => p.rank === null));
});

test("a profile Google cannot find, or that comes back swapped, refunds the credit", async () => {
  const other = deps();
  other.d.chamar = async () => ({
    ok: true,
    corpo: { tasks: [{ result: [{ items: [{ title: "Outro", place_id: "ZZ", latitude: 1, longitude: 1 }] }] }] },
    costMicroUsd: 5400,
    erro: null,
  });
  assert.deepEqual(await runGrid({ ...INPUT, alvo: { ...TARGET, placeId: "PL1" } }, other.d), { ok: false, codigo: "outro_perfil" });
  assert.equal(other.daily.refunds.length, 1);

  const empty = deps();
  empty.d.chamar = async () => ({ ok: true, corpo: { tasks: [{ result: [{ items: [] }] }] }, costMicroUsd: 5400, erro: null });
  assert.deepEqual(await runGrid(INPUT, empty.d), { ok: false, codigo: "nao_achou" });
  assert.equal(empty.daily.refunds.length, 1);
});

test("if storing fails, the credit comes back", async () => {
  const { d, daily } = deps({ center: true });
  d.gravar = async () => {
    throw new Error("banco");
  };
  assert.deepEqual(await runGrid(INPUT, d), { ok: false, codigo: "api" });
  assert.equal(daily.refunds.length, 1);
});

test("an already charged reference (charged 0) does not search for free", async () => {
  const { d, daily } = deps({ center: true });
  d.debitar = async () => ({ ok: true, charged: 0 });
  assert.deepEqual(await runGrid(INPUT, d), { ok: false, codigo: "em_andamento" });
  assert.equal(daily.calls.length, 0);
  assert.equal(daily.refunds.length, 0);
});

test("if another call stored first with the same key, that one wins and the credit does not come back", async () => {
  const { d, daily } = deps({ center: true });
  let stored = false;
  d.gravar = async () => {
    stored = true;
    throw new Error("P2002");
  };
  d.same = async () => (stored ? { id: "outra" } : null);
  assert.deepEqual(await runGrid(INPUT, d), { ok: true, id: "outra", charged: 0, repeated: true });
  assert.equal(daily.refunds.length, 0);
});

test("a database error before the debit does not charge; after the debit, it refunds", async () => {
  const before = deps();
  before.d.storedCenter = async () => {
    throw new Error("banco");
  };
  await assert.rejects(runGrid(INPUT, before.d));
  assert.equal(before.daily.debits.length, 0);

  const after = deps({ center: true });
  after.d.agora = () => {
    throw new Error("relógio");
  };
  assert.deepEqual(await runGrid(INPUT, after.d), { ok: false, codigo: "api" });
  assert.equal(after.daily.refunds.length, 1);
});

test("a point still queued at the deadline fails the grid without posting it again", async () => {
  const { d, daily } = deps({ center: true });
  d.queue = async (tasks) => {
    daily.calls.push(MAPS_TASK);
    return tasks.map((_, i) => (i === 0 ? { ok: false, corpo: null, costMicroUsd: 600, erro: "timeout" } : { ok: true, corpo: mapBody([]), costMicroUsd: 600, erro: null }));
  };
  assert.deepEqual(await runGrid(INPUT, d), { ok: false, codigo: "api" });
  assert.equal(daily.calls.length, 1);
  assert.deepEqual(daily.refunds, [[3, "reembolso:grade:perfil1:chave-12345"]]);
});

test("each level maps to its endpoint, depth and quoted cost", () => {
  assert.deepEqual(levelRoute("standard"), { mode: "queue", endpoints: MAPS_QUEUE, costMicroUsd: 600, depth: 20 });
  assert.deepEqual(levelRoute("premium"), { mode: "live", endpoint: "serp/google/maps/live/advanced", costMicroUsd: 2000, depth: 20 });
  assert.deepEqual(levelRoute("ultra"), { mode: "live", endpoint: "serp/google/maps/live/advanced", costMicroUsd: 2000, depth: 100 });
  assert.equal(MAPS_LIVE, "serp/google/maps/live/advanced");
  assert.deepEqual(MAPS_QUEUE, { post: "serp/google/maps/task_post", get: "serp/google/maps/task_get/advanced/" });
  assert.deepEqual(GRID_LEVELS.map(competitorsLimit), [30, 30, 100]);
});

test("pointTask and mapItems follow the depth of the level", () => {
  assert.equal(pointTask("pet", { latitude: 1, longitude: 2 }, "en").depth, 20);
  assert.equal(pointTask("pet", { latitude: 1, longitude: 2 }, "en", 100).depth, 100);
  const body = mapBody([item(1, "A"), item(21, "B"), item(100, "C"), item(101, "D")]);
  assert.deepEqual(mapItems(body).map((i) => i.rank), [1]);
  assert.deepEqual(mapItems(body, 100).map((i) => i.rank), [1, 21, 100]);
});

test("runGrid without a level runs the standard level", async () => {
  const { d, daily } = deps({ center: true });
  await runGrid(INPUT, d);
  assert.deepEqual(daily.debitLevels, ["standard"]);
  assert.deepEqual(daily.queued.map((q) => q.level), ["standard"]);
  assert.ok(daily.queued[0].tasks.every((task) => (task as { depth: number }).depth === 20));
  assert.equal(daily.storedItems[0].level, "standard");
});

test("runGrid charges, searches and stores by level", async () => {
  for (const [level, charged, depth] of [
    ["standard", 3, 20],
    ["premium", 18, 20],
    ["ultra", 36, 100],
  ] as const) {
    const { d, daily } = deps({ center: true });
    const r = await runGrid({ ...INPUT, level }, d);
    assert.deepEqual(r, { ok: true, id: "nova", charged, repeated: false }, level);
    assert.deepEqual(daily.debits, [[9, "grade:perfil1:chave-12345"]], level);
    assert.deepEqual(daily.debitLevels, [level]);
    assert.deepEqual(daily.queued.map((q) => q.level), [level]);
    assert.equal(daily.queued[0].tasks.length, 9);
    assert.ok(daily.queued[0].tasks.every((task) => (task as { depth: number }).depth === depth), level);
    assert.equal(daily.storedItems[0].level, level);
    assert.equal(daily.storedItems[0].credits, charged);
    assert.equal(daily.refunds.length, 0);
  }
});

test("a grid that fails refunds what its level charged, under the price item of that level", async () => {
  for (const [level, charged] of [
    ["standard", 3],
    ["premium", 18],
    ["ultra", 36],
  ] as const) {
    const { d, daily } = deps({ center: true, map: (i, attempt) => (i === 5 || attempt > 0 ? "falha" : mapBody([])) });
    assert.deepEqual(await runGrid({ ...INPUT, level }, d), { ok: false, codigo: "api" }, level);
    assert.deepEqual(daily.refunds, [[charged, "reembolso:grade:perfil1:chave-12345"]], level);
    assert.deepEqual(daily.refundLevels, [level]);
    assert.deepEqual(daily.queued.map((q) => q.level), [level, level]);
    assert.equal(daily.storedItems.length, 0);
  }
});

test("the amount charged is the quoted cost for every size and level, and a failed reading refunds exactly that", async () => {
  for (const level of GRID_LEVELS) {
    for (const [side, standard] of [
      [3, 3],
      [5, 9],
      [7, 17],
      [9, 27],
      [15, 75],
    ] as const) {
      const cost = gridCost(level, side * side);
      if (level === "standard") assert.equal(cost, standard);
      const done = deps({ center: true });
      assert.deepEqual(await runGrid({ ...INPUT, tamanho: side, level }, done.d), { ok: true, id: "nova", charged: cost, repeated: false });
      assert.equal(done.daily.storedItems[0].credits, cost);
      assert.equal(done.daily.refunds.length, 0);

      const short = deps({ balance: cost - 1 });
      assert.deepEqual(await runGrid({ ...INPUT, tamanho: side, level }, short.d), { ok: false, codigo: "saldo", balance: cost - 1, request: cost });

      const failed = deps({ center: true, map: () => "falha" });
      assert.deepEqual(await runGrid({ ...INPUT, tamanho: side, level }, failed.d), { ok: false, codigo: "api" });
      assert.deepEqual(failed.daily.refunds, [[cost, "reembolso:grade:perfil1:chave-12345"]]);
    }
  }
});

test("one point that never answers fails the whole reading: nothing is stored and the full charge comes back, never a part", async () => {
  const { d, daily } = deps({ center: true, map: (i, attempt) => (i === 48 || attempt > 0 ? "falha" : mapBody([item(1, "Pet Shop do Largo", { cid: "111" })])) });
  assert.deepEqual(await runGrid({ ...INPUT, tamanho: 7 }, d), { ok: false, codigo: "api" });
  assert.equal(daily.storedItems.length, 0);
  assert.deepEqual(daily.refunds, [[17, "reembolso:grade:perfil1:chave-12345"]]);
});

test("with billing off a reading runs, charges 0 and has nothing to refund", async () => {
  const before = process.env.BILLING;
  process.env.BILLING = "off";
  try {
    const done = deps({ center: true });
    assert.deepEqual(await runGrid({ ...INPUT, level: "ultra" }, done.d), { ok: true, id: "nova", charged: 0, repeated: false });
    assert.equal(done.daily.storedItems[0].credits, 0);
    const failed = deps({ center: true, map: () => "falha" });
    assert.deepEqual(await runGrid(INPUT, failed.d), { ok: false, codigo: "api" });
    assert.deepEqual(failed.daily.refunds, []);
  } finally {
    if (before === undefined) delete process.env.BILLING;
    else process.env.BILLING = before;
  }
});

test("without balance the request quotes the price of the level", async () => {
  const { d, daily } = deps({ balance: 20 });
  assert.deepEqual(await runGrid({ ...INPUT, level: "ultra" }, d), { ok: false, codigo: "saldo", balance: 20, request: 36 });
  assert.equal(daily.calls.length, 0);
});

test("an unknown level is invalid input and does not charge", async () => {
  for (const level of ["turbo", "", "ULTRA", 3, {}, false]) {
    const { d, daily } = deps({ center: true });
    assert.deepEqual(await runGrid({ ...INPUT, level }, d), { ok: false, codigo: "invalido" });
    assert.equal(daily.debits.length, 0);
    assert.equal(daily.calls.length, 0);
  }
});

test("ultra reads ranks up to 100 and keeps up to 100 other businesses", async () => {
  const many = Array.from({ length: 100 }, (_, i) => (i === 44 ? item(45, "Pet Shop do Largo", { cid: "111" }) : item(i + 1, `Business ${i + 1}`, { cid: String(1000 + i) })));
  const ultra = deps({ center: true, map: () => mapBody(many) });
  await runGrid({ ...INPUT, level: "ultra" }, ultra.d);
  assert.ok(ultra.daily.storedItems[0].points.every((p) => p.rank === 45));
  assert.equal(ultra.daily.storedItems[0].competitors.length, 99);

  const premium = deps({ center: true, map: () => mapBody(many) });
  await runGrid({ ...INPUT, level: "premium" }, premium.d);
  assert.ok(premium.daily.storedItems[0].points.every((p) => p.rank === null));
  assert.equal(premium.daily.storedItems[0].competitors.length, 20);
});

const BUSINESS_PIN = { latitude: -25.5, longitude: -54.6 };

test("a moved centre lays every pin around it and keeps the business position", async () => {
  const center = shiftCenter(BUSINESS_PIN, 4_000, 2_000);
  const { d, daily } = deps({ center: true });
  const r = await runGrid({ ...INPUT, center }, d);
  assert.equal(r.ok, true);
  const stored = daily.storedItems[0];
  assert.deepEqual(stored.gridCenter, center);
  assert.deepEqual([stored.center.latitude, stored.center.longitude], [BUSINESS_PIN.latitude, BUSINESS_PIN.longitude]);
  assert.deepEqual([stored.points[4].latitude, stored.points[4].longitude], [center.latitude, center.longitude]);
  const tasks = daily.queued[0]!.tasks as Array<{ location_coordinate: string }>;
  assert.equal(tasks[4]!.location_coordinate, `${center.latitude.toFixed(7)},${center.longitude.toFixed(7)},14z`);
});

test("without a centre the grid stays on the business pin", async () => {
  const { d, daily } = deps({ center: true });
  await runGrid(INPUT, d);
  assert.equal(daily.storedItems[0].gridCenter, null);
  assert.deepEqual([daily.storedItems[0].points[4].latitude, daily.storedItems[0].points[4].longitude], [BUSINESS_PIN.latitude, BUSINESS_PIN.longitude]);
});

test("a centre on the business pin is stored as no moved centre", async () => {
  const { d, daily } = deps({ center: true });
  await runGrid({ ...INPUT, center: { ...BUSINESS_PIN } }, d);
  assert.equal(daily.storedItems[0].gridCenter, null);
});

test("a malformed centre is invalid input and charges nothing", async () => {
  for (const center of [{ latitude: 200, longitude: 0 }, { latitude: "x", longitude: 1 }, [1, 2], "1,2"]) {
    const { d, daily } = deps({ center: true });
    assert.deepEqual(await runGrid({ ...INPUT, center }, d), { ok: false, codigo: "invalido" });
    assert.equal(daily.debits.length, 0);
  }
});

test("a centre more than 50 km from a known business is refused before any charge", async () => {
  const { d, daily } = deps({ center: true });
  const far = shiftCenter(BUSINESS_PIN, 51_000, 0);
  assert.deepEqual(await runGrid({ ...INPUT, center: far }, d), { ok: false, codigo: "center_too_far" });
  assert.equal(daily.debits.length, 0);
  assert.equal(daily.calls.length, 0);
});

test("a far centre found only after reading the business returns the credits", async () => {
  const { d, daily } = deps();
  const far = shiftCenter(BUSINESS_PIN, 0, 60_000);
  assert.deepEqual(await runGrid({ ...INPUT, center: far }, d), { ok: false, codigo: "center_too_far" });
  assert.equal(daily.debits.length, 1);
  assert.deepEqual(daily.refunds, [[3, "reembolso:grade:perfil1:chave-12345"]]);
  assert.equal(daily.storedItems.length, 0);
});

test("each pin is told once when it arrives, also after a second try, and matches the stored scan", async () => {
  const { d, daily } = deps({ center: true, map: (i, attempt) => (i === 3 && attempt === 0 ? "falha" : mapBody([item(i === 3 || i === -1 ? 7 : 2, "Pet Shop do Largo", { cid: "111" })])) });
  const told: ArrivedPoint[] = [];
  const result = await runGrid(INPUT, { ...d, pointArrived: (point) => told.push(point) });
  assert.ok(result.ok);
  const inOrder = (points: readonly ArrivedPoint[]) => points.map(({ row, column, rank }) => [row, column, rank] as const).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
  assert.equal(told.length, 9);
  assert.deepEqual([told.at(-1)?.row, told.at(-1)?.column], [1, 0]);
  assert.deepEqual(inOrder(told), inOrder(daily.storedItems[0]!.points));
});
