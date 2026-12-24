import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { bandOf, countBands, focusOf, isNewLink, missingSites, pathOf, strongestFirst } from "./board";
import { placeSites } from "./orbit";
import type { Backlink, BacklinksReading, OrganicOverview } from "./read";

const link = (domain: string, strength: number | null, more: Partial<Backlink> = {}): Backlink => ({ domain, url: `https://${domain}/a`, target: "https://mine.example/", anchor: "", dofollow: true, strength, firstSeen: null, spam: null, ...more });
const reading = (items: Backlink[], more: Partial<BacklinksReading> = {}): BacklinksReading => ({ authority: 20, backlinks: items.length, domains: items.length, nofollowDomains: 0, broken: 0, spam: null, since: null, items, ...more });
const organic = (more: Partial<OrganicOverview> = {}): OrganicOverview => ({ traffic: 100, keywords: 20, top3: 1, top10: 5, usdValue: 10, newKeywords: 3, lostKeywords: 1, paidKeywords: 0, ...more });
const many = (total: number, strength: (index: number) => number) => Array.from({ length: total }, (_, index) => link(`site${index}.example`, strength(index)));

describe("strength of the sites that link", () => {
  it("splits the strength in three bands, and an unknown strength is weak", () => {
    assert.deepEqual([null, 0, 29, 30, 59, 60, 100].map(bandOf), ["weak", "weak", "weak", "medium", "medium", "strong", "strong"]);
    assert.deepEqual(countBands([link("a.example", 70), link("b.example", 10), link("c.example", null)]), { strong: 1, medium: 0, weak: 2 });
    assert.deepEqual(strongestFirst([link("a.example", null), link("b.example", 10), link("c.example", 90)]).map((item) => item.domain), ["c.example", "b.example", "a.example"]);
  });

  it("calls a link new for 90 days before the analysis", () => {
    const readAt = new Date("2026-12-20T00:00:00Z");
    assert.equal(isNewLink(new Date("2026-10-01T00:00:00Z"), readAt), true);
    assert.equal(isNewLink(new Date("2026-08-01T00:00:00Z"), readAt), false);
    assert.equal(isNewLink(null, readAt), false);
  });

  it("shows only the path of a page of the same site", () => {
    assert.equal(pathOf("https://www.mine.example/a?b=1", "mine.example"), "/a?b=1");
    assert.equal(pathOf("https://shop.mine.example/", "mine.example"), "shop.mine.example/");
  });
});

describe("sites that link to others and not to yours", () => {
  const own = { domain: "mine.example", backlinks: reading([link("shared.example", 50)]) };
  const rival = (items: Backlink[]) => ({ domain: "rival.example", backlinks: reading(items) });

  it("leaves out sites you already have, weak ones, nofollow ones, spam and the compared sites", () => {
    const found = missingSites(own, [
      rival([link("shared.example", 50), link("weak.example", 10), link("nofollow.example", 80, { dofollow: false }), link("spam.example", 80, { spam: 45 }), link("mine.example", 80), link("good.example", 40)]),
      { domain: "other.example", backlinks: reading([link("good.example", 40), link("best.example", 90), link("rival.example", 70)]) },
    ]);
    assert.deepEqual(found.map((item) => item.domain), ["best.example", "good.example"]);
  });

  it("says nothing when the list of your site is cut or did not come back", () => {
    const others = [rival([link("good.example", 40)])];
    assert.deepEqual(missingSites({ domain: "mine.example", backlinks: reading(many(50, () => 5)) }, others), []);
    assert.deepEqual(missingSites({ domain: "mine.example", backlinks: reading([], { domains: 12 }) }, others), []);
    assert.deepEqual(missingSites({ domain: "mine.example", backlinks: null }, others), []);
    assert.equal(missingSites({ domain: "mine.example", backlinks: reading([]) }, others).length, 1);
  });
});

describe("where to start", () => {
  it("shows at most three steps, the most useful first", () => {
    const own = { domain: "mine.example", backlinks: reading([link("a.example", 50)], { broken: 2, spam: 70 }) };
    const others = [{ domain: "rival.example", backlinks: reading([link("good.example", 40)]) }];
    assert.deepEqual(focusOf({ own, others, organic: organic({ lostKeywords: 9 }) }).map((item) => item.kind), ["gap", "broken", "few"]);
  });

  it("is empty when nothing needs work, and when the links were not read", () => {
    const healthy = { domain: "mine.example", backlinks: reading(many(20, () => 40)) };
    assert.deepEqual(focusOf({ own: healthy, others: [], organic: organic() }), []);
    assert.deepEqual(focusOf({ own: { domain: "mine.example", backlinks: null }, others: [], organic: null }), []);
  });
});

describe("map of the sites that link", () => {
  it("places all 50 links inside the map without one on top of another", () => {
    for (const strength of [(index: number) => 90 - index, () => 5, () => 95, () => 45]) {
      const { named, dots } = placeSites(many(50, strength));
      const all = [...named, ...dots];
      assert.equal(named.length, 6);
      assert.equal(dots.length, 44);
      for (const site of all) assert.ok(site.x > 0 && site.x < 100 && site.y > 0 && site.y < 100, `${site.x} ${site.y}`);
      assert.equal(new Set(all.map((site) => `${site.x.toFixed(1)} ${site.y.toFixed(1)}`)).size, 50);
    }
  });

  it("puts a stronger site closer to the center", () => {
    const { named } = placeSites([link("a.example", 90), link("b.example", 45), link("c.example", 5)]);
    const distance = named.map((site) => Math.hypot(site.x - 50, site.y - 50));
    assert.ok(distance[0]! < distance[1]! && distance[1]! < distance[2]!);
  });
});
