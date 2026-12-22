import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

const read = (file: string) => readFileSync(new URL(file, import.meta.url), "utf8");
const SCREEN = ["./panel.tsx", "./token-guide.tsx", "./guide-steps.tsx"];
const LEGACY = /\bcx-(button|rack-button|input|notice|hint|guide-result|panel)\b/;

function controlClasses(source: string): string[] {
  return [...source.matchAll(/<(a|button|Link)\b[^>]*?className=(?:"([^"]*)"|\{([^}]*)\})/g)].map((match) => match[2] ?? match[3] ?? "");
}

describe("connections screen: one button system", () => {
  it("uses no legacy button, field, notice or hint class", () => {
    for (const file of SCREEN) assert.doesNotMatch(read(file), LEGACY, file);
  });

  it("styles every button and button-like link with the shared oml-btn pieces", () => {
    for (const file of SCREEN) {
      const classes = controlClasses(read(file));
      assert.ok(classes.length > 0, file);
      for (const value of classes.filter((item) => item !== "cx-guide-media-link")) assert.match(value, /oml-btn/, `${file}: ${value}`);
    }
  });

  it("leaves only layout on the guide link", () => {
    const rule = /\.cx-guide-link\s*\{([^}]*)\}/.exec(read("../../ui/styles/guides.css"))?.[1] ?? "";
    assert.doesNotMatch(rule, /background|border|color|min-height|font/);
  });
});
