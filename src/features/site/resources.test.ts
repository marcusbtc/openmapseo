import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import en from "../../../messages/en.json";
import { APPROVED_PACKS } from "@/features/gbp/prices";

import es from "../../../messages/es.json";
import pt from "../../../messages/pt-BR.json";
import { CURRENT_PRICE } from "@/features/gbp/prices";

import { KEYWORDS_MAX } from "@/features/campaigns/keywords";
import { FILL_MONTH_MAX } from "@/features/posts/ai-writer";
import { PROFILES_PER_POST } from "@/features/posts/limits";
import { MAX_ATTEMPTS } from "@/features/posts/schedule-rules";
import { AUTO_RESTORE_DAILY_CAP, PERIOD_DAYS } from "@/features/profile-protection/model";
import { BULK_DRAFT_MAX, PUBLISH_PER_RUN } from "@/features/reviews/limits";
import { PROTECTED_FIELDS } from "@/platform/google-business/location-fields";

import { FIGURE_SLUGS, SAMPLE_CAMPAIGN_KEYWORDS, SLUGS, featureNumbers, related } from "./resources";

describe("public features", () => {
  it("charges only the approved prices on the pages that show a number", () => {
    assert.deepEqual(featureNumbers("pre-analysis"), { quick: 2, full: 5 });
    assert.deepEqual(featureNumbers("leads"), { search: 25 });
    assert.deepEqual(featureNumbers("categories"), { keyword: 5 });
    assert.deepEqual(featureNumbers("reviews"), { draft: 1, batch: 2 });
    assert.deepEqual(featureNumbers("grid"), { credits: 1, points: 3, grid: 17, premium: 2, ultra: 4 });
    assert.deepEqual(featureNumbers("health"), { read: 3 });
    assert.deepEqual(featureNumbers("competitors"), { search: 15, gap: 5 });
    assert.deepEqual(featureNumbers("citations"), { check: 8 });
    assert.deepEqual(featureNumbers("ai-visibility"), { check: 2, claude: 8, perplexity: 3, grid: 18, prompts: 1 });
    assert.deepEqual(featureNumbers("keywords"), { search: 72 });
    assert.deepEqual(featureNumbers("campaigns"), { keywords: 20, size: 7, grid: 17, sample: 5, run: 85, month: 369, runRegular: 85, monthRegular: 369 });
    assert.deepEqual(featureNumbers("profile-protection"), { monitor: 10, auto: 12, monitorRegular: 10, autoRegular: 12, fields: 9, cap: 5, days: 30 });
    assert.deepEqual(featureNumbers("review-inbox"), { draft: 1, drafts: 50, publish: 20 });
    assert.deepEqual(featureNumbers("posts"), { draft: 1, month: 8, profiles: 20, attempts: 3, image: 11 });
    assert.deepEqual(featureNumbers("mcp"), {});
    assert.deepEqual(featureNumbers("reports"), {});
    assert.deepEqual(featureNumbers("alerts"), {});
    assert.equal(featureNumbers("extension"), null);
    assert.equal(featureNumbers("whatsapp"), null);
    assert.equal(featureNumbers("credits"), null);
  });

  it("keeps the four legacy packs that already-open checkouts may still credit", () => {
    assert.deepEqual(
      APPROVED_PACKS.map((pack) => [pack.usdCents, Number(pack.credits)]),
      [
        [700, 350],
        [2000, 1250],
        [5000, 4000],
        [10000, 10000],
      ],
    );
  });

  it("has a title and a line for each feature", () => {
    for (const slug of SLUGS) {
      const item = en.site.items[slug];
      assert.equal(typeof item.title, "string");
      assert.equal(typeof item.lede, "string");
      assert.equal(typeof item.benefit, "string");
    }
  });

  it("writes a price line for every feature that has numbers, in the three languages", () => {
    for (const catalog of [en, pt, es]) {
      for (const slug of SLUGS) {
        const item: Record<string, string> = catalog.site.items[slug];
        assert.equal(typeof item.name, "string", slug);
        assert.equal(typeof item.cost, "string", slug);
        if (featureNumbers(slug)) assert.equal(typeof item.price, "string", slug);
      }
    }
  });

  it("never mentions a grid reserve, which nothing charges", () => {
    for (const catalog of [en, pt, es]) {
      assert.doesNotMatch(JSON.stringify([catalog.site, catalog.demo, catalog.blog]), /reserv/i);
    }
  });

  it("gives the newer features a figure, a note and related pages", () => {
    assert.deepEqual([...FIGURE_SLUGS], ["health", "competitors", "citations", "reports", "alerts", "campaigns", "profile-protection", "review-inbox", "posts"]);
    for (const slug of FIGURE_SLUGS) {
      assert.ok(SLUGS.includes(slug));
      assert.ok(related(slug).length > 0);
      for (const catalog of [en, pt, es]) {
        assert.equal(typeof catalog.site.items[slug].note, "string");
        assert.equal(typeof catalog.site.figures[slug].title, "string");
        assert.equal(typeof catalog.site.figures[slug].caption, "string");
      }
    }
  });

  it("takes the prices of the newer features from the price list", () => {
    assert.equal(featureNumbers("health")?.read, CURRENT_PRICE.saude);
    assert.equal(featureNumbers("competitors")?.search, CURRENT_PRICE.concorrentes);
    assert.equal(featureNumbers("competitors")?.gap, CURRENT_PRICE.lacunaPalavras);
    assert.equal(featureNumbers("citations")?.check, CURRENT_PRICE.citacoes);
  });

  it("has a page for each feature that shipped, linked both ways from the older pages", () => {
    for (const slug of ["campaigns", "profile-protection", "review-inbox", "posts"] as const) {
      assert.ok(SLUGS.includes(slug), slug);
      assert.ok(related(slug).length > 0, slug);
      assert.ok(SLUGS.some((other) => other !== slug && related(other).includes(slug)), `${slug} is not linked from another feature page`);
    }
  });

  it("takes every number on the new pages from the code that enforces it", () => {
    const campaigns = featureNumbers("campaigns");
    assert.equal(campaigns?.keywords, KEYWORDS_MAX);
    assert.equal(campaigns?.sample, SAMPLE_CAMPAIGN_KEYWORDS);
    assert.equal(campaigns?.run, (campaigns?.grid ?? 0) * SAMPLE_CAMPAIGN_KEYWORDS);
    const protection = featureNumbers("profile-protection");
    assert.equal(protection?.fields, PROTECTED_FIELDS.length);
    assert.equal(protection?.cap, AUTO_RESTORE_DAILY_CAP);
    assert.equal(protection?.days, PERIOD_DAYS);
    assert.equal(protection?.monitor, CURRENT_PRICE.monitorMes);
    assert.equal(protection?.auto, CURRENT_PRICE.protecaoMes);
    assert.deepEqual(featureNumbers("review-inbox"), { draft: CURRENT_PRICE.rascunhoIaNossa, drafts: BULK_DRAFT_MAX, publish: PUBLISH_PER_RUN });
    assert.deepEqual(featureNumbers("posts"), { draft: CURRENT_PRICE.rascunhoIaNossa, month: FILL_MONTH_MAX, profiles: PROFILES_PER_POST, attempts: MAX_ATTEMPTS, image: CURRENT_PRICE.postImage });
  });

  it("writes every placeholder of the new pages with a value the page passes", () => {
    for (const slug of ["campaigns", "profile-protection", "review-inbox", "posts", "mcp", "alerts", "reports", "ai-visibility"] as const) {
      const known = new Set(["count", ...Object.keys(featureNumbers(slug) ?? {})]);
      for (const catalog of [en, pt, es]) {
        const item: Record<string, string> = catalog.site.items[slug];
        for (const [key, text] of Object.entries(item)) {
          for (const match of text.matchAll(/\{(\w+)[,}]/g)) assert.ok(known.has(match[1]), `${slug}.${key} uses {${match[1]}}`);
        }
      }
    }
  });

  it("says MCP clients can sign in in the browser with no key, and that keys still work", () => {
    for (const catalog of [en, pt, es]) {
      const { mcp } = catalog.site.items;
      assert.match(mcp.lede, /Google/);
      assert.match(mcp.lede, /no key|sem chave|sin clave/);
      assert.match(mcp.lede, /Connections|Conexões|Conexiones/);
      assert.doesNotMatch(mcp.cost, /^(Key from Connections|Chave em Conexões|Clave en Conexiones)$/);
      assert.match(catalog.site.docs.mcp.body, /\/api\/account\/mcp (with no key|sem chave|sin clave)/);
    }
  });

  it("counts the tools in the index from the list of pages", () => {
    const page = readFileSync(new URL("../../app/(site)/features/page.tsx", import.meta.url), "utf8");
    assert.match(page, /t\("hub\.title", \{ count: SLUGS\.length \}\)/);
    assert.equal(SLUGS.length, 20);
    for (const catalog of [en, pt, es]) assert.doesNotMatch(catalog.site.hub.title, /\d/);
  });

  it("states recurring charges at the regular price while the launch price is on", () => {
    const page = readFileSync(new URL("../../app/(site)/features/[slug]/page.tsx", import.meta.url), "utf8");
    assert.match(page, /t\.has\("priceLaunch"\)/);
    assert.equal(featureNumbers("profile-protection")?.monitorRegular, CURRENT_PRICE.monitorMes);
    assert.equal(featureNumbers("profile-protection")?.autoRegular, CURRENT_PRICE.protecaoMes);
    for (const catalog of [en, pt, es]) {
      const items: Record<string, Record<string, string>> = catalog.site.items;
      assert.match(items["profile-protection"].priceLaunch, /\{monitorRegular, plural/);
      assert.match(items["profile-protection"].cost, /\{monitorRegular, plural/);
      assert.match(items.campaigns.priceLaunch, /\{runRegular\}.*\{monthRegular\}.*\{run\}/s);
    }
  });
});

describe("feature pages match what shipped", () => {
  const catalogs = [["en", en], ["pt-BR", pt], ["es", es]] as const;
  it("say reviews come in on their own every 6 hours, and can be fetched by hand", () => {
    for (const [locale, catalog] of catalogs) {
      assert.match(catalog.site.items["review-inbox"].note, /6/, locale);
      assert.match(catalog.site.items.reviews.lede, /6/, locale);
    }
  });
  it("name Slack, Discord and webhooks for alerts, AI images and the week and day views for posts, and the newer screens", () => {
    for (const [locale, catalog] of catalogs) {
      const items = catalog.site.items;
      for (const name of ["Slack", "Discord", "webhook"]) assert.match(items.alerts.lede, new RegExp(name), `${locale} ${name}`);
      assert.match(items.posts.price, /\{image\}/, locale);
      assert.match(items.reports.note, /18/, locale);
      assert.match(items.credits.benefit, /CSV/, locale);
    }
  });
});
