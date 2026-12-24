import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import type { ReviewsResult, PostsResult } from "@/features/engines/analyses";

import { METRICAS, type Serie } from "@/platform/google-business/performance-api";

import { textColor, readBrand, normalizeBrand } from "./brand-base";
import {
  gradeDoMes,
  monthWindows,
  buildData,
  buildPlan,
  summarizeMonthInsights,
  monthAiOverview,
  aiVisibilityOf,
} from "./monthly";
import { readData, type ReportData, type ReportInput } from "./report-data";
import { readDay, readEmails, nextSend } from "./schedule-inputs";
import { periodBounds, monthName, previousPeriod, periodOf } from "./report-period";
import { buildEmail } from "./report-email";
import { sections } from "./report-sections";
import { reportPdf } from "./monthly-pdf";
import { reportTranslator } from "./copy";

const root = new URL("../../../", import.meta.url);
const read = (c: string) => readFileSync(new URL(c, root), "utf8");

const REVIEWS: ReviewsResult = {
  nome: "Pet Teste",
  nota: 4.7,
  total: 212,
  coletadas: 100,
  porEstrela: { "1": 2, "2": 1, "3": 4, "4": 13, "5": 80 },
  porMes: [
    { mes: "2026-10", n: 7, media: 4.4 },
    { mes: "2026-11", n: 9, media: 4.8 },
  ],
  respondidas: 63,
  tempoRespostaDias: 2,
  comTexto: 90,
  localGuides: 10,
  comFotos: 5,
  termos: [],
};

const POSTS: PostsResult = {
  nome: "Pet Teste",
  total: 4,
  porMes: [
    { mes: "2026-10", n: 1 },
    { mes: "2026-11", n: 3 },
  ],
  ctas: [],
  withImage: 2,
  diasSemPostar: 3,
  intervaloMedioDias: 9,
  ultimas: [
    { data: "2026-11-25", texto: "Banho e tosa com  10% off\nesta semana", cta: "none", ctaUrl: null, imagem: null, link: null },
    { data: "2026-11-10", texto: "Novo horário", cta: "none", ctaUrl: null, imagem: null, link: null },
    { data: "2026-11-02", texto: "", cta: "none", ctaUrl: null, imagem: null, link: null },
    { data: "2026-10-20", texto: "Outubro", cta: "none", ctaUrl: null, imagem: null, link: null },
  ],
  history: [],
};

function input(extra: Partial<ReportInput> = {}): ReportInput {
  return {
    periodo: "2026-11",
    agora: new Date("2026-12-01T12:00:00Z"),
    perfil: { name: "Pet Teste", city: " Asunción ", category: "Pet shop", site: "https://pet.example", ratingHundredths: 460, reviewCount: 200 },
    readings: [
      { readAt: new Date("2026-11-20T10:00:00Z"), score: 78, missing: 1, partial: 2 },
      { readAt: new Date("2026-10-05T10:00:00Z"), score: 70, missing: 3, partial: 2 },
      { readAt: new Date("2026-11-03T10:00:00Z"), score: 74, missing: 2, partial: 2 },
    ],
    avaliacoes: { criadaEm: new Date("2026-11-30T08:00:00Z"), result: REVIEWS },
    postagens: { criadaEm: new Date("2026-11-28T08:00:00Z"), result: POSTS },
    ...extra,
  };
}

