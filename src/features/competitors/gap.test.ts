import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { competitorsWithSite, siteDomain, defaultLanguage, summarizeGap, readGapJson, readGapResult, localLabs, gapRequest, MAX_GAP_KEYWORDS, type GapReading, type GapKeyword } from "./gap";
import { searchGap, gapReference, type GapDeps } from "./gap-flow";
import { buildReading, type MapsPlace } from "./model";

function place(i: number, site: string | null): MapsPlace {
  return {
    placeId: `p${i}`,
    nome: `Lugar ${i}`,
    endereco: null,
    nota: 4.5,
    totalAvaliacoes: 10,
    site,
    telefone: null,
    linkMaps: null,
    categoria: "Barbearia",
    latitude: null,
    longitude: null,
  };
}

const PROFILE = { nome: "Barbearia do Zé", placeId: "voce", linkMaps: null, nota: 4.2, totalAvaliacoes: 30, site: "https://www.ze.com.br" };

const READING = buildReading({
  perfil: PROFILE,
  termo: "Barbearia",
  cidade: "São Paulo",
  fonte: "google",
  places: [
    place(1, "https://www.corte.com.br/agendar"),
    place(2, "https://instagram.com/barbearia2"),
    place(3, null),
    place(4, "corte.com.br"),
    place(5, "http://navalha.net"),
    place(6, "https://ze.com.br/"),
  ],
});

describe("gap: site domain", () => {
  it("strips protocol, www, path and uppercase", () => {
    assert.equal(siteDomain("https://www.Barbearia.com.br/contato?x=1"), "barbearia.com.br");
    assert.equal(siteDomain("barbearia.com.br"), "barbearia.com.br");
    assert.equal(siteDomain("  http://loja.exemplo.net.  "), "loja.exemplo.net");
    assert.equal(siteDomain("https://agenda.barbearia.com.br"), "agenda.barbearia.com.br");
  });
  it("rejects social networks, WhatsApp, Google pages, IPs and junk", () => {
    for (const s of [
      "https://instagram.com/ze",
      "https://www.facebook.com/ze",
      "https://wa.me/5511999",
      "https://api.whatsapp.com/send?phone=1",
      "https://ze.business.site",
      "https://barbearia.negocio.site",
      "https://wa.link/abc",
      "https://g.page/ze",
      "https://linktr.ee/ze",
      "http://192.168.0.1",
      "não tem",
      "",
      null,
    ]) {
      assert.equal(siteDomain(s), null, String(s));
    }
  });
});

describe("gap: competitors with a site", () => {
  it("one per domain, no platforms, not yours and in Maps order", () => {
    assert.deepEqual(
      competitorsWithSite(READING, "ze.com.br").map((c) => [c.placeId, c.dominio, c.posicao]),
      [
        ["p1", "corte.com.br", 1],
        ["p5", "navalha.net", 5],
      ],
    );
  });
});

describe("gap: DataForSEO request and response", () => {
  it("asks for what the competitor has and you do not, organic, by volume", () => {
    assert.equal(localLabs("br"), 2076);
    assert.equal(localLabs("ZZ"), null);
    assert.deepEqual(["BR", "us", "PY"].map(defaultLanguage), ["pt", "en", "es"]);
    const [body] = gapRequest({ concorrente: "corte.com.br", voce: "ze.com.br", local: 2076, idioma: "pt" }) as Array<Record<string, unknown>>;
    assert.equal(body!.target1, "corte.com.br");
    assert.equal(body!.target2, "ze.com.br");
    assert.equal(body!.intersections, false);
    assert.deepEqual(body!.item_types, ["organic"]);
    assert.equal(body!.limit, MAX_GAP_KEYWORDS);
  });

  it("reads keyword, volume, difficulty, rank and page; tolerates missing fields", () => {
    const r = readGapResult([
      {
        total_count: 412,
        items: [
          {
            keyword_data: { keyword: "barbearia perto de mim", keyword_info: { search_volume: 9900, cpc: 1.2 }, keyword_properties: { keyword_difficulty: 23 } },
            first_domain_serp_element: { type: "organic", rank_group: 4, url: "https://corte.com.br/" },
            second_domain_serp_element: null,
          },
          { keyword_data: { keyword: "corte  degradê", keyword_info: null }, first_domain_serp_element: { rank_group: "x" } },
          { keyword_data: { keyword: "Barbearia perto de mim" } },
          { junk: true },
        ],
      },
    ]);
    assert.equal(r.total, 412);
    assert.deepEqual(r.palavras, [
      { keyword: "barbearia perto de mim", volume: 9900, cpc: 1.2, difficulty: 23, rank: 4, url: "https://corte.com.br/" },
      { keyword: "corte degradê", volume: null, cpc: null, difficulty: null, rank: null, url: null },
    ] satisfies GapKeyword[]);
  });

  it("an empty or odd result becomes an empty list", () => {
    assert.deepEqual(readGapResult([]), { total: 0, palavras: [] });
    assert.deepEqual(readGapResult([{ total_count: 0, items: null }]), { total: 0, palavras: [] });
    assert.deepEqual(readGapResult(["x"]), { total: 0, palavras: [] });
  });
});

