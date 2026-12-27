import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { quote } from "@/features/gbp/prices";

import { analyzeDomain, analysisCost, type StoredAnalysis, type AnalysisDeps } from "./analyze";
import {
  apiDate,
  DOMAIN_ENDPOINTS,
  readBacklinksList,
  readPages,
  readBacklinksSummary,
  readOverview,
  normalizeDomain,
  backlinksRequests,
  overviewRequests,
  NO_SIGNATURE_STATUS,
  type DomainRequest,
} from "./read";

const task = (result: unknown[], status = 20000) => ({ status_code: 20000, cost: 0.0101, tasks: [{ id: "t1", status_code: status, cost: 0.0101, result }] });

const OVERVIEW = task([
  {
    target: "exemplo.com.br",
    total_count: 1,
    items: [
      {
        metrics: {
          organic: { pos_1: 12, pos_2_3: 30, pos_4_10: 58, pos_11_20: 80, etv: 1234.56, count: 410, estimated_paid_traffic_cost: 987.4, is_new: 15, is_up: 20, is_down: 9, is_lost: 6 },
          paid: { count: 3, etv: 10 },
        },
      },
    ],
  },
]);
const PAGES = task([
  {
    items: [
      { page_address: "https://exemplo.com.br/", metrics: { organic: { etv: 800.2, count: 120, pos_1: 5, pos_2_3: 7 } } },
      { page_address: "https://exemplo.com.br/servicos?x=1", metrics: { organic: { etv: 200, count: 40, pos_1: 0, pos_2_3: 2 } } },
      { page_address: "javascript:alert(1)", metrics: { organic: { etv: 9, count: 1 } } },
    ],
  },
]);
const SUMMARY = task([
  { target: "exemplo.com.br", first_seen: "2019-03-08 11:34:12 +00:00", rank: 38.6, backlinks: 5400, backlinks_spam_score: 4, broken_backlinks: 12, referring_domains: 210, referring_domains_nofollow: 31 },
]);
const LIST = task([
  {
    items: [
      { domain_from: "jornal.com.br", url_from: "https://jornal.com.br/materia", url_to: "https://exemplo.com.br/", anchor: "Exemplo", dofollow: true, domain_from_rank: 71, first_seen: "2023-01-02 00:00:00 +00:00", backlink_spam_score: 1 },
      { domain_from: "blog.net", url_from: "https://blog.net/p", url_to: "https://exemplo.com.br/x", anchor: "", dofollow: false, domain_from_rank: 12, first_seen: null },
      { domain_from: "", url_from: "https://x.com", url_to: "https://exemplo.com.br/" },
    ],
  },
]);