describe("monthly report: period and schedule", () => {
  it("computes month, previous month and bounds in UTC", () => {
    assert.equal(periodOf(new Date("2026-12-13T00:33:00Z")), "2026-12");
    assert.equal(previousPeriod(new Date("2026-12-01T12:00:00Z")), "2026-11");
    assert.equal(previousPeriod(new Date("2027-01-01T12:00:00Z")), "2026-12");
    const { inicio, fim } = periodBounds("2026-12");
    assert.equal(inicio.toISOString(), "2026-12-01T00:00:00.000Z");
    assert.equal(fim.toISOString(), "2027-01-01T00:00:00.000Z");
    assert.throws(() => periodBounds("2026-13"));
  });

  it("sets the next send on the chosen day, always after now", () => {
    assert.equal(nextSend(15, new Date("2026-12-13T00:00:00Z")).toISOString(), "2026-12-15T12:00:00.000Z");
    assert.equal(nextSend(1, new Date("2026-12-13T00:00:00Z")).toISOString(), "2027-01-01T12:00:00.000Z");
    assert.equal(nextSend(13, new Date("2026-12-13T12:00:00Z")).toISOString(), "2027-01-13T12:00:00.000Z");
    assert.equal(nextSend(28, new Date("2027-02-01T00:00:00Z")).toISOString(), "2027-02-28T12:00:00.000Z");
  });

  it("reads the emails and the day from the form", () => {
    assert.deepEqual(readEmails(" Dono@Cliente.com ; dono@cliente.com,\nb@c.io "), { ok: true, emails: ["dono@cliente.com", "b@c.io"] });
    assert.deepEqual(readEmails("   "), { ok: false, erro: "vazio" });
    assert.deepEqual(readEmails("dono@cliente"), { ok: false, erro: "invalido" });
    assert.deepEqual(readEmails("a@b.co <script>"), { ok: false, erro: "invalido" });
    assert.deepEqual(readEmails(Array.from({ length: 11 }, (_, i) => `p${i}@x.com`).join(",")), { ok: false, erro: "muitos" });
    assert.equal(readDay("28"), 28);
    assert.equal(readDay("29"), null);
    assert.equal(readDay("0"), null);
    assert.equal(readDay("1.5"), null);
  });
});

describe("monthly report: data", () => {
  it("compares the end-of-month health with the last reading before it", () => {
    const d = buildData(input());
    assert.equal(d.partial, false);
    assert.deepEqual(d.health, { score: 78, previous: 70, gaps: 1, partials: 2, readingsInMonth: 2, readAt: "2026-11-20T10:00:00.000Z" });
    assert.equal(d.client.city, "Asunción");
  });

  it("without a reading in the month, shows the latest and invents no comparison", () => {
    const d = buildData(input({ readings: [{ readAt: new Date("2026-10-05T10:00:00Z"), score: 70, missing: 3, partial: 2 }] }));
    assert.equal(d.health?.score, 70);
    assert.equal(d.health?.previous, null);
    assert.equal(d.health?.readingsInMonth, 0);
    assert.equal(buildData(input({ readings: [] })).health, null);
  });

  it("ignores a health reading taken after the month", () => {
    const d = buildData(input({ readings: [{ readAt: new Date("2026-12-01T09:00:00Z"), score: 90, missing: 0, partial: 0 }] }));
    assert.equal(d.health, null);
  });

  it("counts the month's reviews and posts from the stored readings", () => {
    const d = buildData(input());
    assert.deepEqual(d.reviews, { rating: 4.7, total: 212, thisMonth: { n: 9, average: 4.8 }, answeredPct: 63, responseDays: 2, readAt: "2026-11-30T08:00:00.000Z" });
    assert.equal(d.posts?.thisMonth, 3);
    assert.equal(d.posts?.daysWithoutPost, 6);
    assert.deepEqual(
      d.posts?.latest.map((u) => u.text),
      ["Banho e tosa com 10% off esta semana", "Novo horário"],
    );
  });

  it("a reading taken before the month says nothing about the month", () => {
    const old = new Date("2026-10-30T00:00:00Z");
    const d = buildData(input({ avaliacoes: { criadaEm: old, result: REVIEWS }, postagens: { criadaEm: old, result: POSTS } }));
    assert.equal(d.reviews?.thisMonth, null);
    assert.equal(d.posts, null);
  });

  it("without a reviews reading, uses only the rating stored on the profile", () => {
    const d = buildData(input({ avaliacoes: null }));
    assert.deepEqual(d.reviews, { rating: 4.6, total: 200, thisMonth: null, answeredPct: null, responseDays: null, readAt: null });
    const nothing = buildData(input({ avaliacoes: null, perfil: { ...input().perfil, ratingHundredths: null, reviewCount: null } }));
    assert.equal(nothing.reviews, null);
  });

  it("a month in progress comes out as partial", () => {
    const d = buildData(input({ periodo: "2026-12", agora: new Date("2026-12-13T00:00:00Z") }));
    assert.equal(d.partial, true);
    assert.equal(d.health?.score, 78);
    assert.equal(d.health?.previous, null);
  });

  it("reads back the stored JSON and rejects what is not a report", () => {
    const d = buildData(input());
    assert.deepEqual(readData(JSON.stringify(d)), d);
    assert.equal(readData("{}"), null);
    assert.equal(readData("nada"), null);
  });
});

