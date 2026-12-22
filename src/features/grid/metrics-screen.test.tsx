import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { shiftCenter } from "./grid-center";
import { GridScreen } from "./grid-screen";
import { readingView } from "./grid-view";
import { gridPoints, gridSize, type GridLevel } from "./model";

const BUSINESS = { latitude: -25.5, longitude: -54.6 };
const RANKS = [1, 2, null, 4, 3, null, 8, null, 12];

function vista(options: { level?: GridLevel; movedKm?: number; ranks?: Array<number | null> } = {}) {
  const size = gridSize(3)!;
  const gridCenter = options.movedKm ? shiftCenter(BUSINESS, options.movedKm * 1000, 0) : null;
  const pontos = gridPoints(gridCenter ?? BUSINESS, size).map((point, i) => ({ ...point, rank: (options.ranks ?? RANKS)[i] ?? null }));
  return readingView({
    nome: "Meu Pet",
    leitura: {
      palavra: "pet shop",
      tamanho: size,
      level: options.level,
      pontos,
      lidaEm: new Date("2026-12-01T12:00:00Z"),
      center: BUSINESS,
      gridCenter,
      concorrentes: [{ key: "cid:2", name: "Vizinho", category: null, rating: null, reviews: null, ranks: pontos.map(() => 2) }],
    },
  });
}

describe("ARP, ATRP and SoLV on the grid result", () => {
  it("shows the three named metrics next to the nearby average, each with a plain hint", () => {
    const html = renderToStaticMarkup(<GridScreen vista={vista()} form={<p>form</p>} />);
    assert.match(html, /data-grid="metric-arp"[^]*?ARP[^]*?>5\.0<[^]*?Average rank at the pins where you show up in the top 20/);
    assert.match(html, /data-grid="metric-atrp"[^]*?ATRP[^]*?>10\.3<[^]*?A pin where you are not in the top 20 counts as 21\./);
    assert.match(html, /data-grid="top3-share"[^]*?SoLV[^]*?33%[^]*?3 of 9 pins/);
    assert.match(html, /Nearby average/);
    assert.match(html, /What ARP, ATRP and SoLV mean/);
  });

  it("counts a miss as 101 at the ultra level", () => {
    const html = renderToStaticMarkup(<GridScreen vista={vista({ level: "ultra", ranks: [45, null, 2, 2, 2, 2, 2, 2, 2] })} form={<p>form</p>} />);
    assert.match(html, /not in the top 100 counts as 101\./);
    assert.match(html, /data-grid="metric-arp"[^]*?>7\.4</);
  });

  it("shows a dash when the business ranks at no pin", () => {
    const html = renderToStaticMarkup(<GridScreen vista={vista({ ranks: Array(9).fill(null) })} form={<p>form</p>} />);
    assert.match(html, /data-grid="metric-arp"[^]*?>–<[^]*?Not in the top 20 at any pin/);
  });

  it("puts ARP, ATRP and SoLV columns in the comparison with the other businesses", () => {
    const html = renderToStaticMarkup(<GridScreen vista={vista()} form={<p>form</p>} />);
    assert.match(html, /<th scope="col"[^>]*>ARP<\/th>[^]*?<th scope="col"[^>]*>ATRP<\/th>[^]*?<th scope="col"[^>]*>SoLV<\/th>/);
  });

  it("says where a moved grid was centred, labels the centre pin as such and marks the business", () => {
    const html = renderToStaticMarkup(<GridScreen vista={vista({ movedKm: 1 })} form={<p>form</p>} />);
    assert.match(html, /data-grid="center-note"[^>]*>Grid centred 1 km from the business</);
    assert.match(html, /aria-label="Row 2, column 2 \(grid centre\), rank 3"/);
    assert.match(html, /data-grid="business-pin"/);
    const far = renderToStaticMarkup(<GridScreen vista={vista({ movedKm: 30 })} form={<p>form</p>} />);
    assert.match(far, /Grid centred 30 km from the business/);
    assert.doesNotMatch(far, /data-grid="business-pin"/);
    const plain = renderToStaticMarkup(<GridScreen vista={vista()} form={<p>form</p>} />);
    assert.doesNotMatch(plain, /data-grid="center-note"/);
    assert.doesNotMatch(plain, /data-grid="business-pin"/);
    assert.match(plain, /\(your address\), rank 3/);
  });
});
