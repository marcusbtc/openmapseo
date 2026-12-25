import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { performanceClient, PerformanceError, windows, readInsights, readInsightsPeriod, MAX_TERM_PAGES, METRICAS, buildInsights, partes100, PERF, variation } from "./performance-api";

const LOCAL = "accounts/111/locations/222";
const TOKEN = "ya29.token-de-teste-nao-real";
const TODAY = new Date("2026-12-01T15:00:00Z");

type Route = { status?: number; corpo: unknown };
function fakeGoogleClient(reply: (u: URL) => Route) {
  const requests: Array<{ metodo: string; url: URL; auth: string | null }> = [];
  const f = async (url: string, init: RequestInit) => {
    const u = new URL(url);
    requests.push({ metodo: init.method ?? "GET", url: u, auth: (init.headers as Record<string, string>).Authorization ?? null });
    const r = reply(u);
    return new Response(JSON.stringify(r.corpo), { status: r.status ?? 200 });
  };
  return { f, requests };
}

const dv = (iso: string, v?: number) => {
  const [year, month, day] = iso.split("-").map(Number);
  return v === undefined ? { date: { year, month, day } } : { date: { year, month, day }, value: String(v) };
};
const serie = (dailyMetric: string, points: unknown[]) => ({ dailyMetric, timeSeries: { datedValues: points } });

function steadyDays(from: string, lastReported: string, to: string) {
  const points: unknown[] = [];
  for (let d = new Date(`${from}T00:00:00Z`); d.toISOString().slice(0, 10) <= to; d = new Date(d.getTime() + 86_400_000)) {
    const day = d.toISOString().slice(0, 10);
    points.push(day <= lastReported ? dv(day, 10) : dv(day));
  }
  return { multiDailyMetricTimeSeries: [{ dailyMetricTimeSeries: [serie("BUSINESS_IMPRESSIONS_MOBILE_MAPS", points)] }] };
}

const DAILY = {
  multiDailyMetricTimeSeries: [
    {
      dailyMetricTimeSeries: [
        serie("BUSINESS_IMPRESSIONS_MOBILE_SEARCH", [dv("2026-11-10", 100), dv("2026-11-11"), dv("2026-10-10", 50)]),
        serie("BUSINESS_IMPRESSIONS_DESKTOP_SEARCH", [dv("2026-11-10", 20)]),
        serie("BUSINESS_IMPRESSIONS_MOBILE_MAPS", [dv("2026-11-12", 60)]),
        serie("BUSINESS_IMPRESSIONS_DESKTOP_MAPS", [dv("2026-11-30", 20), dv("2026-12-01", 999)]),
        serie("CALL_CLICKS", [dv("2026-11-10", 7), dv("2026-10-05", 4)]),
        serie("BUSINESS_DIRECTION_REQUESTS", [dv("2026-11-10", 5)]),
        serie("WEBSITE_CLICKS", [dv("2026-11-15", 3)]),
        serie("MESSAGING_CLICKS", []),
        serie("BUSINESS_BOOKINGS", [dv("2026-11-20", 1)]),
        serie("BUSINESS_FOOD_ORDERS", [dv("2026-11-20", 500)]),
      ],
    },
  ],
};
const TERMS = {
  searchKeywordsCounts: [
    { searchKeyword: "pet shop", insightsValue: { value: "120" } },
    { searchKeyword: "banho e tosa perto de mim", insightsValue: { threshold: "15" } },
    { searchKeyword: "veterinário 24h", insightsValue: { value: "340" } },
    { searchKeyword: "", insightsValue: { value: "9" } },
    { searchKeyword: "sem número", insightsValue: {} },
  ],
};
const routes = (u: URL): Route => (u.pathname.endsWith(":fetchMultiDailyMetricsTimeSeries") ? { corpo: DAILY } : { corpo: TERMS });