const day = (iso: string) => new Date(iso.includes("T") ? `${iso}Z` : `${iso}T10:00:00Z`);
const NOV = { inicio: new Date("2026-11-01T00:00:00Z"), ate: new Date("2026-12-01T00:00:00Z") };

function serie(values: Partial<Record<(typeof METRICAS)[number], Record<string, number>>>): Serie {
  return Object.fromEntries(METRICAS.map((m) => [m, new Map(Object.entries(values[m] ?? {}))])) as Serie;
}

describe("monthly report: grid, Google Business, AI and plan", () => {
  it("the grid takes the latest of each keyword in the month and compares with the same keyword before", () => {
    const g = gradeDoMes(
      [
        { keyword: "pet shop", size: 7, nearAverage: 4.26, inTop3: 20, total: 49, readAt: day("2026-11-20") },
        { keyword: "Pet Shop ", size: 7, nearAverage: 6, inTop3: 10, total: 49, readAt: day("2026-11-05") },
        { keyword: "pet shop", size: 7, nearAverage: 7.04, inTop3: 5, total: 49, readAt: day("2026-10-10") },
        { keyword: "banho e tosa", size: 5, nearAverage: 2, inTop3: 20, total: 25, readAt: day("2026-11-10") },
        { keyword: "veterinário", size: 5, nearAverage: 9, inTop3: 0, total: 25, readAt: day("2026-10-01") },
        { keyword: "depois", size: 5, nearAverage: 1, inTop3: 25, total: 25, readAt: day("2026-12-02") },
      ],
      NOV.inicio,
      NOV.ate,
    );
    assert.deepEqual(g, {
      keywords: [
        { keyword: "pet shop", size: 7, average: 4.3, inTop3: 20, total: 49, previous: 7, readAt: "2026-11-20T10:00:00.000Z" },
        { keyword: "banho e tosa", size: 5, average: 2, inTop3: 20, total: 25, previous: null, readAt: "2026-11-10T10:00:00.000Z" },
      ],
    });
    assert.equal(gradeDoMes([{ keyword: "x", size: 3, nearAverage: 1, inTop3: 9, total: 9, readAt: day("2026-10-01") }], NOV.inicio, NOV.ate), null);
    const otherSize = gradeDoMes(
      [
        { keyword: "pet shop", size: 7, nearAverage: 6.5, inTop3: 5, total: 49, readAt: day("2026-11-20") },
        { keyword: "pet shop", size: 3, nearAverage: 2, inTop3: 9, total: 9, readAt: day("2026-10-10") },
      ],
      NOV.inicio,
      NOV.ate,
    );
    assert.equal(otherSize?.keywords[0].previous, null);
  });

  it("the AI overview uses the month's last run and the last one before", () => {
    const l = (run: string, search: string, motor: string, cited: boolean, done: string) => ({ round: run, query: search, engine: motor, hasAnswer: true, cited, sourceSite: cited, doneAt: day(done) });
    const v = monthAiOverview(
      [
        l("r3", "pet shop asunción", "google", true, "2026-11-25"),
        l("r3", "pet shop asunción", "chatgpt", false, "2026-11-25"),
        l("r3", "banho e tosa", "google", true, "2026-11-25"),
        l("r2", "pet shop asunción", "google", false, "2026-11-02"),
        l("r1", "pet shop asunción", "google", false, "2026-10-15"),
        l("r1", "banho e tosa", "google", true, "2026-10-15"),
      ],
      NOV.inicio,
      NOV.ate,
    );
    assert.deepEqual(v, {
      checked: 3,
      answered: 3,
      cited: 2,
      siteIsSource: 2,
      engines: ["google", "chatgpt"],
      citedQueries: ["pet shop asunción", "banho e tosa"],
      previous: { checked: 2, cited: 1 },
      checkedAt: "2026-11-25T10:00:00.000Z",
    });
    assert.equal(monthAiOverview([l("r1", "a", "google", true, "2026-10-15")], NOV.inicio, NOV.ate), null);
    const rollover = monthAiOverview(
      [l("r9", "a", "google", true, "2026-11-01T00:01:00"), l("r9", "b", "google", false, "2026-10-31T23:59:00"), l("r8", "a", "google", false, "2026-10-20")],
      NOV.inicio,
      NOV.ate,
    );
    assert.deepEqual(rollover?.previous, { checked: 1, cited: 0 });
    assert.equal(rollover?.checked, 2);
  });

  it("Google Business covers the month up to 3 days ago and compares with the same days of the previous month", () => {
    assert.deepEqual(monthWindows("2026-11", new Date("2026-12-13T00:00:00Z")), { de: "2026-11-01", ate: "2026-11-30", fromPrevious: "2026-10-01", untilPrevious: "2026-10-30" });
    assert.deepEqual(monthWindows("2026-12", new Date("2026-12-13T05:00:00Z")), { de: "2026-12-01", ate: "2026-12-10", fromPrevious: "2026-11-01", untilPrevious: "2026-11-10" });
    assert.deepEqual(monthWindows("2026-11", new Date("2026-12-01T12:30:00Z")), { de: "2026-11-01", ate: "2026-11-28", fromPrevious: "2026-10-01", untilPrevious: "2026-10-28" });
    assert.deepEqual(monthWindows("2027-03", new Date("2027-04-10T00:00:00Z")), { de: "2027-03-01", ate: "2027-03-31", fromPrevious: "2027-02-01", untilPrevious: "2027-02-28" });
    assert.equal(monthWindows("2026-12", new Date("2026-12-03T05:00:00Z")), null);

    const j = monthWindows("2026-11", new Date("2026-12-13T00:00:00Z"))!;
    const r = summarizeMonthInsights(
      serie({
        BUSINESS_IMPRESSIONS_MOBILE_SEARCH: { "2026-11-02": 100, "2026-10-02": 50, "2026-10-31": 999 },
        BUSINESS_IMPRESSIONS_DESKTOP_MAPS: { "2026-11-30": 20 },
        CALL_CLICKS: { "2026-11-05": 4, "2026-10-05": 2 },
        WEBSITE_CLICKS: { "2026-11-06": 3 },
      }),
      [
        { termo: "pet shop", valor: 120, below: null },
        { termo: "banho", valor: null, below: 15 },
        { termo: "tosa", valor: 10, below: null },
        { termo: "ração", valor: 5, below: null },
      ],
      j,
    );
    assert.deepEqual(r, { from: "2026-11-01", to: "2026-11-30", views: 120, search: 100, maps: 20, calls: 4, routes: 0, site: 3, actions: 7, previous: { views: 50, actions: 2 }, terms: ["pet shop", "banho", "tosa"] });
  });

  it("the plan points to what weighs most and is never empty", () => {
    const d = buildData(
      input({
        healthItems: [
          { id: "fotos", estado: "parcial", pointsLost: 5 },
          { id: "descricao", estado: "falta", pointsLost: 10 },
          { id: "site", estado: "ok", pointsLost: 0 },
          { id: "capa", estado: "falta", pointsLost: 8 },
        ],
        grades: [
          { keyword: "pet shop", size: 7, nearAverage: 8.2, inTop3: 2, total: 49, readAt: day("2026-11-20") },
          { keyword: "tosa", size: 7, nearAverage: 4, inTop3: 9, total: 49, readAt: day("2026-11-21") },
        ],
        aiChecks: [{ round: "r", query: "pet shop", engine: "google", hasAnswer: true, cited: false, sourceSite: false, doneAt: day("2026-11-22") }],
      }),
    );
    assert.deepEqual(d.plan, [
      { key: "health.descricao", values: { points: 10 } },
      { key: "health.capa", values: { points: 8 } },
      { key: "grid", values: { keyword: "pet shop" } },
      { key: "reply", values: { pct: 63 } },
      { key: "posts", values: { n: 4, done: 3 } },
    ]);
    assert.deepEqual(buildPlan({ health: null, reviews: null, posts: null, grid: null, aiOverview: null }, []), [{ key: "readHealth" }, { key: "postsStart", values: { n: 4 } }]);
    assert.deepEqual(buildData(input({ healthItems: [] })).plan?.[0], { key: "healthGaps", values: { n: 3 } });
    const good = buildData(input({ healthItems: [], readings: [{ readAt: day("2026-11-20"), score: 100, missing: 0, partial: 0 }], avaliacoes: { criadaEm: day("2026-11-30"), result: { ...REVIEWS, respondidas: 100 } }, postagens: { criadaEm: day("2026-11-30"), result: { ...POSTS, porMes: [{ mes: "2026-11", n: 5 }] } } }));
    assert.deepEqual(good.plan, [{ key: "keep" }]);
  });

  it("a report stored before the new parts keeps only the three", () => {
    const { grid: grade, insights, aiOverview: visaoIa, plan: plano, ...antigo } = buildData(input());
    void [grade, insights, visaoIa, plano];
    const parsed = readData(JSON.stringify(antigo)) as ReportData;
    assert.deepEqual(sections(parsed, reportTranslator("pt-BR"), "pt-BR").map((x) => x.id), ["saude", "avaliacoes", "postagens"]);
  });

  it("the new parts become text in the three languages, with every plan step translated", () => {
    const d: ReportData = {
      ...buildData(input()),
      grid: { keywords: [{ keyword: "pet shop", size: 7, average: 3.4, inTop3: 20, total: 49, previous: 5.1, readAt: "2026-11-20T10:00:00.000Z" }] },
      insights: { from: "2026-11-01", to: "2026-11-30", views: 1234, search: 1000, maps: 234, calls: 1, routes: 5, site: 9, actions: 15, previous: { views: 1000, actions: 20 }, terms: ["pet shop"] },
      aiOverview: { checked: 6, answered: 5, cited: 2, siteIsSource: 1, engines: ["google", "chatgpt"], citedQueries: ["pet shop"], previous: { checked: 6, cited: 1 }, checkedAt: "2026-11-25T10:00:00.000Z" },
      plan: [
        { key: "readHealth" },
        { key: "healthGaps", values: { n: 2 } },
        ...["reivindicado", "categoria", "descricao", "telefone", "site", "horario", "endereco", "capa", "fotos", "servicos", "atributos"].map((id) => ({ key: `health.${id}`, values: { points: 9 } })),
        { key: "grid", values: { keyword: "pet shop" } },
        { key: "reply", values: { pct: 50 } },
        { key: "askReviews" },
        { key: "postsStart", values: { n: 4 } },
        { key: "posts", values: { n: 4, done: 1 } },
        { key: "ai" },
        { key: "keep" },
      ],
    };
    for (const language of ["pt-BR", "en", "es"] as const) {
      const s = sections(d, reportTranslator(language), language);
      const text = JSON.stringify(s);
      assert.doesNotMatch(text, /clientReport\.|\{[a-z]+\}/, language);
      assert.equal(s.find((x) => x.id === "plano")?.linhas.length, 20);
      assert.equal(s.find((x) => x.id === "plano")?.semNumero, true);
    }
    const pt = sections(d, reportTranslator("pt-BR"), "pt-BR");
    const byId = (id: string) => pt.find((x) => x.id === id)!;
    assert.equal(byId("grade").destaque, "3,4º");
    assert.match(byId("grade").linhas.join(" "), /“pet shop”: posição média 3,4, no top 3 em 20 de 49 pontos \(41%\)\. Subiu 1,7 posições \(antes: 5,1\)/);
    assert.equal(byId("insights").destaque, "1.234");
    assert.match(byId("insights").linhas.join(" "), /1 ligação, 5 pedidos de rota e 9 cliques no site\. Visualizações: \+23% .* Ações .*: -25%/);
    assert.equal(byId("visaoIa").destaque, "2/6");
    assert.match(byId("visaoIa").linhas[0], /Citado em 2 de 6 respostas verificadas \(Google AI Overview, ChatGPT\)/);
    const empty = sections({ ...d, grid: null, insights: null, aiOverview: null }, reportTranslator("pt-BR"), "pt-BR");
    for (const id of ["grade", "insights", "visaoIa"]) assert.equal(empty.find((x) => x.id === id)?.destaque, null);
    const pdf = Buffer.from(reportPdf(d, normalizeBrand({}, "X"), reportTranslator("pt-BR"), "pt-BR")).toString("latin1");
    assert.match(pdf, /Plano do pr\\363ximo m\\352s/);
  });
});

