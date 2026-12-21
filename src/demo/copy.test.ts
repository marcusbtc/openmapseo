import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import en from "../../messages/en.json";
import es from "../../messages/es.json";
import pt from "../../messages/pt-BR.json";

import { readHomeSource } from "@/features/site/home-source";

function leaves(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") return Object.values(value).flatMap(leaves);
  return [];
}

const FORBIDDEN =
  /trustpilot|US\$\s*9\b|US\$\s*49\b|raise to [68]|aumento para [68]|sube a [68]|OpenSEO/i;

describe("copy", () => {
  it("opens by naming the sample and promises no result or timing", () => {
    assert.equal(en.demo.title, "Open Map SEO on a sample bakery");
    assert.equal(en.demo.lede, "Every screen here uses example data, and the tour spends no credits");
    assert.equal(pt.demo.title, "O Open Map SEO numa padaria de exemplo");
    assert.equal(pt.demo.lede, "Todas as telas aqui usam dados de exemplo, e o tour não gasta créditos");
    assert.equal(es.demo.title, "Open Map SEO en una panadería de ejemplo");
    assert.equal(es.demo.lede, "Todas las pantallas usan datos de ejemplo, y el recorrido no gasta créditos");
    for (const catalogo of [en, es, pt]) {
      assert.doesNotMatch(`${catalogo.demo.title} ${catalogo.demo.lede}`, /\d+ ?min|more customers|mais clientes|más clientes/i);
    }
  });

  it("names one sample business on the home page and in the demo", () => {
    const landing = readHomeSource();
    assert.match(landing, /Padaria do Largo/);
    assert.doesNotMatch(landing, /Pet Shop/);
    for (const catalogo of [en, es, pt]) {
      assert.equal(catalogo.screens.profile.title, "Padaria do Largo");
      assert.equal(catalogo.popup.place, "Padaria do Largo");
      assert.match(catalogo.ceu.exemploComando, /Padaria do Largo/);
      assert.match(catalogo.site.home.faq1q, /Padaria do Largo/);
      assert.doesNotMatch(leaves(catalogo.site.home).join("\n"), /pet shop|mascotas|Asunci[oó]n|Assunção|Luque/i);
    }
  });

  it("does not promise open source, social proof or an unapproved price", () => {
    for (const catalogo of [en, es, pt]) {
      assert.doesNotMatch(leaves(catalogo).join("\n"), FORBIDDEN);
    }
  });

  it("shows the monthly plans and marks the sample", () => {
    assert.equal(en.ceu.exemploRotulo, "Example");
    assert.match(en.ceu.exemploBloco, /french bread/);
    assert.match(pt.ceu.exemploBloco, /pão francês/);
    assert.match(en.ceu.rankLede, /1 credit/);
    const pricing = readFileSync(new URL("../app/(site)/pricing/page.tsx", import.meta.url), "utf8");
    for (const catalogo of [en, es, pt]) {
      assert.match(catalogo.ceu.precoLede, /^\{count\} /);
      assert.match(catalogo.site.items.credits.lede, /^\{count\} /);
      assert.match(catalogo.site.hub.title, /^\{count\} /);
    }
    assert.match(pricing, /precoLede", \{ count: MONTHLY_PLANS\.length \}/);
    assert.match(pt.ceu.precoTitle, /Créditos/);
  });
});
