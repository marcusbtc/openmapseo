import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { BUSINESS_PROFILE_SCOPE, SEARCH_CONSOLE_SCOPE } from "@/platform/google-connection/oauth-targets";

import { searchConsoleClient, scCode, highlights, SearchConsoleError, chooseProperty, scWindows, mergeSearches, readSearchConsole, SC, weeks, type ScRow } from "./search-console-api";

const TOKEN = "ya29.token-de-teste-nao-real";
const TODAY = new Date("2026-12-13T15:00:00Z");
const row = (key: string | null, clicks: number, impressions: number, rank = 5): ScRow => ({
  keys: key === null ? [] : [key],
  clicks,
  impressions,
  ctr: impressions ? clicks / impressions : 0,
  rank: rank,
});

describe("Search Console: login Google", () => {
  it("Connect with Google Business also asks for Search Console, read only, and it can be turned off", () => {
    assert.equal(SEARCH_CONSOLE_SCOPE, "https://www.googleapis.com/auth/webmasters.readonly");
    assert.equal(BUSINESS_PROFILE_SCOPE, "https://www.googleapis.com/auth/business.manage");
    const oauth = readFileSync(new URL("../google-connection/oauth.ts", import.meta.url), "utf8");
    assert.match(oauth, /scope: googleScopes\(\)/);
    assert.match(oauth, /env\("GOOGLE_SEARCH_CONSOLE"\) !== "0"/);
    assert.match(oauth, /grantedScopes\.includes\("business\.manage"\)/);
  });
});

describe("Search Console: site property", () => {
  const props = [
    { url: "https://outro.com/", permission: "siteOwner" },
    { url: "http://www.petshop.com.br/", permission: "siteFullUser" },
    { url: "https://www.petshop.com.br/", permission: "siteRestrictedUser" },
    { url: "sc-domain:naoverificado.com", permission: "siteUnverifiedUser" },
  ];

  it("prefers the domain one, then https, then http; ignores an unverified one", () => {
    assert.equal(chooseProperty(props, "https://petshop.com.br/contato")?.url, "https://www.petshop.com.br/");
    assert.equal(chooseProperty([...props, { url: "sc-domain:petshop.com.br", permission: "siteOwner" }], "petshop.com.br")?.url, "sc-domain:petshop.com.br");
    assert.equal(chooseProperty([{ url: "sc-domain:petshop.com.br", permission: "siteOwner" }], "loja.petshop.com.br")?.url, "sc-domain:petshop.com.br");
    assert.equal(chooseProperty(props, "naoverificado.com"), null);
    assert.equal(chooseProperty(props, null), null);
    assert.equal(chooseProperty(props, "petshop.com"), null);
  });
});

describe("Search Console: periods and math", () => {
  it("28 days up to 3 days ago, the previous 28 and 12 weeks", () => {
    assert.deepEqual(scWindows(TODAY), {
      start: "2026-11-13",
      end: "2026-12-10",
      previousStart: "2026-10-16",
      previousEnd: "2026-11-12",
      weeksStart: "2026-09-18",
    });
  });

  it("groups the days into 12 weeks; a day outside the window does not count", () => {
    const s = weeks([row("2026-09-18", 2, 10), row("2026-09-24", 3, 10), row("2026-09-25", 7, 20), row("2026-12-10", 1, 1), row("2026-12-11", 99, 99)], "2026-09-18");
    assert.equal(s.length, 12);
    assert.deepEqual(s[0], { start: "2026-09-18", clicks: 5, impressions: 20 });
    assert.deepEqual(s[1], { start: "2026-09-25", clicks: 7, impressions: 20 });
    assert.equal(s[11].clicks, 1);
  });

  it("worth a look: many impressions with few clicks and whoever dropped 3+ positions", () => {
    const b = mergeSearches(
      [row("banho e tosa", 1, 400, 4), row("pet shop", 50, 300, 2), row("ração", 5, 40, 12), row("nova", 1, 60, 30)],
      [row("banho e tosa", 3, 300, 3.5), row("pet shop", 40, 280, 2.2), row("ração", 6, 50, 6)],
    );
    assert.equal(b[3].positionBefore, null);
    const d = highlights(b);
    assert.deepEqual(
      d.map((x) => [x.type, x.search]),
      [
        ["pouco_clique", "banho e tosa"],
        ["perdeu_posicao", "ração"],
      ],
    );
  });
});

