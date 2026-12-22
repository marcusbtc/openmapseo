import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { CURRENT_PRICE } from "@/features/gbp/prices";
import {
  urlPath,
  measurableDomain,
  band,
  readSerp,
  clearKeywords,
  MAX_KEYWORDS,
  buildRows,
  change,
  parseExtra,
  serpTask,
  DEPTH,
  summarize,
  suggestKeywords,
  type CachedReading,
} from "./read";
import { runCost, track, type TrackDeps, type StoredRow } from "./track";

const organic = (rank: number, domain: string, url = `https://${domain}/`) => ({ type: "organic", rank_group: rank, rank_absolute: rank + 2, domain, url, title: `Título ${domain}` });

const serp = (items: unknown[]) => ({ status_code: 20000, cost: 0.01, tasks: [{ status_code: 20000, result: [{ items }] }] });

const serpComSite = serp([
  { type: "paid", rank_group: 1, domain: "sorrisofeliz.com.br", url: "https://sorrisofeliz.com.br/anuncio" },
  organic(1, "www.doctoralia.com.br"),
  { type: "local_pack", rank_group: 1, domain: "sorrisofeliz.com.br" },
  organic(2, "odontoprime.com.br"),
  organic(3, "www.doctoralia.com.br", "https://www.doctoralia.com.br/outra"),
  organic(4, "blog.sorrisofeliz.com.br", "https://blog.sorrisofeliz.com.br/clareamento"),
  organic(5, "sorrisofeliz.com.br"),
]);

describe("organic SERP reading", () => {
  it("finds the rank among the organic results, ignores ads and maps, and accepts subdomains", () => {
    const l = readSerp(serpComSite, "sorrisofeliz.com.br");
    assert.deepEqual(l, {
      rank: 4,
      url: "https://blog.sorrisofeliz.com.br/clareamento",
      title: "Título blog.sorrisofeliz.com.br",
      ahead: [
        { domain: "doctoralia.com.br", rank: 1 },
        { domain: "odontoprime.com.br", rank: 2 },
      ],
    });
  });

  it("does not confuse a lookalike domain", () => {
    const l = readSerp(serp([organic(1, "naosorrisofeliz.com.br"), organic(2, "sorrisofeliz.com.br.evil.com")]), "sorrisofeliz.com.br");
    assert.equal(l?.rank, null);
  });

  it("without the site it is a reading with a null rank and the top three ahead", () => {
    const l = readSerp(serp([organic(1, "a.com"), organic(2, "b.com"), organic(3, "c.com"), organic(4, "d.com")]), "sorrisofeliz.com.br");
    assert.deepEqual(l, { rank: null, url: null, title: null, ahead: [{ domain: "a.com", rank: 1 }, { domain: "b.com", rank: 2 }, { domain: "c.com", rank: 3 }] });
  });

  it("a SERP without items is an empty reading; a body without a result is a failure", () => {
    assert.deepEqual(readSerp(serp([]), "x.com"), { rank: null, url: null, title: null, ahead: [] });
    assert.equal(readSerp({ tasks: [{ status_code: 40501, result: null }] }, "x.com"), null);
    assert.equal(readSerp(null, "x.com"), null);
  });

  it("the request reads the first DEPTH in the chosen country, language and device", () => {
    assert.deepEqual(serpTask("dentista curitiba", "BR", "mobile"), { keyword: "dentista curitiba", location_name: "Brazil", language_code: "pt", device: "mobile", depth: DEPTH });
    assert.equal(serpTask("x", "PY", "desktop").language_code, "es");
  });

  it("cleans the keywords: no empty ones, no repeats (accent and case), MAX_KEYWORDS at most", () => {
    assert.deepEqual(clearKeywords(["  Dentista  Curitiba ", "dentista curitiba", "", 3, "Clínica", "clinica"]), ["Dentista Curitiba", "Clínica"]);
    assert.equal(clearKeywords(Array.from({ length: 30 }, (_, i) => `palavra ${i}`)).length, MAX_KEYWORDS);
  });

  it("a site on a shared host is not measured; an own domain with a path is", () => {
    assert.equal(measurableDomain("https://facebook.com/padariadojoao"), null);
    assert.equal(measurableDomain("https://m.facebook.com/padariadojoao"), null);
    assert.equal(measurableDomain("linktr.ee/x"), null);
    assert.equal(measurableDomain("https://sites.google.com/view/x"), null);
    assert.equal(measurableDomain("https://www.sorrisofeliz.com.br/contato"), "sorrisofeliz.com.br");
    assert.equal(measurableDomain("https://notfacebook.com/"), "notfacebook.com");
    assert.equal(measurableDomain(null), null);
  });

  it("parseExtra only accepts the stored format", () => {
    assert.deepEqual(parseExtra({ title: "T", ahead: [{ domain: "a.com", rank: 1 }, { domain: "", rank: 2 }, { domain: "b.com", rank: -1 }] }), { title: "T", ahead: [{ domain: "a.com", rank: 1 }] });
    assert.deepEqual(parseExtra("lixo"), { title: null, ahead: [] });
  });
});

