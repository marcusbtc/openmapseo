import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { analyzeCrawl, diffCrawls, schemaHours, scoreOf, type CrawlProfile } from "./checks";
import { clampPages, crawlSite, pageKey, type FetchAnswer } from "./crawl";
import { readPage } from "./page";
import { parseRobots } from "./robots";

const SCHEMA = JSON.stringify({
  "@context": "https://schema.org",
  "@type": "Bakery",
  name: "Padaria Bella",
  telephone: "+55 11 4000-1000",
  address: { "@type": "PostalAddress", streetAddress: "Rua Augusta, 100", addressLocality: "São Paulo", postalCode: "01000-000" },
  geo: { latitude: -23.55, longitude: -46.65 },
  openingHoursSpecification: [{ dayOfWeek: ["Monday", "Tuesday"], opens: "08:00", closes: "18:00" }],
});

const page = (title: string, body: string, head = "") => `<html><head><title>${title}</title><meta name="description" content="${title} description">${head}</head><body>${body}</body></html>`;

const SITE: Record<string, { status?: number; body: string; type?: string }> = {
  "https://bella.example/": {
    body: page(
      "Padaria Bella | Bakery in São Paulo",
      `<h1>Padaria Bella</h1><p>Rua Augusta, 100 - São Paulo</p><a href="tel:+551140001000">Call</a>
       <a href="/bolos">Bolos</a><a href="/contato">Contato</a><a href="/quebrada">Old</a><a href="/privado/x">Private</a>
       <a href="https://other.example/">Partner</a><a href="/menu.pdf">Menu</a>
       <iframe src="https://www.google.com/maps/embed?pb=1"></iframe><img src="/a.jpg"><img src="/b.jpg" alt="Bread">`,
      `<script type="application/ld+json">${SCHEMA}</script><link rel="canonical" href="https://bella.example/">`,
    ),
  },
  "https://bella.example/bolos": { body: page("Bolos | Padaria Bella", `<h1>Bolos</h1><h1>Encomendas</h1><img src="http://cdn.example/x.jpg" alt="x"><a href="/">Home</a><a href="tel:1133334444">Other</a>`) },
  "https://bella.example/contato": { body: page("Padaria Bella | Bakery in São Paulo", `<p>no heading</p><script type="application/ld+json">{bad json</script>`, `<meta name="robots" content="noindex">`) },
  "https://bella.example/quebrada": { status: 404, body: "not found" },
};

function fakeFetcher(calls: string[]) {
  return async (url: string): Promise<FetchAnswer> => {
    calls.push(url);
    const hit = SITE[url];
    if (!hit) return { url, status: 404, contentType: "text/html", body: "", ms: 5 };
    return { url, status: hit.status ?? 200, contentType: hit.type ?? "text/html; charset=utf-8", body: hit.body, ms: 20 };
  };
}

const PROFILE: CrawlProfile = {
  name: "Padaria Bella",
  phone: "(11) 4000-1000",
  address: "Rua Augusta, 100 - Consolação, São Paulo - SP",
  city: "São Paulo",
  latitude: -23.5505,
  longitude: -46.6505,
  hours: ["MONDAY 08:00-18:00", "TUESDAY 08:00-19:00"],
  services: ["Bolos", "Pão de queijo"],
  cities: ["São Paulo", "Osasco"],
};

const noWait = async () => {};

describe("site crawl: robots.txt", () => {
  it("follows the most specific rule for our crawler or for every crawler", () => {
    const robots = parseRobots("User-agent: *\nDisallow: /privado/\nAllow: /privado/aberto\nCrawl-delay: 2\n\nUser-agent: Googlebot\nDisallow: /\n");
    assert.equal(robots.allowed("/privado/x"), false);
    assert.equal(robots.allowed("/privado/aberto/1"), true);
    assert.equal(robots.allowed("/bolos"), true);
    assert.equal(robots.delaySeconds, 2);
    const own = parseRobots("User-agent: *\nDisallow:\n\nUser-agent: OpenMapSEO-Crawler\nDisallow: /*.php$\n");
    assert.equal(own.allowed("/index.php"), false);
    assert.equal(own.allowed("/index.php?x=1"), true);
    assert.equal(parseRobots(null).allowed("/anything"), true);
  });
});

describe("site crawl: pages", () => {
  it("reads the title, description, headings, links, images, phones, map and schema of a page", () => {
    const facts = readPage({ url: "https://bella.example/", status: 200, ms: 10, contentType: "text/html", body: SITE["https://bella.example/"]!.body });
    assert.equal(facts.title, "Padaria Bella | Bakery in São Paulo");
    assert.deepEqual(facts.h1, ["Padaria Bella"]);
    assert.equal(facts.canonical, "https://bella.example/");
    assert.equal(facts.images, 2);
    assert.deepEqual(facts.imagesWithoutAlt, ["https://bella.example/a.jpg"]);
    assert.deepEqual(facts.phones, ["+551140001000"]);
    assert.equal(facts.map, true);
    assert.deepEqual(facts.places[0]?.hours, ["Monday 08:00-18:00", "Tuesday 08:00-18:00"]);
    assert.ok(facts.links.includes("https://other.example/"));
    const mixed = readPage({ url: "https://bella.example/bolos", status: 200, ms: 1, contentType: "text/html", body: SITE["https://bella.example/bolos"]!.body });
    assert.deepEqual(mixed.mixed, ["http://cdn.example/x.jpg"]);
  });

  it("reads schema hours written in either form", () => {
    assert.deepEqual(schemaHours(["Mo-We 09:00-17:00", "MONDAY 8:00-18:00"]), ["MONDAY 08:00-18:00", "MONDAY 09:00-17:00", "TUESDAY 09:00-17:00", "WEDNESDAY 09:00-17:00"]);
  });
});

