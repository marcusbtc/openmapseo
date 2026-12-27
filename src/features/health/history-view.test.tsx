import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createTranslator, type Messages } from "next-intl";
import { Children, isValidElement, type ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { buildScreen, parseProfile, rawSampleProfile } from "./health";
import { ScoreLine, ScoreTable, type ChartPoint } from "./history-chart";
import { ComparisonCard } from "./history-compare";
import { compareReadings, storedReading, type HistoryPage } from "./history-model";
import { OlderReading, PastReadingNotice, ReadingHistory } from "./history-view";
import { HealthScreenContent } from "./screen";
import type { Translate } from "./types";

const messages = JSON.parse(readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8")) as Messages;
const t = createTranslator({ locale: "en", messages, namespace: "app.health" }) as unknown as Translate;
const ts = createTranslator({ locale: "en", messages, namespace: "app.status" }) as unknown as Translate;

const at = (day: number) => new Date(Date.UTC(2026, 11, day, 15, 30));
const row = (id: string, day: number, profile: unknown, score = 50) => storedReading({ id, readAt: at(day), score, profileJson: JSON.stringify(profile) });

const points: ChartPoint[] = [
  { key: "r1", at: at(1).getTime(), score: 60, label: "Dec 1", title: "Dec 1, 12:30", href: "/app/health?reading=r1" },
  { key: "r2", at: at(9).getTime(), score: 74, label: "Dec 9", title: "Dec 9, 12:30", href: "/app/health", current: true },
];

const page = (rows: HistoryPage["rows"], total = rows.length, current = 1, pages = 1): HistoryPage => ({ total, page: current, pages, rows });

describe("the score chart of past readings", () => {
  it("links every point to its reading with a label for the keyboard and screen readers", () => {
    const html = renderToStaticMarkup(<ScoreLine points={points} t={t} width={560} className="x" />);
    assert.match(html, /<a href="\/app\/health\?reading=r1" class="health-dot-link" aria-label="Open the reading of Dec 1, 12:30, score 60">/);
    assert.match(html, /aria-current="page"/);
    assert.match(html, /<polyline/);
    assert.doesNotMatch(html, /legend/i);
  });

  it("draws the focus ring around a chart point reached with the keyboard", () => {
    const css = readFileSync(new URL("./history.css", import.meta.url), "utf8");
    assert.match(css, /\.health-dot-link:focus-visible \.health-dot-hit \{[^}]*stroke: var\(--focus-ring\);[^}]*stroke-width: var\(--focus-width\);/);
  });

  it("offers the same points as a table with links", () => {
    const html = renderToStaticMarkup(<ScoreTable points={points} t={t} />);
    assert.match(html, /<summary>Show as a table<\/summary>/);
    assert.match(html, /<a href="\/app\/health\?reading=r1">Dec 1, 12:30<\/a><\/th><td>60<\/td>/);
    assert.ok(html.indexOf("Dec 9") < html.indexOf("Dec 1,"));
  });

  it("puts the linked chart and the history into the health screen", () => {
    const parsed = parseProfile(rawSampleProfile);
    assert.ok(parsed.ok);
    const html = renderToStaticMarkup(
      <HealthScreenContent screen={buildScreen(parsed.profile, [], "leitura")} t={t} ts={ts} locale="en" readAt={at(1)} reading={null} storage="x" points={points} notice={<p data-test="notice" />} history={<p data-test="history" />} />,
    );
    assert.match(html, /health-dot-link/);
    assert.match(html, /data-health="chart-table"/);
    assert.ok(html.indexOf('data-test="notice"') < html.indexOf('data-test="history"'));
  });
});

describe("the list of past readings", () => {
  const rows: HistoryPage["rows"] = [
    { id: "r3", readAt: at(9), score: 74, delta: 5, changed: ["servicos", "fotos"], older: false },
    { id: "r2", readAt: at(5), score: 69, delta: 0, changed: [], older: false },
    { id: "r1", readAt: at(1), score: 69, delta: null, changed: null, older: true },
  ];
  const options = rows.map(({ id, readAt, score }) => ({ id, readAt, score }));

  it("shows date and time, score and what changed, and links each reading by its address", () => {
    const html = renderToStaticMarkup(<ReadingHistory history={page(rows)} options={options} address={{ business: "b1" }} openId="r2" latestId="r3" t={t} locale="en" />);
    assert.match(html, /<a class="health-history-date" href="\/app\/health\?business=b1">/);
    assert.match(html, /href="\/app\/health\?business=b1&amp;reading=r2"/);
    assert.match(html, /\+5 points · Services, Photos/);
    assert.match(html, /Same score · no check changed/);
    assert.match(html, /First reading/);
    assert.match(html, /3 readings saved/);
    assert.match(html, /<li aria-current="true">/);
    assert.match(html, />Latest</);
    assert.match(html, /name="business" value="b1"/);
    assert.match(html, /<select class="oml-in" name="from">/);
    assert.match(html, /<option value="r2" selected="">/);
  });

  it("pages long lists", () => {
    const html = renderToStaticMarkup(<ReadingHistory history={page(rows, 45, 2, 3)} options={options} address={{}} openId={null} latestId="r9" t={t} locale="en" />);
    assert.match(html, /href="\/app\/health">Newer readings/);
    assert.match(html, /href="\/app\/health\?page=3">Older readings/);
    assert.match(html, /Page 2 of 3/);
  });

  it("keeps the open reading or comparison while paging and keeps the page when opening a row", () => {
    const opened = renderToStaticMarkup(<ReadingHistory history={page(rows, 45, 2, 3)} options={options} address={{}} openId="r2" latestId="r3" t={t} locale="en" />);
    assert.match(opened, /href="\/app\/health\?reading=r2">Newer readings/);
    assert.match(opened, /href="\/app\/health\?reading=r2&amp;page=3">Older readings/);
    assert.match(opened, /<a class="health-history-date" href="\/app\/health\?reading=r1&amp;page=2">/);
    assert.match(opened, /<a class="health-history-date" href="\/app\/health\?page=2">/);
    const compared = renderToStaticMarkup(<ReadingHistory history={page(rows, 45, 1, 3)} options={options} address={{}} openId={null} latestId="r3" compare={{ from: "r1", to: "r3" }} t={t} locale="en" />);
    assert.match(compared, /href="\/app\/health\?from=r1&amp;to=r3&amp;page=2">Older readings/);
  });

  it("explains that one reading has nothing to compare yet", () => {
    const html = renderToStaticMarkup(<ReadingHistory history={page(rows.slice(0, 1))} options={options.slice(0, 1)} address={{}} openId="r3" latestId="r3" t={t} locale="en" />);
    assert.match(html, /data-health="history-empty"/);
    assert.doesNotMatch(html, /<form/);
  });
});

function formKey(node: ReactNode): string | null {
  for (const child of Children.toArray(node)) {
    if (!isValidElement<{ children?: ReactNode; options?: unknown }>(child)) continue;
    const found = child.props.options ? child.key : formKey(child.props.children);
    if (found) return found;
  }
  return null;
}

describe("the comparison form when the business changes", () => {
  it("starts again with the readings of the business on the screen", () => {
    const rows: HistoryPage["rows"] = [
      { id: "r2", readAt: at(9), score: 74, delta: 5, changed: ["servicos", "fotos"], older: false },
      { id: "r1", readAt: at(1), score: 69, delta: null, changed: null, older: false },
    ];
    const keyFor = (business: string) => formKey(ReadingHistory({ history: page(rows), options: rows, address: { business }, openId: "r2", latestId: "r2", t, locale: "en" }));
    assert.match(String(keyFor("b1")), /b1/);
    assert.notEqual(keyFor("b1"), keyFor("b2"));
  });
});

describe("a past reading and a comparison", () => {
  it("says which date the open reading is from and links back to the latest", () => {
    const html = renderToStaticMarkup(<PastReadingNotice readAt={at(1)} latestHref="/app/health" locale="en" t={t} />);
    assert.match(html, /This is the reading of Dec 1, 12:30 PM\. It is not the latest\./);
    assert.match(html, /<a href="\/app\/health">Open the latest reading<\/a>/);
  });

  it("names the checks an older reading did not save instead of inventing them", () => {
    const { services: _services, attributes: _attributes, ...older } = rawSampleProfile;
    const html = renderToStaticMarkup(<OlderReading reading={row("o", 1, older, 61)} t={t} ts={ts} locale="en" latestHref="/app/health" />);
    assert.match(html, /These checks were not saved: Services, Attributes\./);
    assert.match(html, /<strong>61<\/strong>/);
    assert.match(html, /Phone/);
    assert.doesNotMatch(html, /Services<\/span>/);
  });

  it("says an older reading is the latest when it is the newest one, without a link to itself", () => {
    const { services: _services, ...older } = rawSampleProfile;
    const html = renderToStaticMarkup(<OlderReading reading={row("o", 1, older, 61)} t={t} ts={ts} locale="en" latestHref={null} />);
    assert.match(html, /This is the reading of Dec 1, 12:30 PM, the latest one\./);
    assert.doesNotMatch(html, /It is not the latest/);
    assert.doesNotMatch(html, /Open the latest reading/);
    assert.match(html, /These checks were not saved: Services\./);
  });

  it("shows the score, points gained and lost, and each check that changed", () => {
    const before = row("a", 1, { ...rawSampleProfile, phone: null });
    const after = row("b", 9, { ...rawSampleProfile, services: ["Bath", "Grooming", "Hotel"] });
    const comparison = compareReadings(before, after);
    const html = renderToStaticMarkup(<ComparisonCard comparison={comparison} t={t} ts={ts} locale="en" latestHref="/app/health" />);
    assert.match(html, new RegExp(`Score ${before.score} to ${after.score}`));
    assert.match(html, new RegExp(`${comparison.gained} points gained · 0 points lost`));
    assert.match(html, /2 checks changed/);
    assert.match(html, /<th scope="row">Phone<\/th><td><span class="health-check-state" data-state="missing">Missing<\/span><\/td><td><span class="health-check-state" data-state="ok">Ok<\/span>/);
    assert.match(html, /9 checks did not change/);
  });
});