describe("domain: reading", () => {
  it("normalizes what the person types", () => {
    assert.equal(normalizeDomain("https://www.Exemplo.com.br/loja?x=1"), "exemplo.com.br");
    assert.equal(normalizeDomain("  exemplo.com.py "), "exemplo.com.py");
    assert.equal(normalizeDomain("sub.exemplo.com"), "sub.exemplo.com");
    assert.equal(normalizeDomain("café.com.br"), "xn--caf-dma.com.br");
    for (const bad of ["", "localhost", "exemplo", "192.168.0.1", "http://[::1]/", "a b.com", "exemplo.c", 42, null, "x".repeat(400)]) {
      assert.equal(normalizeDomain(bad), null, String(bad));
    }
  });

  it("builds the requests with the country and the limits", () => {
    const v = overviewRequests("exemplo.com.br", "PY");
    assert.deepEqual(
      v.map((p) => p.endpoint),
      [DOMAIN_ENDPOINTS.visao, DOMAIN_ENDPOINTS.paginas],
    );
    assert.deepEqual((v[0]!.corpo as unknown[])[0], { target: "exemplo.com.br", location_code: 2600, language_code: "es" });
    assert.equal(((v[1]!.corpo as unknown[])[0] as { limit: number }).limit, 10);
    const b = backlinksRequests("exemplo.com.br");
    assert.deepEqual(
      b.map((p) => p.endpoint),
      [DOMAIN_ENDPOINTS.resumo, DOMAIN_ENDPOINTS.lista],
    );
    assert.equal(((b[1]!.corpo as unknown[])[0] as { mode: string }).mode, "one_per_domain");
    assert.equal(((b[0]!.corpo as unknown[])[0] as { rank_scale: string }).rank_scale, "one_hundred");
  });

  it("reads the organic overview", () => {
    assert.deepEqual(readOverview(OVERVIEW), { traffic: 1235, keywords: 410, top3: 42, top10: 100, usdValue: 987, newKeywords: 15, lostKeywords: 6, paidKeywords: 3 });
    assert.deepEqual(readOverview(task([{ items: null, total_count: 0 }])), { traffic: 0, keywords: 0, top3: 0, top10: 0, usdValue: 0, newKeywords: 0, lostKeywords: 0, paidKeywords: 0 });
    assert.equal(readOverview({ tasks: [{ status_code: 40501, result: null }] }), null);
    assert.equal(readOverview(null), null);
  });

  it("reads the pages and ignores URLs that are not http", () => {
    const p = readPages(PAGES);
    assert.deepEqual(p, [
      { url: "https://exemplo.com.br/", traffic: 800, keywords: 120, top3: 12 },
      { url: "https://exemplo.com.br/servicos?x=1", traffic: 200, keywords: 40, top3: 2 },
    ]);
    assert.deepEqual(readPages(null), []);
  });

  it("reads the summary and the backlinks list", () => {
    assert.deepEqual(readBacklinksSummary(SUMMARY), { authority: 39, backlinks: 5400, domains: 210, nofollowDomains: 31, broken: 12, spam: 4, since: "2019-03-08 11:34:12 +00:00" });
    const l = readBacklinksList(LIST);
    assert.equal(l.length, 2);
    assert.deepEqual(l[0], { domain: "jornal.com.br", url: "https://jornal.com.br/materia", target: "https://exemplo.com.br/", anchor: "Exemplo", dofollow: true, strength: 71, firstSeen: "2023-01-02 00:00:00 +00:00", spam: 1 });
    assert.equal(l[1]!.dofollow, false);
    assert.equal(l[1]!.strength, 12);
  });

  it("reads the API date", () => {
    assert.equal(apiDate("2019-03-08 11:34:12 +00:00")?.toISOString(), "2019-03-08T11:34:12.000Z");
    assert.equal(apiDate("não"), null);
    assert.equal(apiDate(null), null);
  });
});

type Resp = { ok: boolean; corpo: unknown; costMicroUsd: number; erro: string | null };
const ok = (body: unknown, cost = 10_000): Resp => ({ ok: true, corpo: body, costMicroUsd: cost, erro: null });
const ANSWERS: Record<DomainRequest["part"], Resp> = { visao: ok(OVERVIEW), paginas: ok(PAGES), resumo: ok(SUMMARY, 20_000), lista: ok(LIST, 21_500) };
const NO_SIGNATURE = { status_code: 20000, tasks: [{ status_code: NO_SIGNATURE_STATUS, status_message: "Access denied.", result: null }] };

function deps(responses: Partial<Record<DomainRequest["part"], Resp | Error>> = {}, over: Partial<AnalysisDeps> = {}) {
  const log = { debits: [] as Array<[string, string]>, refunds: [] as Array<[string, number, string]>, storedItems: [] as StoredAnalysis[], calls: [] as string[] };
  const d: AnalysisDeps = {
    agora: () => new Date("2026-12-13T12:00:00Z"),
    credentials: () => true,
    chamar: async (p) => {
      log.calls.push(p.part);
      const r = p.part in responses ? responses[p.part]! : ANSWERS[p.part];
      if (r instanceof Error) throw r;
      return r;
    },
    alreadyStored: async () => false,
    debitar: async (_c, item, ref) => {
      log.debits.push([item, ref]);
      return { ok: true, charged: quote(item) };
    },
    refund: async (_c, item, credits, ref) => {
      log.refunds.push([item, credits, ref]);
    },
    gravar: async (a) => {
      log.storedItems.push(a);
    },
    ...over,
  };
  return { d, log };
}

const INPUT = { accountId: "conta1", perfilId: "perfil1", dominio: "https://www.exemplo.com.br/", pais: "BR" as const, chave: "chave-de-teste-123" };

