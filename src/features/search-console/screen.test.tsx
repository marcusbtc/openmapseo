import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createTranslator, NextIntlClientProvider, type Messages } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";

import type { ScData } from "@/platform/google-business/search-console-api";

import { hasNumbers, metricOf, pageName, percentChange, periodsOf, placesGained, propertyName, searchConsoleLink } from "./model";
import { Results } from "./results";
import type { SearchConsoleTexts } from "./texts";

const LOCALES = ["en", "pt-BR", "es"] as const;
type Locale = (typeof LOCALES)[number];

const messagesOf = (locale: Locale) => JSON.parse(readFileSync(new URL(`../../../messages/${locale}.json`, import.meta.url), "utf8")) as Messages;
const textsOf = (locale: Locale) => createTranslator({ locale, messages: messagesOf(locale), namespace: "app.searchConsole" }) as unknown as SearchConsoleTexts;

const PROPERTY = "sc-domain:bakery.example";
const DAY = 86_400_000;
const weekStart = (index: number) => new Date(Date.parse("2026-09-18T00:00:00Z") + index * 7 * DAY).toISOString().slice(0, 10);

function data(partial: Partial<ScData> = {}): ScData {
  const searches = Array.from({ length: 7 }, (_, index) => ({ busca: `search ${index}`, cliques: 20 - index, impressions: 100, ctr: 0.1, posicao: 4, positionBefore: index === 0 ? 6.5 : 4.2 }));
  return {
    property: PROPERTY,
    periodo: { inicio: "2026-11-13", fim: "2026-12-10" },
    totals: { cliques: 120, impressions: 3000, ctr: 0.04, posicao: 6.2 },
    anterior: { cliques: 100, impressions: 3000, ctr: 0.033, posicao: 7 },
    weeks: Array.from({ length: 12 }, (_, index) => ({ inicio: weekStart(index), cliques: index + 1, impressions: 100 })),
    buscas: searches,
    paginas: [{ pagina: "https://bakery.example/", cliques: 80, impressions: 900, posicao: 3 }],
    pagesWithImpressions: 1,
    highlights: [],
    focus: [{ kind: "fewClicks", search: { ...searches[1]!, busca: "bread shop", cliques: 0 }, page: "https://bakery.example/bread" }],
    ...partial,
  };
}

const silent = (partial: Partial<ScData> = {}) =>
  data({ totals: { cliques: 0, impressions: 40, ctr: 0, posicao: 9 }, weeks: data().weeks.map((week) => ({ ...week, cliques: 0 })), ...partial });

const render = (value: ScData, locale: Locale = "en") =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={messagesOf(locale)}>
      <Results data={value} t={textsOf(locale)} locale={locale} />
    </NextIntlClientProvider>,
  );

describe("Search Console: numbers of the screen", () => {
  it("splits the 12 weeks into three periods, and the last one is the 28 days of the total", () => {
    const periods = periodsOf(data().weeks, "clicks");
    assert.deepEqual(
      periods.map(({ name, start, end, total }) => [name, start, end, total]),
      [
        ["older", "2026-09-18", "2026-10-15", 10],
        ["before", "2026-10-16", "2026-11-12", 26],
        ["now", "2026-11-13", "2026-12-10", 42],
      ],
    );
  });

  it("counts impressions while the website has no clicks", () => {
    assert.equal(metricOf(data()), "clicks");
    assert.equal(metricOf(silent()), "impressions");
    assert.equal(periodsOf(silent().weeks, "impressions")[2]!.total, 400);
  });

  it("knows when Google never showed the website", () => {
    const never = silent({ totals: { cliques: 0, impressions: 0, ctr: 0, posicao: 0 }, weeks: silent().weeks.map((week) => ({ ...week, impressions: 0 })) });
    assert.equal(hasNumbers(never), false);
    assert.equal(hasNumbers(silent()), true);
  });

  it("compares with the period before only when there was one", () => {
    assert.equal(percentChange(120, 100), 20);
    assert.equal(percentChange(1000, 1003), 0);
    assert.equal(percentChange(5, 0), null);
    assert.equal(placesGained(4, 6.5), 2.5);
    assert.equal(placesGained(4, null), 0);
  });

  it("names a page by its path, and by its host when it is on another one", () => {
    assert.equal(pageName("https://www.bakery.example/", PROPERTY), null);
    assert.equal(pageName("https://bakery.example/p%C3%A3o?size=2", PROPERTY), "/pão?size=2");
    assert.equal(pageName("https://blog.bakery.example/", PROPERTY), "blog.bakery.example");
    assert.equal(pageName("https://bakery.example/bread", "https://www.bakery.example/"), "/bread");
    assert.equal(pageName("https://bakery.example/%E0%A4%A", PROPERTY), "/%E0%A4%A");
    assert.equal(propertyName(PROPERTY), "bakery.example");
    assert.equal(searchConsoleLink(PROPERTY), "https://search.google.com/search-console/performance/search-analytics?resource_id=sc-domain%3Abakery.example");
  });
});

describe("Search Console: screen", () => {
  it("opens with five searches and keeps the rest behind a button", () => {
    const html = render(data());
    assert.match(html, /search 4/);
    assert.doesNotMatch(html, /search 5/);
    assert.match(html, /Show 2 more/);
  });

  it("shows the change of the clicks and links the page of each search to improve", () => {
    const html = render(data());
    assert.match(html, /20% more than the 28 days before/);
    assert.match(html, /href="https:\/\/bakery\.example\/bread"/);
    assert.match(html, /with no clicks/);
    assert.match(html, /Home page/);
  });

  it("marks a search only when it moved a whole place or more", () => {
    const html = render(data());
    assert.equal(html.match(/up 2\.5/g)?.length, 1);
    assert.doesNotMatch(html, /up 0\.2/);
  });

  it("renders in the three languages, with and without clicks", () => {
    for (const locale of LOCALES) {
      for (const value of [data(), silent({ focus: [], buscas: [], paginas: [] })]) {
        assert.doesNotMatch(render(value, locale), /app\.searchConsole|\{[a-z]+[,}]/, locale);
      }
    }
  });
});