describe("monthly report: grid level", () => {
  it("keeps the level of a premium or ultra grid and says it in the grid section", () => {
    const g = gradeDoMes(
      [
        { keyword: "pet shop", size: 7, level: "ultra", nearAverage: 4, inTop3: 20, total: 49, readAt: day("2026-11-20") },
        { keyword: "banho e tosa", size: 5, level: "premium", nearAverage: 2, inTop3: 20, total: 25, readAt: day("2026-11-10") },
        { keyword: "tosa", size: 5, level: "standard", nearAverage: 2, inTop3: 20, total: 25, readAt: day("2026-11-09") },
      ],
      NOV.inicio,
      NOV.ate,
    );
    assert.deepEqual(g?.keywords.map((k) => k.level), ["ultra", "premium", undefined]);
    const lines = (language: "en" | "pt-BR" | "es") =>
      sections({ ...buildData(input()), grid: g }, reportTranslator(language), language)
        .find((x) => x.id === "grade")!
        .linhas.join(" ");
    assert.match(lines("en"), /Read at the ultra level: top 100 businesses per point\..*Read at the premium level: top 20 businesses per point\./);
    assert.match(lines("pt-BR"), /Lida no nível ultra/);
    assert.match(lines("es"), /Leída en el nivel premium/);
    assert.equal((lines("en").match(/Read at the/g) ?? []).length, 2);
  });
});

