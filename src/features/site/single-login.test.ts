import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { readStylesheet } from "@/ui/styles/read-stylesheet";

const css = readStylesheet(new URL("./site.css", import.meta.url));

function withoutAverage(source: string): string {
  return source.replace(/@media[^{]*\{(?:[^{}]|\{[^}]*\})*\}/g, "");
}

describe("one Sign in per breakpoint", () => {
  it("hides the bar button on desktop and the menu button on mobile", () => {
    const outside = withoutAverage(css);
    assert.match(outside, /\.showcase \.cta\.cta-nav-bar\s*\{[^}]*display:\s*none/);
    assert.doesNotMatch(outside, /\.showcase (\.cta)?\.cta-nav-bar\s*\{[^}]*display:\s*inline-flex/);
    assert.match(css, /\.showcase \.cta\.cta-nav-bar\s*\{[^}]*display:\s*inline-flex/);
    assert.match(css, /\.showcase \.top-actions \.cta-nav-menu\s*\{[^}]*display:\s*none/);
  });
});