describe("gap: search now", () => {
  const KEYWORDS: GapKeyword[] = [{ keyword: "barbearia 24h", volume: 320, cpc: null, difficulty: 10, rank: 2, url: null }];
  const TARGET = { id: "perfil1", site: PROFILE.site };

  function deps(options: { saldo?: number; fail?: boolean; palavras?: GapKeyword[] | null; saved?: GapReading } = {}) {
    const calls = { search: [] as Array<[string, string]>, debitar: [] as string[], gravar: 0 };
    let balance = options.saldo ?? 100;
    const d: GapDeps = {
      preco: 5,
      pais: "BR",
      async saldo() {
        return balance;
      },
      async saved() {
        return options.saved ?? null;
      },
      async search(competitor, you) {
        calls.search.push([competitor, you]);
        if (options.fail) throw new Error("fora do ar");
        const keywords = options.palavras === undefined ? KEYWORDS : options.palavras;
        return keywords ? { total: keywords.length, palavras: keywords } : null;
      },
      async debitar(_account, reference) {
        calls.debitar.push(reference);
        if (balance < 5) return { ok: false, saldo: balance };
        balance -= 5;
        return { ok: true, charged: 5 };
      },
      async refund(_account, credits) {
        balance += credits;
      },
      async gravar() {
        calls.gravar++;
      },
    };
    return { d, calls };
  }

  const request = (extra: Partial<Parameters<typeof searchGap>[0]> = {}) => ({ accountId: "a", alvo: TARGET, concorrentes: READING, placeId: "p5", chave: "l1234567890", ...extra });

  it("uses the stored domain of the competitor and of the profile, charges once and stores", async () => {
    const { d, calls } = deps();
    const r = await searchGap(request(), d);
    assert.equal(r.ok, true);
    assert.equal(r.ok && r.leitura.competitorDomain, "navalha.net");
    assert.equal(r.ok && r.leitura.yourDomain, "ze.com.br");
    assert.equal(r.ok && r.charged, 5);
    assert.deepEqual(calls.search, [["navalha.net", "ze.com.br"]]);
    assert.deepEqual(calls.debitar, [gapReference("l1234567890")]);
    assert.equal(calls.gravar, 1);
    assert.ok(r.ok && readGapJson(JSON.stringify(r.leitura)), "a leitura volta do banco igual");
  });

  it("rejects a competitor outside the search, without its own site or with your domain", async () => {
    for (const placeId of ["p99", "p2", "p3", "p6"]) {
      const { d, calls } = deps();
      assert.deepEqual(await searchGap(request({ placeId }), d), { ok: false, codigo: "sem_concorrente" }, placeId);
      assert.equal(calls.search.length, 0);
    }
    const { d } = deps();
    assert.deepEqual(await searchGap(request({ concorrentes: null }), d), { ok: false, codigo: "sem_concorrente" });
  });

  it("no profile, no site or an odd key: stops before anything", async () => {
    const { d, calls } = deps();
    assert.deepEqual(await searchGap(request({ alvo: null }), d), { ok: false, codigo: "sem_perfil" });
    assert.deepEqual(await searchGap(request({ alvo: { id: "perfil1", site: "https://instagram.com/ze" } }), d), { ok: false, codigo: "sem_site" });
    assert.deepEqual(await searchGap(request({ chave: "x" }), d), { ok: false, codigo: "invalido" });
    assert.deepEqual(await searchGap(request({ placeId: "" }), d), { ok: false, codigo: "invalido" });
    assert.equal(calls.search.length, 0);
  });

  it("no balance: stops before searching", async () => {
    const { d, calls } = deps({ saldo: 4 });
    assert.deepEqual(await searchGap(request(), d), { ok: false, codigo: "saldo", saldo: 4, preco: 5 });
    assert.equal(calls.search.length, 0);
  });

  it("a search that fails, comes back empty or is not enabled does not charge", async () => {
    const cases: Array<[Parameters<typeof deps>[0], string]> = [
      [{ fail: true }, "busca"],
      [{ palavras: [] }, "vazio"],
      [{ palavras: null }, "indisponivel"],
    ];
    for (const [options, code] of cases) {
      const { d, calls } = deps(options);
      assert.deepEqual(await searchGap(request(), d), { ok: false, codigo: code });
      assert.deepEqual(calls.debitar, []);
      assert.equal(calls.gravar, 0);
    }
  });

  it("the same key again returns the stored reading without searching or charging", async () => {
    const saved: GapReading = { version: 1, yourDomain: "ze.com.br", competitorDomain: "navalha.net", competitorName: "Lugar 5", country: "BR", total: 1, keywords: KEYWORDS };
    const { d, calls } = deps({ saved });
    const r = await searchGap(request(), d);
    assert.equal(r.ok && r.repetida, true);
    assert.equal(calls.search.length, 0);
    assert.deepEqual(calls.debitar, []);
    const after = await searchGap(request({ concorrentes: null, alvo: { id: "perfil1", site: null } }), d);
    assert.equal(after.ok && after.repetida, true, "a chave paga vale mesmo se a lista ou o site mudaram");
  });
});

describe("gap: chart summary", () => {
  const p = (keyword: string, volume: number | null, difficulty: number | null, rank: number | null): GapKeyword => ({ keyword: keyword, volume, cpc: null, difficulty: difficulty, rank: rank, url: null });
  it("sums searches, splits difficulty and rank bands and sorts the largest", () => {
    const r = summarizeGap([p("a", 100, 10, 1), p("b", 900, 45, 5), p("c", null, null, null), p("d", 300, 29, 15), p("e", 50, 80, 40)], 3);
    assert.equal(r.buscas, 1350);
    assert.equal(r.easy, 2);
    assert.equal(r.easySearches, 400);
    assert.deepEqual(r.dificuldade, { facil: 2, media: 1, dificil: 1, semDado: 1 });
    assert.deepEqual(r.posicoes, { top3: 1, top10: 1, top20: 1, depois: 1 });
    assert.deepEqual(r.largestItems.map((x) => x.keyword), ["b", "d", "a"]);
    assert.equal(r.highestVolume, 900);
  });
  it("an empty list does not break", () => {
    const r = summarizeGap([]);
    assert.equal(r.buscas, 0);
    assert.equal(r.highestVolume, 0);
    assert.deepEqual(r.largestItems, []);
  });
});
