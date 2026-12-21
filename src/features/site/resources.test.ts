import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import pt from "../../../messages/pt-BR.json";

import { KEYWORDS_MAX } from "@/features/campaigns/keywords";
import { APPROVED_PACKS } from "@/features/gbp/prices";
import { CENTER_REACH_KM } from "@/features/grid/grid-center";
import { LEVEL_DEPTH, STANDARD_DEPTH } from "@/features/grid/model";
import { FILL_MONTH_MAX } from "@/features/posts/ai-writer";
import { PROFILES_PER_POST } from "@/features/posts/limits";
import { MAX_ATTEMPTS } from "@/features/posts/schedule-rules";
import { AUTO_RESTORE_DAILY_CAP } from "@/features/profile-protection/model";
import { BULK_DRAFT_MAX, PUBLISH_PER_RUN } from "@/features/reviews/limits";
import { PROTECTED_FIELDS } from "@/platform/google-business/location-fields";

import { FIGURE_SLUGS, SLUGS, featureFacts, related } from "./resources";

const FEATURE_KEYS = new Set(["name", "title", "lede", "benefit", "note"]);

const CREDIT_AMOUNT = /(\d|\{\w+(, (plural|number)[^}]*)?\})\s*(credits?|cr[eé]ditos?)|# cr[eé]dit/i;

function leaves(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") return Object.values(value).flatMap(leaves);
  return [];
}

describe("public features", () => {
  it("takes every number on a feature page from the code that enforces it", () => {
    const facts = Object.fromEntries(SLUGS.map((slug) => [slug, featureFacts(slug)]));
    assert.deepEqual(facts, {
      ...Object.fromEntries(SLUGS.map((slug) => [slug, {}])),
      grid: { reach: CENTER_REACH_KM, depth: STANDARD_DEPTH, ultra: LEVEL_DEPTH.ultra },
      campaigns: { keywords: KEYWORDS_MAX },
      "profile-protection": { fields: PROTECTED_FIELDS.length, cap: AUTO_RESTORE_DAILY_CAP },
      "review-inbox": { drafts: BULK_DRAFT_MAX, publish: PUBLISH_PER_RUN },
      posts: { month: FILL_MONTH_MAX, profiles: PROFILES_PER_POST, attempts: MAX_ATTEMPTS },
    });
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

  it("leaves credit amounts to the pricing page: no feature page, the index or the home page states one", () => {
    for (const catalog of [en, pt, es]) {
      for (const slug of SLUGS) {
        const extra = Object.keys(catalog.site.items[slug]).filter((key) => !FEATURE_KEYS.has(key));
        assert.deepEqual(extra, [], `site.items.${slug} has ${extra.join(", ")}: prices live on /pricing only`);
      }
      const { items, hub, featurePage, home, announce } = catalog.site;
      for (const text of leaves({ items, hub, featurePage, home, announce })) assert.doesNotMatch(text, CREDIT_AMOUNT, text);
    }
    for (const file of ["../../app/(site)/features/page.tsx", "../../app/(site)/features/[slug]/page.tsx", "./landing.tsx"]) {
      const source = readFileSync(new URL(file, import.meta.url), "utf8");
      assert.doesNotMatch(source, /listPrice|regularPrice|entryPrice|OfferCards|<Plans|DiscountNote|Price\(/, file);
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

  it("has a page for each feature that shipped, linked both ways from the older pages", () => {
    for (const slug of ["campaigns", "profile-protection", "review-inbox", "posts"] as const) {
      assert.ok(SLUGS.includes(slug), slug);
      assert.ok(related(slug).length > 0, slug);
      assert.ok(SLUGS.some((other) => other !== slug && related(other).includes(slug)), `${slug} is not linked from another feature page`);
    }
  });

  it("writes every placeholder of a feature page with a value the page passes", () => {
    for (const slug of SLUGS) {
      const known = new Set(["count", ...Object.keys(featureFacts(slug))]);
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
      assert.match(catalog.site.docs.mcp.body, /\/api\/account\/mcp (with no key|sem chave|sin clave)/);
    }
  });

  it("counts the tools in the index from the list of pages", () => {
    const page = readFileSync(new URL("../../app/(site)/features/page.tsx", import.meta.url), "utf8");
    assert.match(page, /t\("hub\.title", \{ count: SLUGS\.length \}\)/);
    assert.equal(SLUGS.length, 19);
    for (const catalog of [en, pt, es]) assert.doesNotMatch(catalog.site.hub.title, /\d/);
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
      assert.match(items.posts.note, /\b(AI|IA)\b/, locale);
      assert.match(items.reports.note, /18/, locale);
      assert.match(items.credits.benefit, /CSV/, locale);
    }
  });
});
