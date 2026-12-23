import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { openPickedBusiness } from "./switch-result";

describe("switching the business on the health page", () => {
  it("opens the health page without the old business, reading, comparison or page after a switch", () => {
    assert.throws(
      () => openPickedBusiness({ ok: true }),
      (error: unknown) => typeof error === "object" && error !== null && "digest" in error && String(error.digest).split(";")[2] === "/app/health",
    );
  });

  it("stays on the page when the switch is refused", () => {
    assert.deepEqual(openPickedBusiness({ ok: false, codigo: "papel" }), { ok: false, codigo: "papel" });
  });

  it("is the switch the health page hands to the picker", () => {
    const page = readFileSync(new URL("../../app/app/health/page.tsx", import.meta.url), "utf8");
    assert.match(page, /<PrimaryPicker [^\n]*swap=\{switchHealthBusiness\}/);
  });
});