describe("profile insights (Performance API, phase 1)", () => {
  it("the period ends yesterday and the previous one has the same length", () => {
    assert.deepEqual(windows(TODAY, 30), { inicio: "2026-11-01", fim: "2026-11-30", previousStart: "2026-10-02", previousEnd: "2026-10-31" });
    const j = windows(TODAY, 90);
    assert.equal(j.fim, "2026-11-30");
    assert.equal(j.inicio, "2026-09-02");
    assert.equal(readInsightsPeriod("90"), 90);
    assert.equal(readInsightsPeriod("7"), 30);
    assert.equal(readInsightsPeriod(undefined), 30);
  });

  it("asks for the two official endpoints, GET only, for locations/{id}", async () => {
    const g = fakeGoogleClient(routes);
    await readInsights(performanceClient({ token: TOKEN, local: LOCAL, fetch: g.f }), 30, TODAY);
    assert.equal(g.requests.length, 2);
    for (const p of g.requests) {
      assert.equal(p.metodo, "GET");
      assert.equal(p.auth, `Bearer ${TOKEN}`);
      assert.equal(p.url.origin + "/v1", PERF);
    }
    const d = g.requests.find((p) => p.url.pathname === "/v1/locations/222:fetchMultiDailyMetricsTimeSeries");
    assert.ok(d);
    assert.deepEqual(d.url.searchParams.getAll("dailyMetrics"), [...METRICAS]);
    assert.equal(d.url.searchParams.get("dailyRange.start_date.year"), "2026");
    assert.equal(d.url.searchParams.get("dailyRange.start_date.month"), "9");
    assert.equal(d.url.searchParams.get("dailyRange.start_date.day"), "25");
    assert.equal(d.url.searchParams.get("dailyRange.end_date.day"), "30");
    const k = g.requests.find((p) => p.url.pathname === "/v1/locations/222/searchkeywords/impressions/monthly");
    assert.ok(k);
    assert.equal(k.url.searchParams.get("monthlyRange.start_month.month"), "11");
    assert.equal(k.url.searchParams.get("monthlyRange.end_month.month"), "11");
    assert.equal(k.url.searchParams.get("pageSize"), "100");
  });

  it("sums the series, compares with the previous period and ignores what falls outside", async () => {
    const g = fakeGoogleClient(routes);
    const i = await readInsights(performanceClient({ token: TOKEN, local: LOCAL, fetch: g.f }), 30, TODAY);
    assert.deepEqual(i.atual, { vistas: 200, buscaCelular: 100, buscaComputador: 20, mapsCelular: 60, mapsComputador: 20, busca: 120, maps: 80, celular: 160, computador: 40, ligacoes: 7, rotas: 5, site: 3, mensagens: 0, reservas: 1, acoes: 16 });
    assert.equal(i.anterior.vistas, 50);
    assert.equal(i.anterior.ligacoes, 4);
    assert.equal(i.serie.length, 30);
    const dia10 = i.serie.find((p) => p.inicio === "2026-11-10");
    assert.equal(dia10?.vistas, 120);
    assert.deepEqual(dia10?.origins, { buscaCelular: 100, buscaComputador: 20, mapsCelular: 0, mapsComputador: 0 });
    assert.equal(i.vazio, false);
    assert.deepEqual(i.termMonths, { de: "2026-11", ate: "2026-11" });
    assert.equal(variation(i.atual.vistas, i.anterior.vistas), 300);
    assert.equal(variation(5, 0), null);
  });

  it("terms: value or ceiling, largest to smallest, without empty ones", async () => {
    const g = fakeGoogleClient(routes);
    const t = await performanceClient({ token: TOKEN, local: LOCAL, fetch: g.f }).termos("2026-11-01", "2026-11-30");
    assert.deepEqual(t, [
      { termo: "veterinário 24h", valor: 340, below: null },
      { termo: "pet shop", valor: 120, below: null },
      { termo: "banho e tosa perto de mim", valor: null, below: 15 },
    ]);
  });

  it("terms: follows nextPageToken to the end and cuts none", async () => {
    const total = 237;
    const all = Array.from({ length: total }, (_, ix) => ({ searchKeyword: `termo ${ix}`, insightsValue: ix % 5 === 0 ? { threshold: "15" } : { value: String(1000 - ix) } }));
    const g = fakeGoogleClient((u) => {
      const ini = Number(u.searchParams.get("pageToken") ?? 0);
      const tam = Number(u.searchParams.get("pageSize"));
      const end = ini + tam;
      return { corpo: { searchKeywordsCounts: all.slice(ini, end), ...(end < total ? { nextPageToken: String(end) } : {}) } };
    });
    const t = await performanceClient({ token: TOKEN, local: LOCAL, fetch: g.f }).termos("2026-09-01", "2026-11-30");
    assert.equal(g.requests.length, 3);
    assert.deepEqual(g.requests.map((p) => p.url.searchParams.get("pageToken")), [null, "100", "200"]);
    assert.ok(g.requests.every((p) => p.url.searchParams.get("pageSize") === "100"));
    assert.equal(t.length, total);
    assert.equal(new Set(t.map((x) => x.termo)).size, total);
    assert.equal(t.filter((x) => x.below === 15 && x.valor === null).length, 48);
    const i = buildInsights(Object.fromEntries(METRICAS.map((m) => [m, new Map<string, number>()])) as Parameters<typeof buildInsights>[0], t, 90, TODAY);
    assert.equal(i.termos.length, total);
  });

  it("terms: stops if Google repeats the token (no loop)", async () => {
    const g = fakeGoogleClient(() => ({ corpo: { searchKeywordsCounts: [{ searchKeyword: "x", insightsValue: { value: "1" } }], nextPageToken: "mesmo" } }));
    await performanceClient({ token: TOKEN, local: LOCAL, fetch: g.f }).termos("2026-11-01", "2026-11-30");
    assert.equal(g.requests.length, 2);
    assert.ok(MAX_TERM_PAGES >= 50);
  });

  it("origin: whole percentages that add up to 100", () => {
    assert.deepEqual(partes100([1969, 1160]), [63, 37]);
    const p = partes100([1, 1, 1]);
    assert.equal(p.reduce((a, b) => a + b, 0), 100);
    assert.deepEqual(partes100([0, 0]), [0, 0]);
  });

  it("ends on the last day Google reported and moves the comparison with it", async () => {
    const g = fakeGoogleClient((u) => (u.pathname.endsWith(":fetchMultiDailyMetricsTimeSeries") ? { corpo: steadyDays("2026-09-01", "2026-11-26", "2026-11-30") } : { corpo: TERMS }));
    const i = await readInsights(performanceClient({ token: TOKEN, local: LOCAL, fetch: g.f }), 30, TODAY);
    assert.deepEqual([i.inicio, i.fim], ["2026-10-28", "2026-11-26"]);
    assert.equal(i.atual.vistas, 300);
    assert.equal(i.anterior.vistas, 300);
    assert.equal(variation(i.atual.vistas, i.anterior.vistas), 0);
    assert.equal(i.serie.at(-1)?.vistas, 10);
  });

  it("moves the end back 7 days at most, so a real drop to zero still shows", async () => {
    const g = fakeGoogleClient((u) => (u.pathname.endsWith(":fetchMultiDailyMetricsTimeSeries") ? { corpo: steadyDays("2026-09-01", "2026-11-10", "2026-11-30") } : { corpo: TERMS }));
    const i = await readInsights(performanceClient({ token: TOKEN, local: LOCAL, fetch: g.f }), 30, TODAY);
    assert.equal(i.fim, "2026-11-30");
    assert.equal(i.atual.vistas, 100);
  });

  it("gives every bar of the chart the same number of days", async () => {
    for (const [days, bars, views] of [[90, 12, 70], [180, 25, 70], [365, 26, 140], [545, 38, 140]] as const) {
      const g = fakeGoogleClient((u) => (u.pathname.endsWith(":fetchMultiDailyMetricsTimeSeries") ? { corpo: steadyDays("2023-01-01", "2026-11-30", "2026-11-30") } : { corpo: TERMS }));
      const i = await readInsights(performanceClient({ token: TOKEN, local: LOCAL, fetch: g.f }), days, TODAY);
      assert.equal(i.serie.length, bars);
      assert.deepEqual([...new Set(i.serie.map((p) => p.vistas))], [views]);
      assert.ok(i.serie[0].inicio >= i.inicio);
    }
  });

  it("no data at all marks empty", () => {
    const empty = Object.fromEntries(METRICAS.map((m) => [m, new Map<string, number>()])) as Parameters<typeof buildInsights>[0];
    const i = buildInsights(empty, [], 90, TODAY);
    assert.equal(i.vazio, true);
  });

  it("errors become codes and the token does not show", async () => {
    const cases: Array<[Route, string]> = [
      [{ status: 401, corpo: { error: { message: "bad" } } }, "token"],
      [{ status: 403, corpo: { error: { message: "Business Profile Performance API has not been used in project 1", status: "PERMISSION_DENIED", details: [{ reason: "SERVICE_DISABLED" }] } } }, "api_desligada"],
      [{ status: 403, corpo: { error: { message: "denied" } } }, "permissao"],
      [{ status: 429, corpo: {} }, "limite"],
      [{ status: 500, corpo: {} }, "indisponivel"],
    ];
    for (const [route, code] of cases) {
      const g = fakeGoogleClient(() => route);
      await assert.rejects(readInsights(performanceClient({ token: TOKEN, local: LOCAL, fetch: g.f }), 30, TODAY), (e: unknown) => {
        assert.ok(e instanceof PerformanceError);
        assert.equal(e.code, code);
        assert.equal(String(e.message).includes(TOKEN), false);
        return true;
      });
    }
    const dropped = performanceClient({ token: TOKEN, local: LOCAL, fetch: () => Promise.reject(new Error(TOKEN)) });
    await assert.rejects(dropped.termos("2026-11-01", "2026-11-30"), (e: unknown) => e instanceof PerformanceError && e.code === "indisponivel" && !e.message.includes(TOKEN));
    assert.throws(() => performanceClient({ token: TOKEN, local: "locations/222" }), PerformanceError);
  });

  it("read only: the client has no POST, PATCH or DELETE", () => {
    const source = readFileSync(new URL("./performance-api.ts", import.meta.url), "utf8");
    assert.doesNotMatch(source, /"POST"|"PATCH"|"DELETE"|"PUT"/);
    assert.doesNotMatch(source, /dataforseo/i);
  });

  it("the screen is open to non-admins and is in the normal menu", () => {
    const admin = readFileSync(new URL("../../features/admin/admin.ts", import.meta.url), "utf8");
    const menu = readFileSync(new URL("../../features/shell/sidebar.tsx", import.meta.url), "utf8");
    const open = admin.slice(admin.indexOf("PUBLIC_ROUTES"));
    assert.match(open, /"\/app\/insights"/);
    const normal = menu.slice(menu.indexOf("function navGroups"), menu.indexOf("export function Sidebar"));
    assert.match(normal, /href: "\/app\/insights"/);
  });
});