describe("monthly report: text, email and PDF", () => {
  const brand = normalizeBrand({ name: "Agência <Sol>", color: "#ffd400" }, "Open Map SEO");

  it("builds the parts in each language, with no missing key", () => {
    for (const language of ["pt-BR", "en", "es"] as const) {
      const t = reportTranslator(language);
      for (const d of [buildData(input()), buildData(input({ readings: [], avaliacoes: null, postagens: null, perfil: { ...input().perfil, ratingHundredths: null, reviewCount: null } }))]) {
        const s = sections(d, t, language);
        assert.deepEqual(s.map((x) => x.id), ["saude", "grade", "insights", "avaliacoes", "postagens", "visaoIa", "plano"]);
        const text = JSON.stringify(s);
        assert.doesNotMatch(text, /clientReport\.|\{[a-z]+\}/, language);
      }
    }
    const pt = sections(buildData(input()), reportTranslator("pt-BR"), "pt-BR");
    const part = (id: string) => pt.find((x) => x.id === id)!;
    assert.equal(part("saude").destaque, "78/100");
    assert.match(part("saude").linhas.join(" "), /Subiu 8 pontos \(antes: 70\)/);
    assert.equal(part("avaliacoes").destaque, "4,7");
    assert.match(part("avaliacoes").linhas.join(" "), /9 avaliações novas no mês, média 4,8/);
    assert.match(part("postagens").linhas.join(" "), /3 posts no mês/);
    assert.equal(monthName("2026-11", "pt-BR"), "Novembro de 2026");
    assert.equal(monthName("2026-11", "en"), "November 2026");
  });

  it("the email escapes the client and brand names and carries both links", () => {
    const d = buildData(input({ perfil: { ...input().perfil, name: "Pet <b>Teste</b> & Cia" } }));
    const { subject, html } = buildEmail(d, brand, { pagina: "https://app.example/report/abc", pdf: "https://app.example/report/abc/pdf" }, reportTranslator("pt-BR"), "pt-BR");
    assert.equal(subject, "Relatório de Novembro de 2026: Pet <b>Teste</b> & Cia");
    assert.doesNotMatch(html, /<b>Teste|<Sol>/);
    assert.match(html, /Pet &lt;b&gt;Teste&lt;\/b&gt; &amp; Cia/);
    assert.match(html, /href="https:\/\/app\.example\/report\/abc"/);
    assert.match(html, /href="https:\/\/app\.example\/report\/abc\/pdf"/);
    assert.match(html, /background:#FFD400;color:#1A1A1A/);
  });

  it("generates a valid PDF, with an xref table that points to the objects", () => {
    const d = buildData(input());
    const bytes = reportPdf(d, brand, reportTranslator("es"), "es");
    const text = Buffer.from(bytes).toString("latin1");
    assert.match(text, /^%PDF-1\.4/);
    assert.match(text, /%%EOF\n$/);
    assert.match(text, /\/BaseFont \/Helvetica-Bold/);
    const xrefStart = Number(/startxref\n(\d+)/.exec(text)?.[1]);
    assert.equal(text.slice(xrefStart, xrefStart + 4), "xref");
    const offsets = [...text.slice(xrefStart).matchAll(/^(\d{10}) 00000 n $/gm)].map((m) => Number(m[1]));
    assert.ok(offsets.length >= 5);
    offsets.forEach((o, i) => assert.equal(text.slice(o, o + `${i + 1} 0 obj`.length), `${i + 1} 0 obj`));
    assert.match(text, /Asunci\\363n/);
  });

  it("the brand fixes color, logo and name, and picks the contrasting text", () => {
    assert.deepEqual(normalizeBrand({ name: "  ", color: "vermelho", logoUrl: "javascript:alert(1)" }, "Open Map SEO"), { name: "Open Map SEO", color: "#D1E231", logoUrl: null, footer: null });
    assert.equal(normalizeBrand({ logoUrl: "https://cdn.example/logo.png" }, "X").logoUrl, "https://cdn.example/logo.png");
    assert.equal(textColor("#1A1A1A"), "#FFFFFF");
    assert.equal(textColor("#FFD400"), "#1A1A1A");
    assert.equal(readBrand("lixo", "Padrão").name, "Padrão");
  });

  it("the three languages have the same report and screen keys", () => {
    const keys = (o: unknown, p = ""): string[] =>
      o && typeof o === "object" ? Object.entries(o).flatMap(([k, v]) => keys(v, `${p}${k}.`)) : [p];
    const de = (loc: string) => {
      const m = JSON.parse(read(`messages/${loc}.json`)) as { clientReport: unknown; app: { clientReports: unknown } };
      return [...keys(m.clientReport, "doc."), ...keys(m.app.clientReports, "app.")].sort();
    };
    assert.deepEqual(de("pt-BR"), de("en"));
    assert.deepEqual(de("es"), de("en"));
  });
});

describe("monthly report: what to do next", () => {
  const nextSteps = { builtAt: "2026-11-20T10:00:00.000Z", actions: [{ title: "Write a description", detail: "The description is missing." }, { title: "Reply to reviews", detail: "Only 41% have a reply." }] };

  it("adds the stored AI actions as their own section, before the plan, in the PDF too", () => {
    const d = buildData(input({ nextSteps }));
    assert.deepEqual(d.nextSteps, nextSteps);
    for (const language of ["pt-BR", "en", "es"] as const) {
      const s = sections(d, reportTranslator(language), language);
      assert.deepEqual(s.map((x) => x.id).slice(-2), ["nextSteps", "plano"]);
      const part = s.find((x) => x.id === "nextSteps")!;
      assert.equal(part.semNumero, true);
      assert.deepEqual(part.linhas, ["Write a description: The description is missing.", "Reply to reviews: Only 41% have a reply."]);
      assert.doesNotMatch(part.titulo, /clientReport\./);
    }
    const pdf = Buffer.from(reportPdf(d, normalizeBrand({}, "X"), reportTranslator("en"), "en")).toString("latin1");
    assert.match(pdf, /Write a description: The description is missing\./);
  });

  it("leaves the section out when the profile has no stored actions", () => {
    const s = sections(buildData(input()), reportTranslator("en"), "en");
    assert.equal(s.some((x) => x.id === "nextSteps"), false);
  });
});

describe("monthly report: share of AI voice", () => {
  const runs = [
    { readAt: new Date("2026-11-25T10:00:00Z"), prompt: "best pet shop", saiv: 56, competitors: [{ name: "Pet Center", percent: 67, answers: 6, you: false }, { name: "Pet Teste", percent: 56, answers: 5, you: true }, { name: "Dog Spa", percent: 22, answers: 2, you: false }] },
    { readAt: new Date("2026-11-10T10:00:00Z"), prompt: "best pet shop", saiv: 33, competitors: [] },
    { readAt: new Date("2026-11-12T10:00:00Z"), prompt: "grooming near me", saiv: 11, competitors: [] },
    { readAt: new Date("2026-12-03T10:00:00Z"), prompt: "best pet shop", saiv: 90, competitors: [] },
  ];

  it("keeps the newest grid before the end of the month and the trend of its question", () => {
    const v = aiVisibilityOf(runs, new Date("2026-12-01T00:00:00Z"))!;
    assert.equal(v.latest.saiv, 56);
    assert.deepEqual(v.trend.map((x) => x.saiv), [33, 56]);
    assert.deepEqual(v.latest.competitors.map((c) => c.name), ["Pet Center", "Pet Teste", "Dog Spa"]);
    assert.equal(aiVisibilityOf([], new Date("2026-12-01T00:00:00Z")), null);
    assert.equal(buildData(input()).aiVisibility, undefined);
    assert.equal(buildData(input({ aiGrids: runs })).aiVisibility?.latest.saiv, 56);
  });

  it("becomes a report section in the three languages, with the trend and the businesses named most", () => {
    const d = buildData(input({ aiGrids: runs }));
    for (const language of ["pt-BR", "en", "es"] as const) {
      const s = sections(d, reportTranslator(language), language).find((x) => x.id === "aiVisibility")!;
      assert.equal(s.destaque, "56%");
      assert.doesNotMatch(JSON.stringify(s), /clientReport\.|\{[a-z]+\}/, language);
      assert.match(s.linhas.join(" "), /33% → 56%/);
      assert.match(s.linhas.join(" "), /Pet Center \(67%\)/);
    }
    assert.equal(sections(buildData(input()), reportTranslator("en"), "en").some((x) => x.id === "aiVisibility"), false);
  });
});

