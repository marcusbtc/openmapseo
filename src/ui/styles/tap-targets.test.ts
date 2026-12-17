import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const root = new URL("../../", import.meta.url);
const read = (path: string) => readFileSync(new URL(path, root), "utf8");

function phoneRules(css: string, query: string): string {
  const blocks: string[] = [];
  for (let at = css.indexOf(query); at !== -1; at = css.indexOf(query, at + 1)) {
    const open = css.indexOf("{", at);
    let depth = 0;
    let end = open;
    for (; end < css.length; end += 1) {
      if (css[end] === "{") depth += 1;
      if (css[end] === "}") depth -= 1;
      if (depth === 0) break;
    }
    blocks.push(css.slice(open + 1, end));
  }
  return blocks.join("\n");
}

function ruleFor(css: string, selector: string): string {
  const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
  const match = css.match(new RegExp(`(?:^|[\\n,}])\\s*${escaped}\\s*\\{([^}]*)\\}`));
  assert.ok(match, `missing rule for ${selector}`);
  return match[1] ?? "";
}

const TALL = /min-height:\s*44px/;

describe("phone tap targets are at least 44 px tall", () => {
  it("table links grow to 44 px on phones instead of relying on an invisible hit area", () => {
    const phone = phoneRules(read("ui/styles/oml.css"), "@media (max-width: 640px)");
    assert.match(ruleFor(phone, "table.oml-t a:not(.oml-btn, .oml-btn2, .oml-btn3)"), TALL);
    assert.doesNotMatch(phone, /table\.oml-t a[^{]*::after/);
  });

  it("domain links outside tables, the Home business link and the report PDF button are 44 px tall on phones", () => {
    assert.match(ruleFor(phoneRules(read("features/domain/domain.css"), "@media (max-width: 640px)"), ".oml-page .dom-link"), TALL);
    const home = phoneRules(read("features/home/home.css"), "@media (max-width: 640px)");
    assert.match(ruleFor(home, ".oml-page .in-profile-link"), TALL);
    assert.doesNotMatch(home, /in-profile-link::after/);
    assert.match(ruleFor(phoneRules(read("features/reports/shared-report.css"), "@media (max-width: 860px)"), ".rp-pdf"), TALL);
  });

  it("review row checkboxes sit in a 44 px label", () => {
    assert.match(ruleFor(read("features/reviews/inbox.module.css"), ".checkHit"), /min-width:\s*44px[\s\S]*min-height:\s*44px|min-height:\s*44px[\s\S]*min-width:\s*44px/);
    for (const screen of ["features/reviews/inbox-screen.tsx", "features/reviews/queue-screen.tsx"]) {
      assert.match(read(screen), /<label className=\{styles\.checkHit\}>\s*<input className=\{styles\.check\} type="checkbox"/, screen);
    }
  });
});
