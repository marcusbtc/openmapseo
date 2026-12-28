import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { readTarget, targetParams, cameFromLink, type Target } from "@/features/extension/target";
import { quote } from "@/features/gbp/prices";
import { analyzeReviews, analyzePosts, readHotel, aggregateCategories } from "./analyses";
import { advance, livePostsCostMicro, start, CACHE_TTL_DAYS, type CallFn, type FlowDeps, type LogEntry } from "./flow";
import { targetKey, engineCost } from "./prices";

const fx = (name: string) => JSON.parse(readFileSync(new URL(`./fixtures/${name}.json`, import.meta.url), "utf8"));
const PLACE = readTarget({ cid: "1111111111111111111", lat: "-25.4929461", lng: "-54.5748205", name: "Pet Shop do Lago" }) as Target;
const KEYWORD = readTarget({ mode: "keyword", q: "pet shop", lat: "-25.5163", lng: "-54.5854" }) as Target;
const HOTEL = readTarget({ cid: "2976489948592493099", lat: "37.99", lng: "23.75", name: "Hotel Example 1", hotel: "1" }) as Target;

type World = {
  deps: FlowDeps;
  balance: () => number;
  movements: Array<{ reference: string; credits: number }>;
  calls: string[];
  adjustments: Array<{ taskId: string; costMicroUsd: number }>;
  entries: LogEntry[];
  clock: { now: Date };
};

function world(initialBalance: number, responses: Record<string, unknown | (() => unknown)>): World {
  let balance = initialBalance;
  const entries: World["movements"] = [];
  const calls: string[] = [];
  const adjustments: World["adjustments"] = [];
  const loggedEntries: LogEntry[] = [];
  const clock = { now: new Date("2026-11-30T04:00:00Z") };
  const call: CallFn = async (endpoint, body) => {
    calls.push(endpoint);
    const key = Object.keys(responses).find((k) => endpoint.includes(k));
    const raw = key ? responses[key] : undefined;
    const value = typeof raw === "function" ? (raw as () => unknown)() : raw;
    if (value === undefined || value === "erro") return { ok: false, body: null, costMicroUsd: 0, error: "HTTP 500" };
    void body;
    return { ok: true, body: value, costMicroUsd: Math.round(((value as { cost?: number }).cost ?? 0) * 1e6), error: null };
  };
  const deps: FlowDeps = {
    now: () => clock.now,
    call,
    async byKey(accountId, key) {
      return loggedEntries.find((r) => r.accountId === accountId && r.key === key) ?? null;
    },
    async porId(accountId, id) {
      return loggedEntries.find((r) => r.accountId === accountId && r.id === id) ?? null;
    },
    async emCache(accountId, engine, target, since) {
      return loggedEntries.find((r) => r.accountId === accountId && r.engine === engine && r.targetKey === target && r.status === "pronta" && r.createdAt >= since) ?? null;
    },
    async create(data) {
      if (loggedEntries.some((r) => r.accountId === data.accountId && r.key === data.key)) throw new Error("Unique constraint");
      const r = { ...data, id: `r${loggedEntries.length + 1}` };
      loggedEntries.push(r);
      return r;
    },
    async update(id, patch) {
      const r = loggedEntries.find((x) => x.id === id);
      if (!r) throw new Error("sem registro");
      Object.assign(r, patch);
      return r;
    },
    async debit(_accountId, credits, reference) {
      if (entries.some((m) => m.reference === reference)) return { ok: true, charged: 0 };
      if (credits > balance) return { ok: false, balance, requested: credits };
      balance -= credits;
      entries.push({ reference, credits: -credits });
      return { ok: true, charged: credits };
    },
    async adjustCallCost(_accountId, taskId, costMicroUsd) {
      adjustments.push({ taskId, costMicroUsd });
    },
    async refund(_accountId, credits, reference) {
      if (entries.some((m) => m.reference === reference)) return;
      balance += credits;
      entries.push({ reference, credits });
    },
  };
  return { deps, balance: () => balance, movements: entries, calls, adjustments, entries: loggedEntries, clock };
}

const pending = { status_code: 20000, tasks: [{ id: "tarefa-avaliacoes-1", status_code: 40602, status_message: "Task In Queue.", result: null }] };
const posted = (id: string) => ({ status_code: 20000, cost: 0.0225, tasks: [{ id, status_code: 20100, status_message: "Task Created.", cost: 0.0225 }] });

