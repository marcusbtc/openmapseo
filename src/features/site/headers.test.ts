import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { SECURITY_HEADERS } from "./headers";

describe("security headers", () => {
  const byName = new Map(SECURITY_HEADERS.map((c) => [c.key, c.value]));

  it("forbids the site in an iframe and type sniffing", () => {
    assert.match(byName.get("Content-Security-Policy") ?? "", /frame-ancestors 'none'/);
    assert.equal(byName.get("X-Frame-Options"), "DENY");
    assert.equal(byName.get("X-Content-Type-Options"), "nosniff");
  });

  it("does not block Next's inline scripts or the OAuth redirect", () => {
    const csp = byName.get("Content-Security-Policy") ?? "";
    assert.doesNotMatch(csp, /script-src|default-src|form-action/);
  });

  it("applies to every route in next.config", () => {
    const config = readFileSync(new URL("../../../next.config.ts", import.meta.url), "utf8");
    assert.match(config, /source: "\/:path\*", headers: \[\.\.\.SECURITY_HEADERS\]/);
  });
});
