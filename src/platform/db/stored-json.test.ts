import assert from "node:assert/strict";
import { createRequire } from "node:module";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";

import { migrateStoredJson, renameKeys, rewrite, STORED_JSON } from "../../../scripts/stored-json.mjs";

const Database = createRequire(import.meta.url)("better-sqlite3");

describe("stored JSON keys", () => {
  it("renames only the old keys and keeps a key that is already English", () => {
    assert.deepEqual(renameKeys({ linha: 1, coluna: 2, extra: 3 }, { linha: "row", coluna: "column" }), { row: 1, column: 2, extra: 3 });
    assert.deepEqual(renameKeys({ linha: 1, row: 9 }, { linha: "row" }), { linha: 1, row: 9 });
    assert.equal(rewrite("[1,2]", (v) => v), null);
    assert.equal(rewrite("not json", (v) => v), null);
  });

  it("rewrites a stored grid reading once and leaves it alone the second time", async () => {
    const dir = mkdtempSync(path.join(tmpdir(), "stored-json-"));
    const file = path.join(dir, "app.db");
    try {
      const database = new Database(file);
      database.exec('CREATE TABLE "leituras_grade" (id TEXT PRIMARY KEY, pontos_json TEXT, concorrentes_json TEXT)');
      database
        .prepare("INSERT INTO leituras_grade VALUES (?, ?, ?)")
        .run("g1", JSON.stringify([{ linha: 0, coluna: 1, latitude: 1, longitude: 2, posicao: 3 }]), JSON.stringify([{ chave: "cid:1", nome: "Pet", categoria: null, nota: 4.5, avaliacoes: 10, posicoes: [1] }]));
      database.close();
      assert.equal(await migrateStoredJson({ url: `file:${file}` }), 2);
      assert.equal(await migrateStoredJson({ url: `file:${file}` }), 0);
      const reader = new Database(file, { readonly: true });
      const row = reader.prepare("SELECT pontos_json AS points, concorrentes_json AS competitors FROM leituras_grade").get() as { points: string; competitors: string };
      reader.close();
      assert.deepEqual(JSON.parse(row.points), [{ row: 0, column: 1, latitude: 1, longitude: 2, rank: 3 }]);
      assert.deepEqual(JSON.parse(row.competitors), [{ key: "cid:1", name: "Pet", category: null, rating: 4.5, reviews: 10, ranks: [1] }]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("renames the nested keys of a stored domain analysis", () => {
    const change = (table: string, column: string) => STORED_JSON.find((m) => m.table === table && m.column === column)!.change;
    assert.deepEqual(change("analises_dominio", "visao_json")({ organico: { trafego: 1, palavras: 2, top3: 0, valorUsd: 3, novas: 4, perdidas: 5, palavrasPagas: 6 }, paginas: [{ url: "https://a.com/", trafego: 7, palavras: 8, top3: 1 }] }), {
      organic: { traffic: 1, keywords: 2, top3: 0, usdValue: 3, newKeywords: 4, lostKeywords: 5, paidKeywords: 6 },
      pages: [{ url: "https://a.com/", traffic: 7, keywords: 8, top3: 1 }],
    });
    assert.deepEqual(change("analises_dominio", "backlinks_json")({ autoridade: 1, backlinks: 2, dominios: 3, dominiosNofollow: 4, quebrados: 5, spam: null, desde: null, lista: [{ dominio: "a.com", url: "u", alvo: "t", ancora: "x", dofollow: true, forca: 9, primeiraVez: null, spam: null }] }), {
      authority: 1,
      backlinks: 2,
      domains: 3,
      nofollowDomains: 4,
      broken: 5,
      spam: null,
      since: null,
      items: [{ domain: "a.com", url: "u", target: "t", anchor: "x", dofollow: true, strength: 9, firstSeen: null, spam: null }],
    });
  });

  it("renames every part of a stored monthly report and its brand", () => {
    const change = (column: string) => STORED_JSON.find((m) => m.table === "relatorios_cliente" && m.column === column)!.change;
    const old = {
      versao: 1,
      periodo: "2026-11",
      geradoEm: "2026-12-01T00:00:00.000Z",
      parcial: false,
      cliente: { nome: "Pet", cidade: "Asunción", categoria: "Pet shop", site: null },
      saude: { nota: 78, anterior: 70, faltas: 1, parciais: 2, leiturasNoMes: 2, lidaEm: "r" },
      avaliacoes: { nota: 4.7, total: 212, noMes: { n: 9, media: 4.8 }, respondidasPct: 63, tempoRespostaDias: 2, lidaEm: "r" },
      postagens: { noMes: 3, diasSemPostar: 6, intervaloMedioDias: 5, ultimas: [{ data: "d", texto: "t" }], lidaEm: "r" },
      grade: { palavras: [{ palavra: "pet shop", tamanho: 7, media: 4.3, noTopo3: 20, total: 49, anterior: 7, lidaEm: "r" }] },
      insights: { de: "a", ate: "b", vistas: 120, busca: 100, maps: 20, ligacoes: 4, rotas: 0, site: 3, acoes: 7, anterior: { vistas: 50, acoes: 2 }, termos: ["pet"] },
      visaoIa: { verificadas: 3, comResposta: 3, citado: 2, siteFonte: 2, motores: ["google"], buscasCitadas: ["pet"], anterior: { verificadas: 2, citado: 1 }, feitaEm: "r" },
      plano: [{ chave: "health.capa", valores: { pontos: 8 } }, { chave: "grid", valores: { palavra: "pet shop" } }, { chave: "posts", valores: { n: 4, feitas: 3 } }, { chave: "keep" }],
    };
    assert.deepEqual(change("dados_json")(old), {
      version: 1,
      period: "2026-11",
      generatedAt: "2026-12-01T00:00:00.000Z",
      partial: false,
      client: { name: "Pet", city: "Asunción", category: "Pet shop", site: null },
      health: { score: 78, previous: 70, gaps: 1, partials: 2, readingsInMonth: 2, readAt: "r" },
      reviews: { rating: 4.7, total: 212, thisMonth: { n: 9, average: 4.8 }, answeredPct: 63, responseDays: 2, readAt: "r" },
      posts: { thisMonth: 3, daysWithoutPost: 6, averageGapDays: 5, latest: [{ date: "d", text: "t" }], readAt: "r" },
      grid: { keywords: [{ keyword: "pet shop", size: 7, average: 4.3, inTop3: 20, total: 49, previous: 7, readAt: "r" }] },
      insights: { from: "a", to: "b", views: 120, search: 100, maps: 20, calls: 4, routes: 0, site: 3, actions: 7, previous: { views: 50, actions: 2 }, terms: ["pet"] },
      aiOverview: { checked: 3, answered: 3, cited: 2, siteIsSource: 2, engines: ["google"], citedQueries: ["pet"], previous: { checked: 2, cited: 1 }, checkedAt: "r" },
      plan: [{ key: "health.capa", values: { points: 8 } }, { key: "grid", values: { keyword: "pet shop" } }, { key: "posts", values: { n: 4, done: 3 } }, { key: "keep" }],
    });
    assert.deepEqual(change("marca_json")({ nome: "Sol", cor: "#FFD400", logoUrl: null, rodape: "x" }), { name: "Sol", color: "#FFD400", logoUrl: null, footer: "x" });
  });

  it("renames the stored profile of a health reading", () => {
    const change = STORED_JSON.find((m) => m.table === "leituras_saude")!.change;
    assert.deepEqual(change({ placeId: "p", nome: "Pet", reivindicado: true, notaGoogle: 4.6, totalFotos: 4, servicos: [] }), { placeId: "p", name: "Pet", claimed: true, googleRating: 4.6, photoCount: 4, services: [] });
  });

  it("renames alert preferences, the watched listing and alert details", () => {
    const change = (table: string) => STORED_JSON.find((m) => m.table === table)!.change;
    assert.deepEqual(change("preferencias_alerta")({ email: { ligado: true, para: ["a@b.com"] }, whatsapp: { ligado: false, para: [] }, tipos: { avaliacaoNegativa: true, avaliacaoNova: false, ficha: true, posicao: true, suspensao: false }, notaNegativa: 2, quedaPosicoes: 4, idioma: "es" }), {
      email: { enabled: true, to: ["a@b.com"] },
      whatsapp: { ligado: false, para: [] },
      kinds: { negativeReview: true, newReview: false, listing: true, rank: true, suspension: false },
      negativeRating: 2,
      rankDrop: 4,
      language: "es",
    });
    assert.deepEqual(change("vigias_perfil")({ titulo: "Pet", endereco: null, telefone: "1", site: null, categoria: null, categorias: [], descricao: null, horarios: null, situacaoAberta: "OPEN", googleAlterou: false }), {
      title: "Pet",
      address: null,
      phone: "1",
      site: null,
      category: null,
      categories: [],
      description: null,
      hours: null,
      openStatus: "OPEN",
      googleEdited: false,
    });
    assert.deepEqual(change("alertas_perfil")({ mudancas: [{ campo: "telefone", antes: "1", depois: "2" }], googleAlterou: true }), { changes: [{ field: "phone", before: "1", after: "2" }], googleEdited: true });
    assert.deepEqual(change("alertas_perfil")({ autor: "Ana", nota: 1, texto: "x", data: null, respondida: false }), { author: "Ana", rating: 1, text: "x", date: null, answered: false });
    assert.deepEqual(change("alertas_perfil")({ palavra: "pet", antes: 2, agora: 5, lost: 3, leftTop3: true }), { keyword: "pet", before: 2, now: 5, lost: 3, leftTop3: true });
  });

  it("renames the stored products and services", () => {
    for (const column of ["produtos", "servicos"]) {
      const change = STORED_JSON.find((m) => m.table === "listas_ofertas" && m.column === column)!.change;
      assert.deepEqual(change([{ id: "a", nome: "Banho", descricao: "", preco: "₲ 1", fotos: 2, noGoogle: true }]), [{ id: "a", name: "Banho", description: "", price: "₲ 1", photos: 2, onGoogle: true }]);
    }
  });

  it("renames a stored site audit", () => {
    const change = STORED_JSON.find((m) => m.table === "auditorias_site")!.change;
    assert.deepEqual(
      change({
        site: "https://a.com",
        nota: 80,
        checagens: [{ id: "nap", estado: "parcial", detalhe: "napMissing", valores: { faltam: "phone" } }, { id: "services", estado: "ok", detalhe: "servicesOk", valores: { achados: 2, total: 2 } }],
        paginas: [{ url: "https://a.com/x", problemas: ["quebrada"] }],
        velocidade: { fonte: "psi", nota: 90, lcpMs: 1000 },
        indexadas: 3,
        paraCorrigir: 2,
      }),
      {
        site: "https://a.com",
        score: 80,
        checks: [{ id: "nap", state: "parcial", detail: "napMissing", values: { missing: "phone" } }, { id: "services", state: "ok", detail: "servicesOk", values: { found: 2, total: 2 } }],
        pages: [{ url: "https://a.com/x", problems: ["quebrada"] }],
        speed: { source: "psi", score: 90, lcpMs: 1000 },
        indexed: 3,
        toFix: 2,
      },
    );
  });

  it("renames the legacy account key scope", () => {
    const change = STORED_JSON.find((m) => m.table === "chaves_conta")!.change;
    assert.deepEqual(change(["leitura", "read", "other"]), ["read", "read", "other"]);
  });

  it("renames a stored lead search", () => {
    const change = STORED_JSON.find((m) => m.table === "buscas_lead")!.change;
    assert.deepEqual(change([{ id: "a", nome: "Pet", categoria: "Pet shop", endereco: "Rua 1", telefone: "1", site: "", nota: 4.5, avaliacoes: 10, reivindicado: null, placeId: null, linkMaps: "m" }]), [
      { id: "a", name: "Pet", category: "Pet shop", address: "Rua 1", phone: "1", site: "", rating: 4.5, reviewCount: 10, claimed: null, placeId: null, mapsLink: "m" },
    ]);
  });

  it("renames a stored engine target and its mode", () => {
    const change = STORED_JSON.find((m) => m.table === "analises_motor" && m.column === "alvo_json")!.change;
    assert.deepEqual(change({ modo: "palavra", placeId: null, cid: null, featureId: null, palavra: "pet shop", latitude: 1, longitude: 2, nome: null, hotel: false, limite: null }), {
      mode: "keyword",
      placeId: null,
      cid: null,
      featureId: null,
      keyword: "pet shop",
      latitude: 1,
      longitude: 2,
      name: null,
      hotel: false,
      limit: null,
    });
    assert.deepEqual(change({ modo: "perfil", nome: "Pet", limite: 300 }), { mode: "profile", name: "Pet", limit: 300 });
    assert.deepEqual(change({ modo: null, nome: "Pet" }), { mode: null, name: "Pet" });
    assert.deepEqual(change({ mode: "keyword", keyword: "pet" }), { mode: "keyword", keyword: "pet" });
  });

  it("only touches tables and columns the schema maps", async () => {
    const { readFileSync } = await import("node:fs");
    const schema = readFileSync(new URL("../../../prisma/schema.base.prisma", import.meta.url), "utf8");
    for (const { table, column } of STORED_JSON) {
      const model = schema.split(/\nmodel /).find((block) => block.includes(`@@map("${table}")`));
      assert.ok(model, table);
      assert.match(model, new RegExp(`@map\\("${column}"\\)|\\n\\s+${column}\\s+Json\\b`), `${table}.${column}`);
    }
  });
});