describe("engine prices", () => {
  it("follow PRICES-CREDITOS: reviews 2 per 100, posts 5, categories 5, hotel 3", () => {
    assert.equal(engineCost("avaliacoes", { ...PLACE, limit: 1000 }), 20);
    assert.equal(engineCost("avaliacoes", { ...PLACE, limit: 300 }), 6);
    assert.equal(engineCost("avaliacoes", PLACE), 20);
    assert.equal(engineCost("postagens", PLACE), quote("posts"));
    assert.equal(engineCost("categorias-palavra", KEYWORD), quote("categoriasPalavra"));
    assert.equal(engineCost("categorias-perfil", PLACE), 5);
    assert.equal(engineCost("hotel", HOTEL), 3);
    assert.equal(quote("hotelAvaliacoes"), 3);
  });
  it("the cache key is by place and parameters, not by name", () => {
    assert.equal(targetKey("avaliacoes", PLACE), targetKey("avaliacoes", { ...PLACE, name: "Outro nome" }));
    assert.notEqual(targetKey("avaliacoes", { ...PLACE, limit: 300 }), targetKey("avaliacoes", { ...PLACE, limit: 1000 }));
    assert.notEqual(targetKey("categorias-palavra", KEYWORD), targetKey("categorias-palavra", { ...KEYWORD, keyword: "veterinario" }));
  });
});