describe("site crawl: crawling", () => {
  it("stays on the site, skips files and what robots.txt blocks, and never goes past the page limit", async () => {
    const calls: string[] = [];
    const robots = parseRobots("User-agent: *\nDisallow: /privado/\n");
    const crawl = await crawlSite("https://bella.example/", fakeFetcher(calls), { maxPages: 50, robots, wait: noWait });
    assert.deepEqual([...calls].sort(), ["https://bella.example/", "https://bella.example/bolos", "https://bella.example/contato", "https://bella.example/quebrada"]);
    assert.equal(crawl.robotsBlocked, 1);
    assert.equal(crawl.pages.find((p) => p.url.endsWith("/quebrada"))?.from, "https://bella.example/");
    const limited = await crawlSite("https://bella.example/", fakeFetcher([]), { maxPages: 2, robots, wait: noWait });
    assert.equal(limited.pages.length, 2);
  });

  it("runs at most two requests at a time", async () => {
    let open = 0;
    let most = 0;
    const slow = async (url: string): Promise<FetchAnswer> => {
      open += 1;
      most = Math.max(most, open);
      await new Promise((r) => setTimeout(r, 5));
      open -= 1;
      return fakeFetcher([])(url);
    };
    await crawlSite("https://bella.example/", slow, { maxPages: 10, robots: parseRobots(null), wait: async () => new Promise((r) => setTimeout(r, 1)) });
    assert.equal(most, 2);
  });

  it("keeps the page count between 5 and 200 and treats a trailing slash as the same page", () => {
    assert.equal(clampPages(1000), 200);
    assert.equal(clampPages("3"), 5);
    assert.equal(clampPages(undefined), 50);
    assert.equal(pageKey("https://www.bella.example/a/#x"), pageKey("https://bella.example/a"));
  });
});

describe("site crawl: local SEO checks", () => {
  it("lists issues with the page they are on and a score", async () => {
    const crawl = await crawlSite("https://bella.example/", fakeFetcher([]), { maxPages: 50, robots: parseRobots("User-agent: *\nDisallow: /privado/"), wait: noWait });
    const summary = analyzeCrawl({ start: "https://bella.example/", pages: crawl.pages, profile: PROFILE, speed: { source: "psi", score: 42, lcpMs: 5000 }, robotsBlocked: crawl.robotsBlocked, leftInQueue: 0, stoppedEarly: false });
    const found = summary.issues.map((i) => `${i.code} ${i.url?.replace("https://bella.example", "") ?? "-"}${i.detail && !i.url ? ` ${i.detail}` : ""}`);
    for (const expected of [
      "broken_page /quebrada",
      "slow_home /",
      "mixed_content /bolos",
      "multiple_h1 /bolos",
      "missing_h1 /contato",
      "noindex /contato",
      "schema_invalid /contato",
      "duplicate_title /",
      "duplicate_title /contato",
      "images_without_alt /",
      "nap_phone_other /bolos",
      "schema_hours_mismatch /",
      "service_page_missing - Pão de queijo",
      "city_page_missing - Osasco",
    ]) {
      assert.ok(found.includes(expected), `${expected} missing from ${found.join(" | ")}`);
    }
    for (const absent of ["nap_phone_missing -", "nap_address_missing -", "no_map -", "no_click_to_call -", "schema_missing -", "schema_geo_far /", "schema_phone_mismatch /"]) {
      assert.ok(!found.some((f) => f.startsWith(absent)), `${absent} should not be there`);
    }
    assert.equal(summary.pages, 4);
    assert.equal(summary.brokenPages, 1);
    assert.ok(summary.score > 0 && summary.score < 100, String(summary.score));
    assert.equal(summary.issues[0]?.severity, "high");
  });

  it("flags a site without schema, phone, address, map or click to call", () => {
    const bare = readPage({ url: "https://x.example/", status: 200, ms: 1, contentType: "text/html", body: page("Home", "<h1>Hello</h1>") });
    const summary = analyzeCrawl({ start: "https://x.example/", pages: [{ ...bare, from: null }], profile: PROFILE, speed: null, robotsBlocked: 0, leftInQueue: 0, stoppedEarly: false });
    const codes = summary.issues.map((i) => i.code);
    for (const code of ["schema_missing", "nap_name_missing", "nap_phone_missing", "nap_address_missing", "no_click_to_call", "no_map"]) assert.ok(codes.includes(code as never), code);
    assert.ok(summary.score < 60, String(summary.score));
    assert.equal(scoreOf([], 1), 100);
  });

  it("compares a crawl with the previous one", () => {
    const issue = (code: "missing_h1" | "broken_page", url: string) => ({ code, severity: "medium" as const, url, detail: null });
    const diff = diffCrawls({ score: 80, issues: [issue("missing_h1", "https://a/1"), issue("broken_page", "https://a/2")] }, { score: 70, issues: [issue("missing_h1", "https://a/1"), issue("missing_h1", "https://a/3")] });
    assert.deepEqual(diff?.added.map((i) => i.url), ["https://a/2"]);
    assert.deepEqual(diff?.fixed.map((i) => i.url), ["https://a/3"]);
    assert.equal(diff?.scoreChange, 10);
    assert.equal(diffCrawls({ score: 1, issues: [] }, null), null);
  });
});