describe("domain: analyzeDomain", () => {
  it("charges both parts, calls the four APIs and stores everything", async () => {
    const { d, log } = deps();
    const r = await analyzeDomain(INPUT, d);
    assert.deepEqual(r, { ok: true, domain: "exemplo.com.br", overview: true, backlinks: true, withoutSignature: false, charged: analysisCost(), repeated: false });
    assert.deepEqual(log.debits, [
      ["dominioVisao", "dominio:chave-de-teste-123:visao"],
      ["dominioBacklinks", "dominio:chave-de-teste-123:backlinks"],
    ]);
    assert.deepEqual([...log.calls].sort(), ["lista", "paginas", "resumo", "visao"]);
    const g = log.storedItems[0]!;
    assert.equal(g.domain, "exemplo.com.br");
    assert.equal(g.costMicroUsd, 61_500);
    assert.equal(g.credits, analysisCost());
    assert.equal(g.overview?.pages.length, 2);
    assert.equal(g.backlinks?.items.length, 2);
    assert.equal(log.refunds.length, 0);
  });

  it("without the backlinks subscription: stores the overview and refunds the backlinks credits", async () => {
    const { d, log } = deps({ resumo: ok(NO_SIGNATURE, 0), lista: ok(NO_SIGNATURE, 0) });
    const r = await analyzeDomain(INPUT, d);
    assert.deepEqual(r, { ok: true, domain: "exemplo.com.br", overview: true, backlinks: false, withoutSignature: true, charged: quote("dominioVisao"), repeated: false });
    assert.deepEqual(log.refunds, [["dominioBacklinks", quote("dominioBacklinks"), "reembolso:dominio:chave-de-teste-123:backlinks"]]);
    assert.equal(log.storedItems[0]?.backlinks, null);
    assert.equal(log.storedItems[0]?.withoutSignature, true);
    assert.equal(log.storedItems[0]?.credits, quote("dominioVisao"));
  });

  it("a failing list does not break the backlinks; failing pages do not break the overview", async () => {
    const { d, log } = deps({ lista: new Error("rede"), paginas: { ok: false, corpo: null, costMicroUsd: 0, erro: "HTTP 500" } });
    const r = await analyzeDomain(INPUT, d);
    assert.equal(r.ok && r.overview && r.backlinks, true);
    assert.deepEqual(log.storedItems[0]?.overview?.pages, []);
    assert.deepEqual(log.storedItems[0]?.backlinks?.items, []);
    assert.equal(log.refunds.length, 0);
  });

  it("a failing overview refunds only its part", async () => {
    const { d, log } = deps({ visao: ok({ tasks: [{ status_code: 40501, result: null }] }, 0) });
    const r = await analyzeDomain(INPUT, d);
    assert.equal(r.ok && !r.overview && r.backlinks, true);
    assert.deepEqual(log.refunds, [["dominioVisao", quote("dominioVisao"), "reembolso:dominio:chave-de-teste-123:visao"]]);
  });

  it("both parts failing refunds everything and stores nothing", async () => {
    const failure = { ok: false, corpo: null, costMicroUsd: 0, erro: "HTTP 500" };
    const { d, log } = deps({ visao: failure, resumo: failure });
    assert.deepEqual(await analyzeDomain(INPUT, d), { ok: false, codigo: "api" });
    assert.equal(log.refunds.length, 2);
    assert.equal(log.storedItems.length, 0);
    const sa = deps({ visao: failure, resumo: ok(NO_SIGNATURE, 0), lista: ok(NO_SIGNATURE, 0) });
    assert.deepEqual(await analyzeDomain(INPUT, sa.d), { ok: false, codigo: "sem_assinatura" });
  });

  it("a failed store refunds what was charged", async () => {
    const { d, log } = deps({}, { gravar: async () => Promise.reject(new Error("banco")) });
    assert.deepEqual(await analyzeDomain(INPUT, d), { ok: false, codigo: "api" });
    assert.deepEqual(
      log.refunds.map((r) => r[2]),
      ["reembolso-gravar:dominio:chave-de-teste-123:visao", "reembolso-gravar:dominio:chave-de-teste-123:backlinks"],
    );
  });

  it("double click, no key, bad domain or no balance: does not call the API", async () => {
    const repeated = deps({}, { alreadyStored: async () => true });
    const r = await analyzeDomain(INPUT, repeated.d);
    assert.equal(r.ok && r.repeated, true);
    assert.equal(repeated.log.debits.length, 0);

    const withoutKey = deps({}, { credentials: () => false });
    assert.deepEqual(await analyzeDomain(INPUT, withoutKey.d), { ok: false, codigo: "sem_acesso" });
    assert.equal(withoutKey.log.debits.length, 0);

    assert.deepEqual(await analyzeDomain({ ...INPUT, chave: "x" }, deps().d), { ok: false, codigo: "invalido" });
    assert.deepEqual(await analyzeDomain({ ...INPUT, dominio: "localhost" }, deps().d), { ok: false, codigo: "dominio" });

    const withoutBalance = deps({}, { debitar: async () => ({ ok: false, balance: 2 }) });
    assert.deepEqual(await analyzeDomain(INPUT, withoutBalance.d), { ok: false, codigo: "saldo", balance: 2, cost: analysisCost() });
    assert.equal(withoutBalance.log.calls.length, 0);
  });

  it("balance for the overview but not for the backlinks: refunds the overview and does not call the API", async () => {
    const { d, log } = deps(
      {},
      {
        debitar: async (_c, item, ref) => {
          log.debits.push([item, ref]);
          return item === "dominioVisao" ? { ok: true, charged: 7 } : { ok: false, balance: 1 };
        },
      },
    );
    assert.deepEqual(await analyzeDomain(INPUT, d), { ok: false, codigo: "saldo", balance: 8, cost: analysisCost() });
    assert.deepEqual(log.refunds, [["dominioVisao", 7, "reembolso:dominio:chave-de-teste-123:visao"]]);
    assert.equal(log.calls.length, 0);
  });

  it("the prices are 7 + 15 credits", () => {
    assert.equal(quote("dominioVisao"), 7);
    assert.equal(quote("dominioBacklinks"), 15);
    assert.equal(analysisCost(), 22);
  });
});

