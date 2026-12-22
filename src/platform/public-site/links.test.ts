import assert from "node:assert/strict";
import { readdirSync } from "node:fs";
import { describe, it } from "node:test";

import { docsHref, sitePath } from "./links";

describe("links to public pages in an install without a public site", () => {
  it("has no page to link to", () => {
    for (const path of ["/pricing", "/demo", "/terms", "/privacy"]) assert.equal(sitePath(path), null, path);
  });

  it("points the documentation at the project site", () => {
    assert.equal(docsHref("/docs/automation"), "https://openmapseo.com/docs/automation");
  });

  it("ships no marketing route", () => {
    const routes = readdirSync(new URL("../../app/", import.meta.url));
    const marketing = ["(site)", "blog", "demo", "docs", "features", "pricing", "privacy", "sitemap.ts", "terms", "tools"];
    assert.deepEqual(routes.filter((name) => marketing.includes(name)), []);
  });
});
