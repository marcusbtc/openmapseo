import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import ptBR from "../../../messages/pt-BR.json";

import { readStylesheet } from "./read-stylesheet";

const tokens = readFileSync(new URL("./tokens.css", import.meta.url), "utf8");
const app = readFileSync(new URL("./app.css", import.meta.url), "utf8");
const popup = readFileSync(new URL("../../../extension/popup.css", import.meta.url), "utf8");
const siteCss = readStylesheet(new URL("../../features/site/site.css", import.meta.url));
const prices = readFileSync(new URL("../../features/gbp/prices.ts", import.meta.url), "utf8");
const demo = readFileSync(new URL("../../app/(site)/demo/page.tsx", import.meta.url), "utf8");

function hex(name: string, css: string): string {
  const finding = css.match(new RegExp(`${name}:\\s*(#[0-9a-fA-F]{6})`));
  assert.ok(finding, name);
  return finding[1].toLowerCase();
}

function luminance(hexColor: string): number {
  const n = Number.parseInt(hexColor.slice(1), 16);
  const channel = [(n >> 16) & 255, (n >> 8) & 255, n & 255].map((value) => {
    const s = value / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * channel[0] + 0.7152 * channel[1] + 0.0722 * channel[2];
}

function contrast(ahead: string, background: string): number {
  const a = luminance(ahead);
  const b = luminance(background);
  const [light, dark] = a > b ? [a, b] : [b, a];
  return (light + 0.05) / (dark + 0.05);
}

describe("tokens ceu", () => {
  it("keeps accent, mist and radius in one place", () => {
    assert.equal(hex("--color-accent", tokens), "#d1e231");
    assert.equal(hex("--color-accent-dark", tokens), "#bccd1c");
    assert.equal(hex("--color-about-accent", tokens), "#092742");
    assert.equal(hex("--color-ink", tokens), "#092742");
    assert.equal(hex("--color-background", tokens), "#fefffa");
    assert.equal(hex("--color-navy", tokens), "#092742");
    assert.equal(hex("--sage-700", tokens), "#445941");
    assert.equal(hex("--amber-400", tokens), "#e0a23a");
    assert.equal(hex("--crimson-600", tokens), "#c23b3b");
    assert.equal(hex("--color-mist", tokens), "#f1f3ee");
    assert.match(tokens, /--radius-card:\s*16px/);
    assert.match(tokens, /--font-text:\s*var\(--font-geist\)/);
    assert.match(tokens, /--shadow:\s*none/);
  });

  it("contrasts navy ink on the accent, the mist and ghost white", () => {
    assert.ok(contrast("#092742", "#d1e231") >= 4.5);
    assert.ok(contrast("#092742", "#bccd1c") >= 4.5);
    assert.ok(contrast("#092742", "#fefffa") >= 4.5);
    assert.ok(contrast("#092742", "#f1f3ee") >= 4.5);
    assert.ok(contrast("#33495e", "#fefffa") >= 4.5);
    assert.ok(contrast("#33495e", "#f1f3ee") >= 4.5);
    assert.ok(contrast("#fefffa", "#061d33") >= 4.5);
    assert.ok(contrast("#a9b7c5", "#061d33") >= 4.5);
  });

  it("the app reads the accent and the ink from the tokens", () => {
    assert.doesNotMatch(app, /--cx-(action|blue):/);
    assert.match(app, /var\(--color-accent-text\)/);
    assert.match(app, /var\(--color-mist\)/);
    assert.equal(hex("--action", popup), hex("--color-accent", tokens));
    assert.equal(hex("--mist", popup), hex("--color-mist", tokens));
  });

  it("the public site stays light, with focus and reduced motion", () => {
    assert.doesNotMatch(siteCss, /#0c0e11/);
    assert.match(siteCss, /var\(--color-page\)/);
    assert.match(siteCss, /prefers-reduced-motion:\s*reduce/);
    assert.match(siteCss, /:focus-visible/);
    assert.match(demo, /className="hero"/);
    assert.match(demo, /<Eyebrow>/);
    assert.doesNotMatch(demo, /\/ceu\//);
    assert.doesNotMatch(demo, /floresta/);
  });

  it("describes the grid by a color a visitor can name, not by a palette name", () => {
    assert.match(en.screens.grid.label, /green/i);
    assert.match(ptBR.screens.grid.label, /verde/i);
    assert.match(es.screens.grid.label, /verde/i);
    for (const catalogo of [en, ptBR, es]) {
      assert.doesNotMatch(`${catalogo.screens.grid.label} ${catalogo.site.items.grid.benefit}`, /sage|sálvia|salvia/i);
    }
  });

  it("keeps the four approved packs", () => {
    assert.match(prices, /usdCents: 700,\s*credits: credits\(350\)/);
    assert.match(prices, /usdCents: 2000,\s*credits: credits\(1250\)/);
    assert.match(prices, /usdCents: 5000,\s*credits: credits\(4000\)/);
    assert.match(prices, /usdCents: 10000,\s*credits: credits\(10000\)/);
  });
});
