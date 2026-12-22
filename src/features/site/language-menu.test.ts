import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { readStylesheet } from "@/ui/styles/read-stylesheet";

const css = readStylesheet(new URL("./site.css", import.meta.url));

function mediaBlocks(source: string, query: string): string[] {
  const blocks: string[] = [];
  let from = 0;
  for (let at = source.indexOf(query, from); at !== -1; at = source.indexOf(query, from)) {
    const open = source.indexOf("{", at);
    let depth = 0;
    let end = open;
    for (; end < source.length; end += 1) {
      if (source[end] === "{") depth += 1;
      if (source[end] === "}") depth -= 1;
      if (depth === 0) break;
    }
    blocks.push(source.slice(open + 1, end));
    from = end;
  }
  return blocks;
}

describe("public language menu on phones", () => {
  it("opens from the left edge of its button inside the phone menu, so it never starts off-screen", () => {
    const phone = mediaBlocks(css, "@media (max-width: 900px)").join("\n");
    const rule = phone.match(/\.showcase \.langs-list\s*\{([^}]*)\}/);
    assert.ok(rule, "the phone menu needs its own .langs-list position");
    assert.match(rule[1], /left:\s*0/);
    assert.match(rule[1], /right:\s*auto/);
    assert.match(rule[1], /max-width:\s*calc\(100vw/);
  });
});