describe("domain: ledger races and failures", () => {
  it("the same key in two requests: the second neither charges nor calls the API", async () => {
    const { d, log } = deps({}, { debitar: async () => ({ ok: true, charged: 0 }) });
    const r = await analyzeDomain(INPUT, d);
    assert.equal(r.ok && r.repeated, true);
    assert.equal(log.calls.length, 0);
    assert.equal(log.storedItems.length, 0);
  });

  it("on a server that charges nothing, a first analysis still reads and stores the domain", async () => {
    const before = process.env.BILLING;
    process.env.BILLING = "off";
    try {
      const { d, log } = deps({}, { debitar: async () => ({ ok: true, charged: 0 }) });
      assert.deepEqual(await analyzeDomain(INPUT, d), { ok: true, domain: "exemplo.com.br", overview: true, backlinks: true, withoutSignature: false, charged: 0, repeated: false });
      assert.equal(log.storedItems.length, 1);
    } finally {
      if (before === undefined) delete process.env.BILLING;
      else process.env.BILLING = before;
    }
  });

  it("the second debit throws: refunds the first", async () => {
    const { d, log } = deps(
      {},
      {
        debitar: async (_c, item) => {
          if (item === "dominioBacklinks") throw new Error("timeout");
          return { ok: true, charged: 7 };
        },
      },
    );
    assert.deepEqual(await analyzeDomain(INPUT, d), { ok: false, codigo: "api" });
    assert.deepEqual(log.refunds, [["dominioVisao", 7, "reembolso:dominio:chave-de-teste-123:visao"]]);
    assert.equal(log.calls.length, 0);
  });

  it("a refund that throws does not stop the other", async () => {
    const failure = { ok: false, corpo: null, costMicroUsd: 0, erro: "HTTP 500" };
    const doneItems: string[] = [];
    const { d } = deps(
      { visao: failure, resumo: failure },
      {
        refund: async (_c, item) => {
          if (item === "dominioVisao") throw new Error("banco");
          doneItems.push(item);
        },
      },
    );
    assert.deepEqual(await analyzeDomain(INPUT, d), { ok: false, codigo: "api" });
    assert.deepEqual(doneItems, ["dominioBacklinks"]);
  });

  it("a missing part that cannot be given back now does not lose the part that came", async () => {
    const failure = { ok: false, corpo: null, costMicroUsd: 0, erro: "HTTP 500" };
    const { d, log } = deps({ resumo: failure }, { refund: async () => Promise.reject(new Error("banco")) });
    const r = await analyzeDomain(INPUT, d);
    assert.equal(r.ok && r.overview && !r.backlinks, true);
    assert.equal(log.storedItems[0]?.credits, quote("dominioVisao"));
  });

  it("a missing subscription in the general response code also counts", async () => {
    const overall = { status_code: NO_SIGNATURE_STATUS, status_message: "Access denied.", tasks: null };
    const { d } = deps({ resumo: { ok: false, corpo: overall, costMicroUsd: 0, erro: "HTTP 402" }, lista: { ok: false, corpo: overall, costMicroUsd: 0, erro: "HTTP 402" } });
    const r = await analyzeDomain(INPUT, d);
    assert.equal(r.ok && r.withoutSignature, true);
  });

  it("stores the primary profile", async () => {
    const { d, log } = deps();
    await analyzeDomain(INPUT, d);
    assert.equal(log.storedItems[0]?.profileId, "perfil1");
  });
});
