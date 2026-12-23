import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { openPickedBusiness } from "./switch-result";

describe("switching the business on the health page", () => {
  it("opens the health page without the old business, reading, comparison or page after a switch", () => {
    const opened: string[] = [];
    assert.deepEqual(openPickedBusiness({ ok: true }, (href) => opened.push(href)), { ok: true });
    assert.deepEqual(opened, ["/app/health"]);
  });

  it("stays on the page when the switch is refused", () => {
    const opened: string[] = [];
    assert.deepEqual(openPickedBusiness({ ok: false, codigo: "papel" }, (href) => opened.push(href)), { ok: false, codigo: "papel" });
    assert.deepEqual(opened, []);
  });

  it("is the switch the picker of the whole team runs", () => {
    const picker = readFileSync(new URL("./health-picker.tsx", import.meta.url), "utf8");
    assert.match(picker, /swap=\{async \(profileId\) => openPickedBusiness\(await setPrimaryAction\(profileId\), \(href\) => router\.replace\(href\)\)\}/);
  });
});