describe("billing flow", () => {
  it("does not debit or call the API without confirming the exact cost", async () => {
    const m = world(50, { "serp/google/maps": fx("maps") });
    const r = await start({ accountId: "a1", motor: "categorias-palavra", alvo: KEYWORD, chave: "k1", confirmedCost: 4 }, m.deps);
    assert.equal(r.ok, false);
    assert.equal(r.ok ? null : r.code, "confirmar");
    assert.equal(m.balance(), 50);
    assert.deepEqual(m.calls, []);
  });

  it("live engine: debits once, runs, stores the result; a retry with the same key does not charge again", async () => {
    const m = world(50, { "serp/google/maps": fx("maps") });
    const a = await start({ accountId: "a1", motor: "categorias-palavra", alvo: KEYWORD, chave: "k1", confirmedCost: 5 }, m.deps);
    assert.ok(a.ok && a.registro.status === "pronta");
    assert.equal(m.balance(), 45);
    const b = await start({ accountId: "a1", motor: "categorias-palavra", alvo: KEYWORD, chave: "k1", confirmedCost: 5 }, m.deps);
    assert.ok(b.ok && b.registro.id === (a.ok ? a.registro.id : ""));
    assert.equal(m.balance(), 45);
    assert.equal(m.calls.length, 1);
    assert.equal(a.ok ? a.registro.costMicroUsd : 0, 2000);
  });

  it("cache: the same place in the period does not pay again, not even with another key; after the period it pays", async () => {
    const m = world(50, { "serp/google/maps": fx("maps") });
    await start({ accountId: "a1", motor: "categorias-palavra", alvo: KEYWORD, chave: "k1", confirmedCost: 5 }, m.deps);
    const c = await start({ accountId: "a1", motor: "categorias-palavra", alvo: KEYWORD, chave: "k2", confirmedCost: 5 }, m.deps);
    assert.ok(c.ok && c.doCache && c.charged === 0);
    assert.equal(m.balance(), 45);
    m.clock.now = new Date(m.clock.now.getTime() + (CACHE_TTL_DAYS + 1) * 86_400_000);
    const d = await start({ accountId: "a1", motor: "categorias-palavra", alvo: KEYWORD, chave: "k3", confirmedCost: 5 }, m.deps);
    assert.ok(d.ok && !d.doCache);
    assert.equal(m.balance(), 40);
  });

  it("insufficient balance: does not call the API", async () => {
    const m = world(3, { "serp/google/maps": fx("maps") });
    const r = await start({ accountId: "a1", motor: "categorias-palavra", alvo: KEYWORD, chave: "k1", confirmedCost: 5 }, m.deps);
    assert.equal(r.ok ? null : r.code, "saldo");
    assert.deepEqual(m.calls, []);
  });

  it("an API failure refunds the credits only once", async () => {
    const m = world(50, { "serp/google/maps": "erro" });
    const r = await start({ accountId: "a1", motor: "categorias-palavra", alvo: KEYWORD, chave: "k1", confirmedCost: 5 }, m.deps);
    assert.ok(r.ok && r.registro.status === "falhou");
    assert.equal(m.balance(), 50);
    await start({ accountId: "a1", motor: "categorias-palavra", alvo: KEYWORD, chave: "k1", confirmedCost: 5 }, m.deps);
    assert.equal(m.balance(), 50);
    assert.equal(m.movements.filter((x) => x.credits > 0).length, 1);
  });

  it("task engine (reviews): posts, waits in the queue and finishes on polling", async () => {
    let ready = false;
    const m = world(50, {
      "reviews/task_post": posted("tarefa-avaliacoes-1"),
      "reviews/task_get": () => (ready ? fx("reviews") : pending),
    });
    const r = await start({ accountId: "a1", motor: "avaliacoes", alvo: { ...PLACE, limit: 300 }, chave: "k1", confirmedCost: 6 }, m.deps);
    assert.ok(r.ok && r.registro.status === "rodando");
    assert.equal(m.balance(), 44);
    const id = r.ok ? r.registro.id : "";
    assert.equal((await advance("a1", id, m.deps))?.status, "rodando");
    ready = true;
    const end = await advance("a1", id, m.deps);
    assert.equal(end?.status, "pronta");
    assert.equal((end?.result as { coletadas: number }).coletadas, 30);
    assert.equal(await advance("outra-conta", id, m.deps), null);
  });

  it("an analysis that stopped before the provider took the job ends after the time limit, with the credits back", async () => {
    const w = world(100, {});
    w.deps.call = () => new Promise(() => {});
    void start({ accountId: "c", motor: "avaliacoes", alvo: PLACE, chave: "stopped", confirmedCost: engineCost("avaliacoes", PLACE) }, w.deps);
    await new Promise((resolve) => setImmediate(resolve));
    const [{ id }] = w.entries;
    assert.equal((await advance("c", id, w.deps))?.status, "rodando");
    w.clock.now = new Date(w.clock.now.getTime() + 3 * 3_600_000 + 1);
    assert.equal((await advance("c", id, w.deps))?.status, "falhou");
    assert.equal(w.balance(), 100);
  });

  it("a task that comes back with an error refunds the credits", async () => {
    const m = world(50, {
      "my_business_updates/task_post": posted("tarefa-postagens-1"),
      "my_business_updates/task_get": { status_code: 20000, tasks: [{ id: "tarefa-postagens-1", status_code: 50000, status_message: "Internal Error.", result: null }] },
    });
    const r = await start({ accountId: "a1", motor: "postagens", alvo: PLACE, chave: "k1", confirmedCost: 5 }, m.deps);
    const end = await advance("a1", r.ok ? r.registro.id : "", m.deps);
    assert.equal(end?.status, "falhou");
    assert.equal(m.balance(), 50);
  });

  it("a profile without posts or reviews (40102) is an answer, not a failure: finishes empty and keeps the charge", async () => {
    for (const [engine, base, cost] of [["postagens", "my_business_updates", 5], ["avaliacoes", "reviews", 2]] as const) {
      const m = world(50, {
        [`${base}/task_post`]: posted(`t-${engine}`),
        [`${base}/task_get`]: { status_code: 20000, tasks: [{ id: `t-${engine}`, status_code: 40102, status_message: "No Search Results.", result: [{ items_count: 0, items: null }] }] },
      });
      const target = engine === "avaliacoes" ? ({ ...PLACE, limit: 100 } as Target) : PLACE;
      const r = await start({ accountId: "a1", motor: engine, alvo: target, chave: "k1", confirmedCost: cost }, m.deps);
      const end = await advance("a1", r.ok ? r.registro.id : "", m.deps);
      assert.equal(end?.status, "pronta", engine);
      assert.equal((end?.result as { total?: number; coletadas?: number }).coletadas ?? (end?.result as { total: number }).total, 0, engine);
      assert.equal(m.balance(), 50 - cost, engine);
    }
  });

  it("hotel: fetches the identifier and reads the aspect ratings in two live calls", async () => {
    const m = world(10, { "hotel_searches": fx("hotel-search"), "hotel_info": fx("hotel-info") });
    const r = await start({ accountId: "a1", motor: "hotel", alvo: HOTEL, chave: "k1", confirmedCost: 3 }, m.deps);
    assert.ok(r.ok && r.registro.status === "pronta");
    assert.equal(m.calls.length, 2);
    assert.equal(r.ok ? r.registro.costMicroUsd : 0, 8000);
    const h = (r.ok ? r.registro.result : null) as ReturnType<typeof readHotel>;
    assert.ok(h && h.aspects.length > 0 && h.nota !== null);
  });

  it("categories against competitors: reads the profile and compares with Maps in the primary category", async () => {
    const m = world(10, { "my_business_info": fx("info"), "serp/google/maps": fx("maps") });
    const r = await start({ accountId: "a1", motor: "categorias-perfil", alvo: PLACE, chave: "k1", confirmedCost: 5 }, m.deps);
    assert.ok(r.ok && r.registro.status === "pronta");
    const c = (r.ok ? r.registro.result : null) as ReturnType<typeof aggregateCategories>;
    assert.equal(c.perfil?.principal, "Pet store");
    assert.ok(c.faltam.includes("Pet groomer"));
    assert.ok(!c.faltam.includes("Pet store"));
  });

  it("rejects an incomplete target before charging", async () => {
    const m = world(50, {});
    const withoutCoord = readTarget({ mode: "keyword", q: "pet shop" }) as Target;
    const r = await start({ accountId: "a1", motor: "categorias-palavra", alvo: withoutCoord, chave: "k1", confirmedCost: 5 }, m.deps);
    assert.equal(r.ok ? null : r.code, "alvo");
    assert.equal(m.balance(), 50);
  });
});