describe("Search Console: calls to Google", () => {
  it("lists properties and queries with the token, without anything going to the real Google", async () => {
    const requests: Array<{ method: string; url: string; body: Record<string, unknown> | null; auth: string }> = [];
    const f = async (url: string, init: RequestInit) => {
      const body = init.body ? (JSON.parse(String(init.body)) as Record<string, unknown>) : null;
      requests.push({ method: init.method ?? "GET", url, body: body, auth: (init.headers as Record<string, string>).Authorization });
      if (url.endsWith("/sites")) return new Response(JSON.stringify({ siteEntry: [{ siteUrl: "sc-domain:petshop.com.br", permissionLevel: "siteOwner" }, { permissionLevel: "x" }] }));
      const dims = (body?.dimensions as string[] | undefined) ?? [];
      const rows =
        dims[0] === "date"
          ? [{ keys: ["2026-12-01"], clicks: 4, impressions: 40, ctr: 0.1, position: 3 }]
          : dims[0] === "query"
            ? [{ keys: ["pet shop"], clicks: 10, impressions: 100, ctr: 0.1, position: 2 }]
            : dims[0] === "page"
              ? [
                  { keys: ["https://petshop.com.br/"], clicks: 10, impressions: 100, ctr: 0.1, position: 2 },
                  { keys: ["https://petshop.com.br/x"], clicks: 0, impressions: 0, ctr: 0, position: 0 },
                ]
              : [{ clicks: body?.startDate === "2026-11-13" ? 10 : 8, impressions: 100, ctr: 0.1, position: 2 }];
      return new Response(JSON.stringify({ rows }));
    };
    const c = searchConsoleClient({ token: TOKEN, fetch: f });
    assert.deepEqual(await c.properties(), [{ url: "sc-domain:petshop.com.br", permission: "siteOwner" }]);
    const data = await readSearchConsole(c, "sc-domain:petshop.com.br", TODAY);
    assert.equal(data.totals.clicks, 10);
    assert.equal(data.previous.clicks, 8);
    assert.equal(data.weeks.reduce((s, x) => s + x.clicks, 0), 4);
    assert.equal(data.searches[0].search, "pet shop");
    assert.equal(data.pagesWithImpressions, 1);
    const query = requests.find((p) => p.method === "POST")!;
    assert.equal(query.url, `${SC}/sites/sc-domain%3Apetshop.com.br/searchAnalytics/query`);
    assert.equal(query.body?.dataState, "final");
    assert.ok(requests.every((p) => p.auth === `Bearer ${TOKEN}`));
    assert.equal(requests.length, 8);
  });

  it("a scope error becomes 'escopo' (asks to connect again); a dropped network becomes 'indisponivel'", async () => {
    const body = { error: { code: 403, status: "PERMISSION_DENIED", details: [{ reason: "ACCESS_TOKEN_SCOPE_INSUFFICIENT" }] } };
    assert.equal(scCode(403, body), "escopo");
    assert.equal(scCode(403, { error: { status: "PERMISSION_DENIED", details: [{ reason: "SERVICE_DISABLED" }] } }), "api_desligada");
    assert.equal(scCode(401, {}), "token");
    assert.equal(scCode(401, body), "token");
    const c = searchConsoleClient({ token: TOKEN, fetch: async () => new Response(JSON.stringify(body), { status: 403 }) });
    await assert.rejects(c.properties(), (e: unknown) => e instanceof SearchConsoleError && e.code === "escopo");
    const offlineClient = searchConsoleClient({ token: TOKEN, fetch: async () => { throw new Error("rede"); } });
    await assert.rejects(offlineClient.properties(), (e: unknown) => e instanceof SearchConsoleError && e.code === "indisponivel");
  });
});
