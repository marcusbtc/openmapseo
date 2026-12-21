import assert from "node:assert/strict";
import test from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { GridScreen } from "./grid-screen";
import { vistaGrade } from "./grid-view";

function htmlDa(input: { rawSize?: string; rawKeyword?: string | string[] } = {}) {
  return renderToStaticMarkup(<GridScreen vista={vistaGrade(input)} />);
}

test("the default screen shows 17 credits, the 7×7 grid and the sample map", () => {
  const html = htmlDa();
  assert.match(html, /lang="en"/);
  assert.match(html, /class="oml-page gr"/);
  assert.match(html, /Rank grid/);
  assert.match(html, /Pet Shop do Largo/);
  assert.match(html, /banho e tosa/);
  assert.match(html, /17 credits/);
  assert.doesNotMatch(html, /1 per point/);
  assert.match(html, /Example data, not a real Maps search/);
  assert.equal((html.match(/class="oml-btn"/g) ?? []).length, 1);
  assert.match(html, /role="img"/);
  assert.match(html, /aria-current="true">7×7</);
  assert.match(html, /href="\/app\/grid\?n=3&amp;q=banho%20e%20tosa"/);
  assert.match(html, /href="\/app\/grid\?n=9&amp;q=banho%20e%20tosa"/);
  assert.match(html, /href="\/app\/grid\?n=15&amp;q=banho%20e%20tosa"/);
  assert.match(html, /https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png/);
  assert.match(html, /href="https:\/\/www\.openstreetmap\.org\/copyright"/);
  assert.equal((html.match(/class="cx-grid-dot"/g) ?? []).length, 49);
});

test("15×15 uses the same control and costs 75 credits", () => {
  const html = htmlDa({ rawSize: "15" });
  assert.match(html, /75 credits/);
  assert.match(html, /aria-current="true">15×15</);
  assert.equal((html.match(/class="cx-grid-dot"/g) ?? []).length, 225);
  assert.match(html, /outside the top 20/);
});

test("an invalid size goes back to 7×7 and the URL keyword stays in the links", () => {
  assert.match(htmlDa({ rawSize: "2" }), /17 credits/);
  assert.match(htmlDa({ rawSize: "99", rawKeyword: "tosa" }), /href="\/app\/grid\?n=9&amp;q=tosa"/);
  assert.match(htmlDa({ rawKeyword: "tosa" }), /· tosa ·/);
  assert.match(htmlDa({ rawKeyword: ["tosa", "banho"] }), /q=tosa/);
  assert.match(htmlDa({ rawKeyword: `${"a".repeat(79)}🐶` }), /href="\/app\/grid\?n=7/);
});

test("a grid read on Maps has no sample badge, with the date and the other businesses in the table", async () => {
  const { gridPoints, gridSize } = await import("@/features/grid/model");
  const { readingView } = await import("./grid-view");
  const size = gridSize(3)!;
  const points = gridPoints({ latitude: -25.5, longitude: -54.6 }, size).map((p, i) => ({ ...p, rank: i === 0 ? null : 4 }));
  const vista = readingView({
    nome: "Meu Pet",
    leitura: {
      palavra: "pet shop",
      tamanho: size,
      pontos: points,
      lidaEm: new Date("2026-12-01T12:00:00Z"),
      concorrentes: [
        { key: "cid:2", name: "Vizinho Forte", category: "Pet shop", rating: 4.8, reviews: 90, ranks: points.map(() => 1) },
        { key: "cid:3", name: "Lista curta", category: null, rating: null, reviews: null, ranks: [1] },
      ],
    },
  });
  assert.equal(vista.fonte, "real");
  const html = renderToStaticMarkup(<GridScreen vista={vista} form={<p>formulario-real</p>} />);
  assert.doesNotMatch(html, /data-example/);
  assert.match(html, /formulario-real/);
  assert.doesNotMatch(html, /action="\/app\/grid"/);
  assert.match(html, /“pet shop” on a 3×3 grid, searched/);
  assert.ok(html.indexOf("Vizinho Forte") < html.indexOf("Meu Pet <span"));
  assert.doesNotMatch(html, /Lista curta/);
  assert.doesNotMatch(html, /Run a real grid/);
  assert.equal((html.match(/class="cx-grid-dot"/g) ?? []).length, 9);
});

test("an ultra grid keeps the first ten businesses and folds the rest, with ranks past 20 on the pins", async () => {
  const { gridPoints, gridSize } = await import("@/features/grid/model");
  const { readingView } = await import("./grid-view");
  const size = gridSize(3)!;
  const points = gridPoints({ latitude: -25.5, longitude: -54.6 }, size).map((p, i) => ({ ...p, rank: i === 0 ? null : i === 1 ? 45 : 2 }));
  const vista = readingView({
    nome: "Meu Pet",
    leitura: {
      palavra: "pet shop",
      tamanho: size,
      level: "ultra",
      pontos: points,
      lidaEm: new Date("2026-12-01T12:00:00Z"),
      concorrentes: Array.from({ length: 99 }, (_, i) => ({ key: `cid:${i}`, name: `Business ${i + 1}`, category: null, rating: null, reviews: null, ranks: points.map(() => i + 2) })),
    },
  });
  assert.equal(vista.level, "ultra");
  assert.equal(vista.quem.length, 100);
  const html = renderToStaticMarkup(<GridScreen vista={vista} form={<p>form</p>} />);
  const [visible, folded] = html.split("Show the other");
  assert.equal((visible.match(/<tr/g) ?? []).length - 1, 10);
  assert.match(folded, /^ 90 businesses/);
  assert.equal((folded.match(/<tr/g) ?? []).length - 1, 90);
  assert.match(html, /searched .* · Ultra, top 100/);
  assert.match(html, /outside the top 100/);
  assert.match(html, />100\+</);
  assert.match(html, /data-band="outside"[^>]*aria-label="Row 1, column 2, rank 45"[^>]*>45</);
  assert.doesNotMatch(html, /outside the top 20/);
});

test("a standard grid still says top 20 on its pins", async () => {
  const html = htmlDa({ rawSize: "15" });
  assert.match(html, />20\+</);
  assert.doesNotMatch(html, /\{n\}/);
});
