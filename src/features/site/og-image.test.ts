import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import pt from "../../../messages/pt-BR.json";

import { OG_INK, ogTitle } from "./og-image";

describe("imagem Open Graph", () => {
  it("keeps a short title at 76px, uncut", () => {
    assert.deepEqual(ogTitle("Roadmap"), { fontSize: 76 });
    assert.deepEqual(ogTitle("x".repeat(54)), { fontSize: 76 });
    assert.ok(pt.site.landing.title.length <= 54);
    assert.deepEqual(ogTitle(pt.site.landing.title), { fontSize: 76 });
  });

  it("drops a title over 54 characters to 60px and cuts at 3 lines", () => {
    assert.deepEqual(ogTitle("x".repeat(55)), { fontSize: 60, lineClamp: 3 });
    assert.ok(pt.site.landing.lede.length > 54);
    assert.deepEqual(ogTitle(pt.site.landing.lede), { fontSize: 60, lineClamp: 3 });
  });

  it("uses the token ink and the app logo mark", () => {
    const tokens = readFileSync(new URL("../../ui/styles/tokens.css", import.meta.url), "utf8");
    assert.equal(tokens.match(/--color-ink: (#[0-9a-f]{6});/)?.[1], OG_INK.toLowerCase());
    const source = readFileSync(new URL("./og-image.tsx", import.meta.url), "utf8");
    assert.match(source, /import \{ LOGO_COLOR, LOGO_PIN \} from "@\/ui\/app\/logo";/);
    assert.doesNotMatch(source, /1a73e8|0f172a/i);
  });
});
