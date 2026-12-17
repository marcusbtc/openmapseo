import assert from "node:assert/strict";
import { describe, it } from "node:test";

import en from "../../messages/en.json";
import es from "../../messages/es.json";
import ptBR from "../../messages/pt-BR.json";

import { HEALTH_ITEMS, healthCount, screenTitle } from "./health";

describe("demo titles and health", () => {
  it("builds the title with the screen name", () => {
    assert.equal(screenTitle("Health"), "Health · Open Map SEO");
    assert.equal(screenTitle("Saúde"), "Saúde · Open Map SEO");
    assert.equal(screenTitle("Salud"), "Salud · Open Map SEO");
    assert.equal(screenTitle("Demo"), "Demo · Open Map SEO");
    assert.notEqual(screenTitle("Health"), "Open Map SEO · Open Map SEO");
  });

  it("counts the health line from the rows", () => {
    const count = healthCount();
    const openItems = HEALTH_ITEMS.filter((item) => item.open).length;
    assert.equal(count.total, HEALTH_ITEMS.length);
    assert.equal(count.open, openItems);
    assert.equal(count.pass, HEALTH_ITEMS.length - openItems);
    for (const body of [en.screens.health.body, ptBR.screens.health.body, es.screens.health.body]) {
      assert.match(body, /\{total/);
      assert.match(body, /\{pass/);
      assert.match(body, /\{open/);
      assert.doesNotMatch(body, /Five|Three|Cinco|Três|Tres|two|dois|dos/);
    }
  });
});