describe("history and summary", () => {
  const d = (day: number) => new Date(Date.UTC(2026, 11, day));
  const g = (keyword: string, day: number, rank: number | null, extra: Partial<CachedReading> = {}): CachedReading => ({
    keyword: keyword,
    country: "BR",
    dispositivo: "mobile",
    posicao: rank,
    url: rank ? "https://x.com/a" : null,
    title: null,
    frente: [],
    feitaEm: d(day),
    ...extra,
  });

  it("groups by keyword, country and device, newest first", () => {
    const rows = buildRows([g("dentista", 1, 12), g("Dentista", 8, 7), g("clareamento", 5, null), g("dentista", 3, null), g("dentista", 8, 30, { dispositivo: "desktop" })]);
    assert.equal(rows.length, 3);
    const phone = rows.find((l) => l.palavra === "Dentista")!;
    assert.equal(phone.atual.rank, 7);
    assert.equal(phone.anterior, null);
    assert.equal(phone.best, 7);
    assert.deepEqual(phone.history.map((p) => p.posicao), [12, null, 7]);
    assert.equal(rows[rows.length - 1].palavra, "clareamento");
    const single = rows.find((l) => l.dispositivo === "desktop")!;
    assert.equal(single.anterior, undefined);
  });

  it("change: rose, dropped, entered, left, same and no previous", () => {
    assert.deepEqual(change(3, 8), { tipo: "subiu", houses: 5 });
    assert.deepEqual(change(9, 4), { tipo: "caiu", houses: 5 });
    assert.deepEqual(change(20, null), { tipo: "entrou" });
    assert.deepEqual(change(null, 20), { tipo: "saiu" });
    assert.equal(change(4, 4), null);
    assert.equal(change(null, null), null);
    assert.equal(change(4, undefined), null);
  });

  it("summary: average only of those that show, top 3, top 10 and what moved", () => {
    const rows = buildRows([g("a", 1, 5), g("a", 2, 2), g("b", 2, 9), g("c", 1, 11), g("c", 2, null), g("d", 2, 15)]);
    assert.deepEqual(summarize(rows), { palavras: 4, media: 8.7, top3: 1, top10: 2, fora: 1, rose: 1, dropped: 1 });
    assert.equal(summarize([]).media, null);
  });

  it("color band and page path", () => {
    assert.deepEqual([1, 3, 4, 10, 11, 20, 21, null].map(band), ["r1", "r1", "r2", "r2", "r3", "r3", "r4", "r4"]);
    assert.equal(urlPath("https://x.com/servi%C3%A7os/limpeza?a=1"), "/serviços/limpeza");
    assert.equal(urlPath("https://x.com"), "/");
    assert.equal(urlPath("não é url"), null);
  });

  it("suggests keywords from the category and the city", () => {
    assert.deepEqual(suggestKeywords(["{categoria} em {cidade}", "{categoria} perto de mim"], "Dentista", "Curitiba"), ["dentista em Curitiba", "dentista perto de mim"]);
    assert.deepEqual(suggestKeywords(["{categoria} em {cidade}", "{categoria} perto de mim"], "Dentista", null), ["dentista perto de mim"]);
    assert.deepEqual(suggestKeywords(["{categoria}"], null, "X"), []);
    assert.deepEqual(suggestKeywords(["{category} in {city}", "best {category}"], "Dentist", "Austin"), ["dentist in Austin", "best dentist"]);
    assert.deepEqual(suggestKeywords(["{category} in {city}", "best {category}"], "Dentist", null), ["best dentist"]);
  });
});