describe("analyses", () => {
  it("reviews: 9 readings from the items, without the reviewer's name", () => {
    const a = analyzeReviews(fx("reviews").tasks[0].result[0]);
    assert.equal(a.coletadas, 30);
    assert.equal(a.total, 312);
    assert.equal(Object.values(a.porEstrela).reduce((x, y) => x + y, 0), 30);
    assert.ok(a.porMes.length >= 4);
    assert.equal(a.respondidas, 20);
    assert.equal(a.tempoRespostaDias, 2);
    assert.ok(a.comTexto > 0 && a.localGuides > 0 && a.comFotos > 0);
    assert.ok(a.termos.length > 0);
    assert.equal(JSON.stringify(a).includes("Reviewer"), false);
  });
  it("posts: per month, button kinds and days without posting", () => {
    const p = analyzePosts(fx("posts").tasks[0].result[0], new Date("2026-11-30T00:00:00Z"));
    assert.equal(p.total, 12);
    assert.ok(p.ctas.some((c) => c.tipo === "Learn more"));
    assert.ok(p.ctas.some((c) => c.tipo === "none"));
    assert.equal(p.withImage, 6);
    assert.ok(p.diasSemPostar >= 0);
  });
  it("categories by keyword: counts primary and extra", () => {
    const c = aggregateCategories(fx("maps").tasks[0].result[0].items, null, "pet shop");
    const store = c.counts.find((x) => x.categoria === "Pet store");
    assert.equal(c.total, 20);
    assert.equal(store?.principal, 12);
    assert.ok((store?.adicional ?? 0) > 0);
    assert.deepEqual(c.faltam, []);
  });
});

describe("Maps link as target", () => {
  const link =
    "https://www.google.com/maps/place/Pet+Shop+do+Lago/@-25.5375463,-54.5768151,17z/data=!3m1!4b1!4m6!3m5!1s0x94f690f8b4c1d2e3:0x9b54a1c2d3e4f501!8m2!3d-25.5375463!4d-54.5768151!16s";

  it("reads name, pin, feature ID and CID from a pasted Maps place link", () => {
    const target = readTarget({ link });
    assert.ok(target);
    assert.equal(target.name, "Pet Shop do Lago");
    assert.equal(target.latitude, -25.5375463);
    assert.equal(target.longitude, -54.5768151);
    assert.equal(target.featureId, "0x94f690f8b4c1d2e3:0x9b54a1c2d3e4f501");
    assert.equal(target.cid, BigInt("0x9b54a1c2d3e4f501").toString());
  });

  it("explicit params win over the link, and a keyword plus link gives a map center", () => {
    const target = readTarget({ link: "https://www.google.com/maps/@-25.5163,-54.5854,14z", q: "pet shop", mode: "keyword" });
    assert.ok(target);
    assert.equal(target.keyword, "pet shop");
    assert.equal(target.latitude, -25.5163);
    assert.equal(target.cid, null);
    assert.equal(readTarget({ link, cid: "123456" })?.cid, "123456");
  });

  it("ignores links that are not Google Maps and round-trips the target into params", () => {
    assert.equal(readTarget({ link: "https://evil.example/maps/place/X/@1,2,3z" }), null);
    const target = readTarget({ link, limit: "300" });
    assert.ok(target);
    assert.deepEqual(readTarget(targetParams(target)), target);
  });
});

