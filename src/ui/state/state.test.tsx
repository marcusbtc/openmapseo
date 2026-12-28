import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createTranslator, type Messages } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";

import { count, sum } from "./state";
import type { Translate } from "@/platform/i18n/translator";
import { StateIcon, More, Summary } from "./state-view";

const read = (c: string) => readFileSync(new URL(c, import.meta.url), "utf8");
const MSG = { "pt-BR": JSON.parse(read("../../../messages/pt-BR.json")), en: JSON.parse(read("../../../messages/en.json")), es: JSON.parse(read("../../../messages/es.json")) } as Record<string, Messages>;
const ts = (loc: string) => createTranslator({ locale: loc, messages: MSG[loc], namespace: "app.status" }) as unknown as Translate;

describe("visual state: count", () => {
  it("counts each state and sums the total", () => {
    const c = count(["ok", "ok", "parcial", "falta", "desconhecido", "ok"]);
    assert.deepEqual(c, { ok: 3, parcial: 1, falta: 1, desconhecido: 1 });
    assert.equal(sum(c), 6);
  });
});

describe("visual state: components", () => {
  it("what is up to date sits behind a native details, closed", () => {
    const html = renderToStaticMarkup(<More summary="Ver itens em dia (3)">x</More>);
    assert.match(html, /^<details class="oml-fold oml-fold-line"><summary>Ver itens em dia \(3\)<\/summary>x<\/details>$/);
    assert.doesNotMatch(html, /open/);
  });

  it("the icon is decorative for screen readers (the word states it)", () => {
    assert.match(renderToStaticMarkup(<StateIcon state="falta" />), /aria-hidden="true"/);
  });

  it("the summary is one line with number and word, a thin proportional bar and alt text", () => {
    const html = renderToStaticMarkup(<Summary count={{ ok: 6, parcial: 2, falta: 3, desconhecido: 0 }} ts={ts("pt-BR")} />);
    assert.match(html, /<strong>6<\/strong><span>Ok<\/span>/);
    assert.match(html, /<strong>2<\/strong><span>Parcial<\/span>/);
    assert.match(html, /<strong>3<\/strong><span>Faltando<\/span>/);
    assert.match(html, /aria-label="Ok: 6\. Parcial: 2\. Faltando: 3\. Desconhecido: 0\."/);
    assert.match(html, /<i data-state="ok" style="flex-grow:6">/);
    assert.match(html, /<i data-state="missing" style="flex-grow:3">/);
    assert.doesNotMatch(html, /<i data-state="unknown"/);
    assert.doesNotMatch(html, /<span>Desconhecido<\/span>/);
  });

  it("a state with zero does not show in the summary; unknown shows when it exists", () => {
    const html = renderToStaticMarkup(<Summary count={{ ok: 1, parcial: 0, falta: 0, desconhecido: 2 }} ts={ts("es")} />);
    assert.match(html, /<strong>2<\/strong><span>Desconocido<\/span>/);
    assert.match(html, /<i data-state="unknown" style="flex-grow:2">/);
    assert.doesNotMatch(html, /<span>Parcial<\/span>|<span>Falta<\/span>/);
  });

  it("without items, nothing", () => {
    assert.equal(renderToStaticMarkup(<Summary count={{ ok: 0, parcial: 0, falta: 0, desconhecido: 0 }} ts={ts("en")} />), "");
  });
});

describe("visual state: style", () => {
  const css = read("./state.css").replace(/\/\*[\s\S]*?\*\//g, "");

  it("no gradient or glow, and the colors are the grid's", () => {
    assert.doesNotMatch(css, /gradient|box-shadow|text-shadow|filter:/);
    assert.match(css, /--est-color: var\(--color-success\)/);
    assert.match(css, /--est-color: var\(--amber-500\)/);
    assert.match(css, /--est-color: var\(--cx-red\)/);
  });

  it("rows without background, colored stripe or card inside a card", () => {
    assert.doesNotMatch(css, /\.state-line \{[^}]*(background|border-left|border-radius)/);
    assert.match(css, /\.state-line \{[^}]*border-top: 1px solid var\(--color-line\)/);
  });

  it("the bar is thin", () => {
    assert.match(css, /\.state-bar \{[^}]*height: 4px/);
  });
});