describe("rank run: billing", () => {
  const profile = { id: "p1", site: "sorrisofeliz.com.br" };
  const key = "chave-teste-123";

  function deps(over: Partial<TrackDeps> = {}) {
    const events: string[] = [];
    const storedItems: StoredRow[] = [];
    const base: TrackDeps = {
      agora: () => new Date(Date.UTC(2026, 11, 13)),
      credentials: () => true,
      chamar: async () => ({ ok: true, corpo: serpComSite, costMicroUsd: 10_000, erro: null }),
      alreadyRan: async () => 0,
      debitar: async (_c, q, ref) => {
        events.push(`debitar ${q} ${ref}`);
        return { ok: true, charged: q * CURRENT_PRICE.posicaoOrganica };
      },
      refund: async (_c, n, ref) => {
        events.push(`reembolsar ${n} ${ref}`);
      },
      gravar: async (l) => {
        storedItems.push(...l);
      },
    };
    return { d: { ...base, ...over }, events, storedItems };
  }

  const input = (keywords: string[], cost = runCost(clearKeywords(keywords).length)) => ({
    accountId: "a1",
    perfil: profile,
    palavras: keywords,
    pais: "BR" as const,
    dispositivo: "mobile" as const,
    chave: key,
    confirmedCost: cost,
  });

  it("charges 3 credits per keyword, once, and stores the rank", async () => {
    assert.equal(CURRENT_PRICE.posicaoOrganica, 3);
    const { d, events, storedItems } = deps();
    const r = await track(input(["dentista", "clareamento"]), d);
    assert.deepEqual(r, { ok: true, feitas: 2, falharam: 0, achadas: 2, charged: 6, repetida: false });
    assert.deepEqual(events, ["debitar 2 posicao:p1:chave-teste-123"]);
    assert.equal(storedItems.length, 2);
    assert.equal(storedItems[0].leitura?.rank, 4);
    assert.equal(storedItems[0].creditos, 3);
    assert.equal(storedItems[0].dominio, "sorrisofeliz.com.br");
  });

  it("refunds the credit for the keywords that failed", async () => {
    let n = 0;
    const { d, events, storedItems } = deps({
      chamar: async () => (n++ === 0 ? { ok: false, corpo: null, costMicroUsd: 0, erro: "HTTP 500" } : { ok: true, corpo: serpComSite, costMicroUsd: 10_000, erro: null }),
    });
    const r = await track(input(["a", "b", "c"]), d);
    assert.deepEqual(r, { ok: true, feitas: 2, falharam: 1, achadas: 2, charged: 6, repetida: false });
    assert.deepEqual(events, ["debitar 3 posicao:p1:chave-teste-123", "reembolsar 3 reembolso:posicao:p1:chave-teste-123"]);
    assert.equal(storedItems.filter((l) => !l.ok)[0].creditos, 0);
  });

  it("with a discount, charges the discounted total and refunds what was debited even when the discount ends mid-run", async () => {
    const before = { percent: process.env.CREDIT_DISCOUNT_PERCENT, until: process.env.CREDIT_DISCOUNT_UNTIL };
    process.env.CREDIT_DISCOUNT_PERCENT = "50";
    process.env.CREDIT_DISCOUNT_UNTIL = "2999-12-31";
    try {
      assert.equal(runCost(3), 5);
      const { d, events, storedItems } = deps({
        debitar: async (_c, q, ref) => {
          events.push(`debitar ${q} ${ref}`);
          return { ok: true, charged: runCost(q) };
        },
        chamar: async () => {
          process.env.CREDIT_DISCOUNT_UNTIL = "2020-01-01";
          return { ok: false, corpo: null, costMicroUsd: 0, erro: "HTTP 500" };
        },
      });
      const r = await track(input(["a", "b", "c"]), d);
      assert.equal(runCost(3), 9);
      assert.deepEqual(r, { ok: false, codigo: "api" });
      assert.deepEqual(events, ["debitar 3 posicao:p1:chave-teste-123", "reembolsar 5 reembolso:posicao:p1:chave-teste-123"]);
      assert.deepEqual(storedItems.map((row) => row.creditos), [0, 0, 0]);
    } finally {
      if (before.percent === undefined) delete process.env.CREDIT_DISCOUNT_PERCENT;
      else process.env.CREDIT_DISCOUNT_PERCENT = before.percent;
      if (before.until === undefined) delete process.env.CREDIT_DISCOUNT_UNTIL;
      else process.env.CREDIT_DISCOUNT_UNTIL = before.until;
    }
  });

  it("with a discount, a partial failure refunds whole credits that add up with what is kept", async () => {
    const before = { percent: process.env.CREDIT_DISCOUNT_PERCENT, until: process.env.CREDIT_DISCOUNT_UNTIL };
    process.env.CREDIT_DISCOUNT_PERCENT = "50";
    process.env.CREDIT_DISCOUNT_UNTIL = "2999-12-31";
    try {
      let n = 0;
      const { d, events, storedItems } = deps({
        debitar: async (_c, q, ref) => {
          events.push(`debitar ${q} ${ref}`);
          return { ok: true, charged: runCost(q) };
        },
        chamar: async () => (n++ === 0 ? { ok: false, corpo: null, costMicroUsd: 0, erro: "HTTP 500" } : { ok: true, corpo: serpComSite, costMicroUsd: 10_000, erro: null }),
      });
      const r = await track(input(["a", "b", "c"]), d);
      assert.deepEqual(r, { ok: true, feitas: 2, falharam: 1, achadas: 2, charged: 3, repetida: false });
      assert.deepEqual(events, ["debitar 3 posicao:p1:chave-teste-123", "reembolsar 2 reembolso:posicao:p1:chave-teste-123"]);
      assert.deepEqual(storedItems.map((row) => row.creditos), [0, 2, 1]);
    } finally {
      if (before.percent === undefined) delete process.env.CREDIT_DISCOUNT_PERCENT;
      else process.env.CREDIT_DISCOUNT_PERCENT = before.percent;
      if (before.until === undefined) delete process.env.CREDIT_DISCOUNT_UNTIL;
      else process.env.CREDIT_DISCOUNT_UNTIL = before.until;
    }
  });

  it("a task with a DataForSEO error counts as a failure", async () => {
    const { d, events } = deps({ chamar: async () => ({ ok: true, corpo: { tasks: [{ status_code: 40501, result: null }] }, costMicroUsd: 0, erro: null }) });
    const r = await track(input(["a"]), d);
    assert.deepEqual(r, { ok: false, codigo: "api" });
    assert.deepEqual(events, ["debitar 1 posicao:p1:chave-teste-123", "reembolsar 3 reembolso:posicao:p1:chave-teste-123"]);
  });

  it("the same click does not charge twice", async () => {
    const { d, events } = deps({ alreadyRan: async () => 2 });
    const r = await track(input(["a", "b"]), d);
    assert.deepEqual(r, { ok: true, feitas: 2, falharam: 0, achadas: 0, charged: 0, repetida: true });
    assert.deepEqual(events, []);
  });

  it("on a server that charges nothing, a first check still reads and stores the ranks", async () => {
    const before = process.env.BILLING;
    process.env.BILLING = "off";
    try {
      const { d, storedItems } = deps({ debitar: async () => ({ ok: true, charged: 0 }) });
      assert.deepEqual(await track(input(["dentista", "clareamento"]), d), { ok: true, feitas: 2, falharam: 0, achadas: 2, charged: 0, repetida: false });
      assert.deepEqual(storedItems.map((row) => [row.leitura?.rank, row.creditos]), [[4, 0], [4, 0]]);
    } finally {
      if (before === undefined) delete process.env.BILLING;
      else process.env.BILLING = before;
    }
  });

  it("an already posted debit (another request with the same key) neither calls the API, stores nor refunds", async () => {
    let calls = 0;
    const { d, events, storedItems } = deps({
      debitar: async () => ({ ok: true, charged: 0 }),
      chamar: async () => {
        calls += 1;
        return { ok: true, corpo: serpComSite, costMicroUsd: 10_000, erro: null };
      },
    });
    assert.deepEqual(await track(input(["a", "b"]), d), { ok: true, feitas: 0, falharam: 0, achadas: 0, charged: 0, repetida: true });
    assert.equal(calls, 0);
    assert.deepEqual(events, []);
    assert.equal(storedItems.length, 0);
  });

  it("rejects an unconfirmed price, short balance, no credentials, a bad key and an empty list, without charging", async () => {
    const { d, events } = deps();
    assert.deepEqual(await track(input(["a", "b"], 3), d), { ok: false, codigo: "confirmar", custo: 6 });
    assert.deepEqual(await track({ ...input(["a"]), chave: "x" }, d), { ok: false, codigo: "invalido" });
    assert.deepEqual(await track(input(["", "  "], 0), d), { ok: false, codigo: "sem_palavras" });
    assert.deepEqual(events, []);
    const without = deps({ credentials: () => false });
    assert.deepEqual(await track(input(["a"]), without.d), { ok: false, codigo: "sem_acesso" });
    const poor = deps({ debitar: async () => ({ ok: false, saldo: 2 }) });
    assert.deepEqual(await track(input(["a"]), poor.d), { ok: false, codigo: "saldo", saldo: 2, custo: 3 });
  });

  it("if storing fails, refunds the rest of what was charged", async () => {
    const { d, events } = deps({
      gravar: async () => {
        throw new Error("banco");
      },
    });
    assert.deepEqual(await track(input(["a", "b"]), d), { ok: false, codigo: "api" });
    assert.deepEqual(events, ["debitar 2 posicao:p1:chave-teste-123", "reembolsar 6 reembolso-gravar:posicao:p1:chave-teste-123"]);
  });
});

