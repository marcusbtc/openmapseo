import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { PURCHASE_PATH } from "./purchase-path";

describe("where an app screen sends a person who needs credits", () => {
  it("app screens send a buyer to the in-app purchase page, not to the public pricing page", () => {
    assert.equal(PURCHASE_PATH, "/app/purchase");
    assert.doesNotMatch(readFileSync(new URL("../../app/app/profile/page.tsx", import.meta.url), "utf8"), /href="\/pricing"/);
    const files = ["features/health/read-now.tsx", "features/citations/check-now.tsx", "features/organic-rank/track-button.tsx", "features/domain/analyze-form.tsx", "features/competitors/search.tsx", "features/competitors/gap-search.tsx", "features/ai-overview/check-button.tsx", "features/grid/run-grid.tsx"];
    for (const file of files) {
      const source = readFileSync(new URL(`../../${file}`, import.meta.url), "utf8");
      assert.doesNotMatch(source, /href="\/pricing"/, file);
      assert.match(source, /href=\{PURCHASE_PATH\}/, file);
    }
  });
});
