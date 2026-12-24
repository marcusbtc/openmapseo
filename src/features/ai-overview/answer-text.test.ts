import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { answerParagraphs } from "./answer-text";

describe("the text of an AI answer", () => {
  it("drops the Markdown marks and keeps the bold names", () => {
    const text = "## Bakeries\n\n- **Alder Bread**: open early [1](https://guide.example/a)\n* See [the guide](https://guide.example)\n![photo](https://guide.example/p.png)";
    assert.deepEqual(answerParagraphs(text, "Maple Crumbs"), [
      { pieces: [{ text: "Bakeries", strong: false }], you: false },
      { pieces: [{ text: "• ", strong: false }, { text: "Alder Bread", strong: true }, { text: ": open early", strong: false }], you: false },
      { pieces: [{ text: "• See the guide", strong: false }], you: false },
    ]);
  });

  it("marks the paragraph that names the business", () => {
    assert.deepEqual(answerParagraphs("Try **Alder Bread**.\nMaple Crumbs is close.", "Maple Crumbs").map((p) => p.you), [false, true]);
  });

  it("a cut bold mark leaves no asterisks", () => {
    assert.deepEqual(answerParagraphs("Try **Alder Br…", "Maple Crumbs")[0]!.pieces, [{ text: "Try Alder Br…", strong: false }]);
  });
});
