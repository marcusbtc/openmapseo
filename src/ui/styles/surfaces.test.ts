import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { readStylesheet } from "./read-stylesheet";

const root = new URL("../../../", import.meta.url);
const read = (file: string) => readFileSync(new URL(file, root), "utf8");
const oml = readStylesheet(new URL("src/ui/styles/oml.css", root));
const app = read("src/ui/styles/app.css");
const settings = read("src/ui/styles/settings.css");

function mobileBlock(css: string, width: number): string {
  const bodies: string[] = [];
  const header = `@media (max-width: ${width}px) {`;
  for (let i = css.indexOf(header); i !== -1; i = css.indexOf(header, i + 1)) {
    let depth = 1;
    let j = i + header.length;
    for (; depth > 0 && j < css.length; j += 1) depth += css[j] === "{" ? 1 : css[j] === "}" ? -1 : 0;
    bodies.push(css.slice(i + header.length, j - 1));
  }
  return bodies.join("\n");
}

describe("focus ring follows the surface", () => {
  it("is navy on the page and in a dialog, and pear only on the navy card", () => {
    assert.match(oml, /\.oml-page,\n\.app:has\(\.oml-page\) \{[^}]*--focus-ring: var\(--color-navy\);/);
    assert.match(oml, /^\.oml-dialog \{[^}]*--focus-ring: var\(--color-navy\);/m);
    assert.match(oml, /^\.oml-hero \{[^}]*--focus-ring: var\(--color-accent\);/m);
    assert.equal(oml.split("--focus-ring: var(--color-accent)").length, 2);
  });

  it("legacy controls on a light panel take the ring of that panel", () => {
    assert.doesNotMatch(settings, /outline: 2px solid var\(--color-accent\)/);
    assert.match(oml, /\.oml-settings :is\(\.oml-card,[^)]*\) \{[^}]*--cx-ink-2: var\(--navy-850\);/);
    assert.doesNotMatch(settings, /--focus-ring:/);
    assert.match(oml, /\.oml-page,\s*\.app:has\(\.oml-page\) \{[^}]*--focus-ring: var\(--color-navy\);/);
  });
});

describe("mobile sizes", () => {
  it("text fields are 16px so the page does not zoom on focus", () => {
    assert.match(mobileBlock(app, 640), /\.app :is\(input, select, textarea\):not\([^)]*\) \{ font-size: 16px !important; \}/);
  });

  it("small buttons, tabs and menu items reach 44px", () => {
    assert.match(mobileBlock(oml, 640), /\.oml-sm,\s*\.oml-btn3,\s*\.oml-seg :is\(a, button\),\s*\.oml-page \.oml-seg :is\(a, button\) \{ min-height: 44px; \}/);
    assert.match(mobileBlock(app, 899), /\.app \.cx-side \.cx-nav-item \{ min-height: 44px !important; \}/);
    assert.match(oml, /^\.oml-sm \{ min-height: var\(--control-height-small\);/m);
    assert.match(read("src/ui/styles/tokens.css"), /--control-height-small:\s*36px/);
  });
});

describe("phone width", () => {
  it("the business picker shrinks to the screen instead of widening the page", () => {
    const businesses = read("src/features/businesses/businesses.css");
    assert.match(businesses, /^\.biz-select \{[^}]*min-width: 0;[^}]*max-width: 100%;/m);
    assert.match(businesses, /^\.biz-select select \{[^}]*width: 100%;[^}]*text-overflow: ellipsis;/m);
    assert.match(oml, /^\.oml-head-actions \{[^}]*min-width: 0;/m);
  });
});

describe("unknown address under /app", () => {
  it("stays in the app shell and links back to /app", () => {
    assert.match(read("src/app/app/[...missing]/page.tsx"), /notFound\(\);/);
    assert.match(read("src/app/app/not-found.tsx"), /<Link className="oml-btn" href="\/app">/);
  });
});