describe("screen and links", () => {
  const read = (c: string) => readFileSync(new URL(`../../../${c}`, import.meta.url), "utf8");

  it("the server takes the site from the database, never from the browser request", () => {
    const action = read("src/features/organic-rank/actions.ts");
    assert.match(action, /requirePermission\("escrever"\);\s*await requirePrimaryClient\(\);/);
    assert.doesNotMatch(action, /request\??\.(site|dominio)/);
    const store = read("src/features/organic-rank/store.ts");
    assert.match(store, /spendCredits\(account, "posicaoOrganica", quantity, reference, \{ source: "real" \}\)/);
    assert.match(store, /if \(profile\.id !== request\.perfilId\) return \{ ok: false, codigo: "perfil_mudou" \}/);
  });

  it("the screen is in the menu, the open routes and the bug report", () => {
    assert.match(read("src/ui/app/sidebar.tsx"), /href: "\/app\/rankings"/);
    assert.match(read("src/features/admin/admin.ts"), /"\/app\/rankings"/);
    for (const loc of ["en", "pt-BR", "es"]) {
      const m = JSON.parse(read(`messages/${loc}.json`)) as { app: { nav: Record<string, string>; titles: Record<string, string>; rankings: Record<string, unknown> } };
      assert.ok(m.app.nav.rankings && m.app.titles.rankings && m.app.rankings.title, loc);
    }
  });

  it("the three languages have the same screen keys", () => {
    const keys = (o: unknown, p = ""): string[] =>
      o && typeof o === "object" ? Object.entries(o as Record<string, unknown>).flatMap(([k, v]) => keys(v, `${p}${k}.`)) : [p];
    const de = (loc: string) => keys((JSON.parse(read(`messages/${loc}.json`)) as { app: { rankings: unknown } }).app.rankings).sort();
    assert.deepEqual(de("en"), de("pt-BR"));
    assert.deepEqual(de("es"), de("pt-BR"));
  });
});