describe("engine screens", () => {
  const read = (p: string) => readFileSync(new URL(`../../app/app/${p}`, import.meta.url), "utf8");
  it("reviews and hotel run the real engine, without the Coming soon badge", () => {
    for (const p of ["reviews/analyze/page.tsx"]) {
      const source = read(p);
      assert.match(source, /<EngineScreen/, p);
      assert.doesNotMatch(source, /EmBreve/, p);
    }
    assert.match(read("reviews/analyze/page.tsx"), /"hotel" : "avaliacoes"/);
  });
  it("the posts analysis runs the real engine from its own screen", () => {
    assert.match(read("posts/analyze/page.tsx"), /<PostAnalysisScreen/);
    const screen = readFileSync(new URL("../post-analysis/screen.tsx", import.meta.url), "utf8");
    assert.match(screen, /const ENGINE = "postagens"/);
    assert.match(screen, /<EnginePanel engine=\{ENGINE\}/);
  });
  it("the panel only calls the paid action from the confirm button", () => {
    const panel = readFileSync(new URL("./engine-panel.tsx", import.meta.url), "utf8");
    assert.equal(panel.match(/startEngine\(/g)?.length, 1);
    assert.match(panel, /const confirm = \(key: string\)/);
    assert.match(panel, /onClick=\{\(\) => confirm\(phase\.key\)\}/);
  });
});

describe("target label", () => {
  it("a place from a pasted link does not claim to come from the extension", () => {
    assert.equal(cameFromLink({ link: "https://www.google.com/maps/place/X/@-25.5,-54.5,17z" }), true);
    assert.equal(cameFromLink({ cid: "123456", lat: "1", lng: "2" }), false);
    assert.equal(cameFromLink({ link: "https://evil.example/maps/place/X/@1,2,3z" }), false);
  });
  it("the screens pass the origin to the target block", () => {
    const read = (p: string) => readFileSync(new URL(`../../app/app/${p}`, import.meta.url), "utf8");
    for (const p of ["reviews/analyze/page.tsx", "review-card/page.tsx"]) assert.match(read(p), /cameFromLink\(sp\)/, p);
  });
});

describe("real cost of posts (my_business_updates)", () => {
  it("follows the table: US$ 0.0015 per task + US$ 0.00075 per block of 10 returned, minimum 1 block", () => {
    assert.equal(livePostsCostMicro(0), 2250);
    assert.equal(livePostsCostMicro(4), 2250);
    assert.equal(livePostsCostMicro(10), 2250);
    assert.equal(livePostsCostMicro(25), 3750);
    assert.equal(livePostsCostMicro(40), 4500);
  });

  it("task_post reserves US$ 0.0045 (depth 40); finishing with 4 posts the cost becomes US$ 0.00225 in the analysis and in ChamadaProvedor", async () => {
    const m = world(50, { "my_business_updates/task_post": fx("posts-post-real"), "my_business_updates/task_get": fx("posts-get-real") });
    const r = await start({ accountId: "a1", motor: "postagens", alvo: PLACE, chave: "k1", confirmedCost: 5 }, m.deps);
    assert.ok(r.ok);
    assert.equal(r.registro.costMicroUsd, 4500);
    const end = await advance("a1", r.registro.id, m.deps);
    assert.equal(end?.status, "pronta");
    assert.equal((end?.result as { total: number }).total, 4);
    assert.equal(end?.costMicroUsd, 2250);
    assert.deepEqual(m.adjustments, [{ taskId: "00000000-0000-0000-0000-0000000000a1", costMicroUsd: 2250 }]);
    assert.equal(m.balance(), 45);
  });

  it("a profile without posts (real 40102) also costs 1 block: US$ 0.00225", async () => {
    const m = world(50, { "my_business_updates/task_post": fx("posts-post-real"), "my_business_updates/task_get": fx("posts-get-empty-real") });
    const r = await start({ accountId: "a1", motor: "postagens", alvo: PLACE, chave: "k1", confirmedCost: 5 }, m.deps);
    const end = await advance("a1", r.ok ? r.registro.id : "", m.deps);
    assert.equal(end?.status, "pronta");
    assert.equal(end?.costMicroUsd, 2250);
    assert.deepEqual(m.adjustments, [{ taskId: "00000000-0000-0000-0000-0000000000a1", costMicroUsd: 2250 }]);
  });

  it("reviews keep the task_post cost (the real one matched the proof: depth 100 = US$ 0.0075)", async () => {
    const m = world(50, { "reviews/task_post": { ...posted("t-av"), cost: 0.0075 }, "reviews/task_get": () => ({ status_code: 20000, tasks: [{ id: "t-av", status_code: 20000, result: [fx("reviews")] }] }) });
    const r = await start({ accountId: "a1", motor: "avaliacoes", alvo: { ...PLACE, limit: 100 } as Target, chave: "k1", confirmedCost: 2 }, m.deps);
    const end = await advance("a1", r.ok ? r.registro.id : "", m.deps);
    assert.equal(end?.status, "pronta");
    assert.equal(end?.costMicroUsd, 7500);
    assert.deepEqual(m.adjustments, []);
  });
});
