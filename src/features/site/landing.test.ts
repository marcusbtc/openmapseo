import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import pt from "../../../messages/pt-BR.json";

import { PROFILES_PER_POST } from "@/features/posts/limits";
import { translator } from "@/platform/i18n/translator";

import { faqAnswer } from "./home-content";
import { CLAIM_GRID_SIDE, healthPrice, sampleGridPrice } from "./price-claims";

const HERO = ["title", "lede"] as const;

const HOME_HERO = ["titleLead", "titleAccent", "lede", "cta", "seeDemo"] as const;

function texts(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") return Object.values(value).flatMap(texts);
  return [];
}

const FORBIDDEN =
  /enhance|leverage|seamless|powerful|unlock|elevate|crucial|showcase|potencializ|alavanc|desbloque|aprimor|not just|não é só|no solo|—|–/i;

const CREDIT = /cr[eé]dits?|cr[eé]dito|pre[cç]os?\b|precios?\b|\bprices?\b|US\$|\bpacks?\b|\bpacotes?\b|\bpaquetes?\b/i;

describe("landing", () => {
  it("the hero promises the product and does not talk about credits or price", () => {
    assert.equal(en.site.landing.title, "Manage your Google Business Profile");
    assert.match(en.site.landing.lede, /map grid/);
    assert.match(en.site.landing.lede, /approve/);
    assert.match(en.site.landing.lede, /ranks/);
    assert.equal(pt.site.landing.title, "Gerencie o seu Perfil da Empresa no Google");
    assert.match(pt.site.landing.lede, /grade no mapa/);
    assert.match(pt.site.landing.lede, /aprovar/);
    assert.equal(es.site.landing.title, "Gestiona tu Perfil de Empresa de Google");
    assert.match(es.site.landing.lede, /cuadrícula del mapa/);
    assert.match(es.site.landing.lede, /apruebas/);
    for (const catalogo of [en, pt, es]) {
      for (const key of HERO) {
        assert.doesNotMatch(catalogo.site.landing[key], CREDIT, key);
        assert.doesNotMatch(catalogo.site.landing[key], FORBIDDEN, catalogo.site.landing[key]);
      }
    }
  });

  it("the canvas hero does not talk about credits and no text uses empty vocabulary", () => {
    for (const catalogo of [en, pt, es]) {
      for (const key of HOME_HERO) {
        assert.doesNotMatch(catalogo.site.home[key], CREDIT, catalogo.site.home[key]);
      }
      for (const phrase of [...texts(catalogo.site.home), ...texts(catalogo.site.plans)]) {
        assert.doesNotMatch(phrase, FORBIDDEN, phrase);
      }
    }
  });

  it("the plans do not hard-code prices: every number comes from the offer config and listPrice", () => {
    for (const catalogo of [en, pt, es]) {
      for (const phrase of [...texts(catalogo.site.plans), ...texts(catalogo.offer)]) {
        assert.doesNotMatch(phrase.replace(/\{[^}]*\}/g, ""), /\d/, phrase);
      }
    }
    const plans = readFileSync(new URL("./plans.tsx", import.meta.url), "utf8");
    const cards = readFileSync(new URL("./offer-cards.tsx", import.meta.url), "utf8");
    const claims = readFileSync(new URL("./price-claims.ts", import.meta.url), "utf8");
    assert.match(cards, /MONTHLY_PLANS/);
    assert.match(cards, /PAY_AS_YOU_GO/);
    assert.match(cards, /gridsLine\(/);
    assert.match(claims, /gridsPerMonth\(/);
    assert.doesNotMatch(cards, /gridListCost\(/);
    assert.doesNotMatch(claims, /gridListCost\(/);
    for (const source of [plans, cards]) {
      assert.doesNotMatch(source, /CURRENT_PRICE/);
      assert.doesNotMatch(source, /US\$ \d/);
    }
  });

  it("the landing page builds the hero with the dot field, the product panel, the plans and the page links", () => {
    const landing = readFileSync(new URL("./landing.tsx", import.meta.url), "utf8");
    assert.match(landing, /<DotPair /);
    assert.match(landing, /className="home-panel"/);
    assert.match(landing, /<Plans \/>/);
    for (const route of ["/demo", "/features", "/signup", "/pricing"]) {
      assert.match(landing, new RegExp(`[hH]ref="${route}"`), route);
    }
    assert.doesNotMatch(landing, /US\$ \d/);
  });

  it("every text the home page asks for exists in the three languages", () => {
    const source = readFileSync(new URL("./landing.tsx", import.meta.url), "utf8");
    const menu = /const MENU = \[([^\]]*)\]/.exec(source)?.[1] ?? "";
    const keys = [
      ...[...source.matchAll(/\bt\("([A-Za-z0-9_.]+)"/g)].map((m) => m[1]),
      ...[...menu.matchAll(/"([A-Za-z0-9_]+)"/g)].map((m) => `panel.${m[1]}`),
    ];
    assert.ok(keys.length > 40);
    const lookup = (catalog: unknown, key: string) => key.split(".").reduce<unknown>((node, part) => (node && typeof node === "object" ? (node as Record<string, unknown>)[part] : undefined), catalog);
    for (const catalog of [en, pt, es]) {
      for (const key of keys) assert.equal(typeof lookup(catalog.site.home, key), "string", key);
    }
  });

  it("links to the code only when PUBLIC_REPO_URL is set", () => {
    const landing = readFileSync(new URL("./landing.tsx", import.meta.url), "utf8");
    assert.doesNotMatch(landing, /github\.com/);
    assert.match(landing, /const repo = publicRepoUrl\(\);/);
    assert.match(landing, /\{repo \? \(\n\s+<section className="home-open-source[ "]/);
    const astroHome = readFileSync(new URL("../../../site/src/components/Home.astro", import.meta.url), "utf8");
    assert.match(astroHome, /const repo = publicRepoUrl\(\);/);
    assert.match(astroHome, /\{repo \? \(\n\s+<section class="home-open-source[ "]/);
    const t = translator("en", "site.home");
    const context = { locale: "en", now: new Date() };
    assert.equal(faqAnswer(t, 6, { ...context, repo: null }), t("faq6aSoon"));
    assert.equal(faqAnswer(t, 6, { ...context, repo: "https://example.com/repo" }), t("faq6a"));
    const docs = readFileSync(new URL("./doc-body.ts", import.meta.url), "utf8");
    assert.match(docs, /repo \? t\("self-host\.body", \{ repo \}\) : t\("self-host\.bodySoon"\)/);
    for (const catalog of [en, pt, es]) {
      assert.match(catalog.site.docs["self-host"].body, /git clone \{repo\} openmapseo/);
      assert.doesNotMatch(catalog.site.docs["self-host"].bodySoon, /git clone|github/i);
      assert.doesNotMatch(JSON.stringify(catalog), /github\.com\/marcusbtc/);
    }
  });

  it("states the paywall and the fee where plans are sold", () => {
    const plans = readFileSync(new URL("./plans.tsx", import.meta.url), "utf8");
    const cards = readFileSync(new URL("./offer-cards.tsx", import.meta.url), "utf8");
    assert.match(plans, /t\("paywall", \{ from \}\)/);
    assert.match(cards, /t\("planFee", \{ percent: price\.percent, total: price\.total \}\)/);
    assert.match(cards, /t\("paygFee", \{ percent: payg\.percent, total: payg\.total \}\)/);
    assert.doesNotMatch(plans + cards, /href="#|#pacotes/);
    for (const catalog of [en, pt, es]) {
      assert.doesNotMatch(texts(catalog.site.plans).join("\n"), /Starter|Everything in|Tudo do|Todo lo de/);
      assert.match(catalog.site.plans.paywall, /\{from\}/);
      assert.match(catalog.demo.page.faq.cardA, /\{from\}/);
      assert.doesNotMatch(catalog.demo.page.faq.cardA, /\{read\}/);
      assert.doesNotMatch(`${catalog.ceu.precoLede} ${catalog.site.items.credits.lede}`, /price on the button|preço do botão|precio del botón/);
    }
  });

  it("says reviews and posts cover every connected profile, as the all-profiles inbox and multi-profile posts do", () => {
    assert.match(en.site.home.lede, /every profile you connect/);
    assert.match(pt.site.home.lede, /todos os perfis/);
    assert.match(es.site.home.lede, /todos los perfiles/);
    for (const catalog of [en, pt, es]) {
      assert.doesNotMatch(catalog.site.home.lede, /the business you connect|do negócio que você conectar|del negocio que conectes/);
      assert.doesNotMatch(catalog.site.home.faq2a, /one at a time|um de cada vez|uno a la vez/);
      assert.match(catalog.site.home.faq2a, /\{profiles\}/);
    }
    const t = translator("en", "site.home");
    assert.equal(faqAnswer(t, 2, { locale: "en", repo: null, now: new Date() }), t("faq2a", { profiles: PROFILES_PER_POST }));
  });

  it("states the FAQ prices from the price list at the regular price, with the launch price beside them", () => {
    const t = translator("en", "site.home");
    const regular = { health: healthPrice(null).regular, grid: sampleGridPrice(null).regular, size: CLAIM_GRID_SIDE };
    const saved = { percent: process.env.CREDIT_DISCOUNT_PERCENT, until: process.env.CREDIT_DISCOUNT_UNTIL };
    try {
      delete process.env.CREDIT_DISCOUNT_PERCENT;
      assert.equal(faqAnswer(t, 5, { locale: "en", repo: null, now: new Date() }), t("faq5a", regular));
      process.env.CREDIT_DISCOUNT_PERCENT = "50";
      process.env.CREDIT_DISCOUNT_UNTIL = "2030-01-31";
      const launch = { percent: 50, until: "2030-01-31" };
      assert.equal(
        faqAnswer(t, 5, { locale: "en", repo: null, now: new Date("2029-06-01T00:00:00Z") }),
        t("faq5aLaunch", { ...regular, launchHealth: healthPrice(launch).launch ?? 0, launchGrid: sampleGridPrice(launch).launch ?? 0, date: "January 31, 2030" }),
      );
    } finally {
      for (const [name, value] of [["CREDIT_DISCOUNT_PERCENT", saved.percent], ["CREDIT_DISCOUNT_UNTIL", saved.until]] as const) {
        if (value === undefined) delete process.env[name];
        else process.env[name] = value;
      }
    }
    for (const catalog of [en, pt, es]) {
      for (const key of ["health", "grid", "size", "launchHealth", "launchGrid", "date"]) assert.match(catalog.site.home.faq5aLaunch, new RegExp(`\\{${key}[,}]`), key);
      assert.match(catalog.site.plans.gridsMonthLaunch, /\{launch, number\}/);
    }
    assert.match(en.site.home.faq5aLaunch, /regular price/);
    assert.match(en.site.plans.gridsMonthLaunch, /regular price/);
  });
});
