import assert from "node:assert/strict";
import test from "node:test";

import { CURRENT_PRICE, listPrice, quote, unitsPerPrice } from "@/features/gbp/prices";

import {
  DEFAULT_LEVEL,
  GRID_LEVELS,
  LEVEL_DEPTH,
  LEVEL_PRICE_ITEM,
  gridCost,
  gridListCost,
  levelRate,
  gridLevel,
  storedLevel,
  SAMPLE_GRID,
  STEP_METERS,
  pointRing,
  searchMaps,
  rankBand,
  readKeyword,
  readSize,
  mosaicSlot,
  osmMosaic,
  ringWeight,
  gridSummary,
  gridSize,
  gridSizes,
} from "./model";

function haversineDistanceMeters(aLat: number, aLon: number, bLat: number, bLon: number) {
  const R = 6_378_137;
  const paraRad = (g: number) => (g * Math.PI) / 180;
  const dLat = paraRad(bLat - aLat);
  const dLon = paraRad(bLon - aLon);
  const lat1 = paraRad(aLat);
  const lat2 = paraRad(bLat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.min(1, Math.sqrt(h)));
}

test("sizes go from 3×3 to 15×15, one by one", () => {
  assert.deepEqual(gridSizes(), [3, 4, 5, 6, 7, 8, 9, 10, 11, 12, 13, 14, 15]);
  for (const n of gridSizes()) assert.equal(gridSize(n), n);
  assert.equal(gridSize(2), null);
  assert.equal(gridSize(16), null);
  assert.equal(gridSize(7.5), null);
  assert.equal(gridSize(Number.NaN), null);
});

function withBilling(value: string | undefined, body: () => void) {
  const before = process.env.BILLING;
  if (value === undefined) delete process.env.BILLING;
  else process.env.BILLING = value;
  try {
    body();
  } finally {
    if (before === undefined) delete process.env.BILLING;
    else process.env.BILLING = before;
  }
}

const STANDARD_COSTS = [
  [3, 3],
  [5, 9],
  [7, 17],
  [9, 27],
  [15, 75],
] as const;

test("a standard reading costs 1 credit for every 3 points, rounded up once per reading", () => {
  withBilling(undefined, () => {
    assert.deepEqual(levelRate("standard"), { credits: 1, points: 3 });
    assert.deepEqual(levelRate(), levelRate("standard"));
    for (const [side, cost] of STANDARD_COSTS) {
      assert.equal(gridCost("standard", side * side), cost, `${side}x${side}`);
      assert.equal(gridListCost("standard", side * side), cost, `${side}x${side}`);
    }
    assert.deepEqual([1, 2, 3, 4, 6, 7].map((points) => gridCost("standard", points)), [1, 1, 1, 2, 2, 3]);
  });
});

test("premium costs 2 credits per point and ultra 4, with no rounding", () => {
  withBilling(undefined, () => {
    assert.deepEqual(levelRate("premium"), { credits: 2, points: 1 });
    assert.deepEqual(levelRate("ultra"), { credits: 4, points: 1 });
    for (const [side] of STANDARD_COSTS) {
      assert.equal(gridCost("premium", side * side), 2 * side * side);
      assert.equal(gridCost("ultra", side * side), 4 * side * side);
    }
  });
});

test("the cost of a reading is the amount the ledger debits for the same level and points", () => {
  withBilling(undefined, () => {
    for (const level of GRID_LEVELS) {
      for (const side of gridSizes()) {
        const points = side * side;
        assert.equal(gridCost(level, points), quote(LEVEL_PRICE_ITEM[level], points));
        assert.equal(gridCost(level, points), listPrice(LEVEL_PRICE_ITEM[level], points));
        assert.equal(gridCost(level, points), Math.ceil((CURRENT_PRICE[LEVEL_PRICE_ITEM[level]] * points) / unitsPerPrice(LEVEL_PRICE_ITEM[level])));
      }
    }
  });
});

test("with billing off a reading costs 0 at every level, and the listed price stays", () => {
  withBilling("off", () => {
    for (const level of GRID_LEVELS) {
      for (const side of gridSizes()) assert.equal(gridCost(level, side * side), 0);
    }
    assert.equal(gridListCost("standard", 49), 17);
    assert.equal(gridListCost("ultra", 49), 196);
  });
});

test("a cost needs a whole number of points, at least 1", () => {
  for (const points of [0, -3, 1.5, Number.NaN]) assert.throws(() => gridCost("standard", points), TypeError);
});

test("reading the URL rejects an invalid size and trims the keyword", () => {
  const defaultValue = gridSize(7);
  assert.ok(defaultValue);
  assert.equal(readSize("9", defaultValue), 9);
  assert.equal(readSize("15", defaultValue), 15);
  assert.equal(readSize("4", defaultValue), 4);
  assert.equal(readSize("2", defaultValue), 7);
  assert.equal(readSize(undefined, defaultValue), 7);
  assert.equal(readSize("3x3", defaultValue), 7);
  assert.equal(readKeyword("  tosa fina  "), "tosa fina");
  assert.equal(readKeyword(""), SAMPLE_GRID.palavra);
  assert.equal(readKeyword(undefined), SAMPLE_GRID.palavra);
  assert.equal(readKeyword("a".repeat(200)).length, 80);
  assert.equal(readKeyword(["tosa", "banho"]), "tosa");
  assert.equal(readKeyword([]), SAMPLE_GRID.palavra);
  const cut = readKeyword("a".repeat(79) + "🐶");
  assert.equal([...cut].length, 80);
  assert.equal(cut.endsWith("🐶"), true);
  assert.doesNotThrow(() => encodeURIComponent(cut));
});

test("the sample grid does not hit the network and charges one credit per point", () => {
  const size = gridSize(7);
  assert.ok(size);
  const original = globalThis.fetch;
  globalThis.fetch = () => {
    throw new Error("rede");
  };
  try {
    const result = searchMaps({
      palavra: SAMPLE_GRID.palavra,
      center: SAMPLE_GRID.center,
      tamanho: size,
    });
    assert.equal(result.fonte, "exemplo");
    assert.equal(result.pontos.length, 49);
    assert.equal(result.creditos, 17);
    assert.equal(result.creditos, gridListCost("standard", result.pontos.length));
    const again = searchMaps({
      palavra: SAMPLE_GRID.palavra,
      center: SAMPLE_GRID.center,
      tamanho: size,
    });
    assert.deepEqual(again.pontos, result.pontos);
  } finally {
    globalThis.fetch = original;
  }
});

test("the middle of an odd grid sits at the center and each step is 1 km", () => {
  const size = gridSize(5);
  assert.ok(size);
  const { pontos } = searchMaps({
    palavra: "banho e tosa",
    center: SAMPLE_GRID.center,
    tamanho: size,
  });
  const middle = pontos.find((p) => p.row === 2 && p.column === 2);
  const north = pontos.find((p) => p.row === 1 && p.column === 2);
  assert.ok(middle && north);
  assert.equal(middle.rank, 1);
  assert.ok(Math.abs(middle.latitude - SAMPLE_GRID.center.latitude) < 1e-6);
  assert.ok(Math.abs(middle.longitude - SAMPLE_GRID.center.longitude) < 1e-6);
  assert.ok(north.latitude > middle.latitude);
  const meters = haversineDistanceMeters(middle.latitude, middle.longitude, north.latitude, north.longitude);
  assert.ok(Math.abs(meters - STEP_METERS) < 5, `passo ${meters}`);
});

test("15×15 lists 75 credits for 225 points and leaves points outside the top 20", () => {
  const size = gridSize(15);
  assert.ok(size);
  const { pontos, creditos } = searchMaps({
    palavra: SAMPLE_GRID.palavra,
    center: SAMPLE_GRID.center,
    tamanho: size,
  });
  assert.equal(pontos.length, 225);
  assert.equal(creditos, 75);
  assert.ok(pontos.some((p) => p.rank === null));
  assert.equal(pontos.find((p) => p.row === 7 && p.column === 7)?.rank, 1);
  for (const p of pontos) {
    assert.ok(p.rank === null || (Number.isInteger(p.rank) && p.rank >= 1 && p.rank <= 20));
  }
});

test("an even grid stays centered on the business", () => {
  const size = gridSize(4);
  assert.ok(size);
  const { pontos, creditos } = searchMaps({
    palavra: SAMPLE_GRID.palavra,
    center: SAMPLE_GRID.center,
    tamanho: size,
  });
  assert.equal(creditos, 6);
  const lat = pontos.reduce((s, p) => s + p.latitude, 0) / pontos.length;
  const lon = pontos.reduce((s, p) => s + p.longitude, 0) / pontos.length;
  assert.ok(Math.abs(lat - SAMPLE_GRID.center.latitude) < 1e-4);
  assert.ok(Math.abs(lon - SAMPLE_GRID.center.longitude) < 1e-4);
});

test("the rank bands are the ones the screen paints", () => {
  assert.equal(rankBand(1), "topo");
  assert.equal(rankBand(3), "topo");
  assert.equal(rankBand(4), "meio");
  assert.equal(rankBand(10), "meio");
  assert.equal(rankBand(11), "fundo");
  assert.equal(rankBand(20), "fundo");
  assert.equal(rankBand(null), "fora");
});

test("the OSM mosaic covers each point and points to the public tiles", () => {
  const size = gridSize(9);
  assert.ok(size);
  const { pontos } = searchMaps({
    palavra: SAMPLE_GRID.palavra,
    center: SAMPLE_GRID.center,
    tamanho: size,
  });
  const mosaic = osmMosaic(pontos);
  assert.ok(mosaic.tiles.length >= 1);
  assert.ok(mosaic.tiles.length <= 25);
  for (const tile of mosaic.tiles) {
    assert.equal(tile.url, `https://tile.openstreetmap.org/${mosaic.zoom}/${tile.x}/${tile.y}.png`);
  }
  for (const point of pontos) {
    const place = mosaicSlot(point, mosaic);
    assert.ok(place.left > 0 && place.left < 100);
    assert.ok(place.topo > 0 && place.topo < 100);
  }
  const middle = pontos.find((p) => p.row === 4 && p.column === 4);
  assert.ok(middle);
  const middlePlace = mosaicSlot(middle, mosaic);
  assert.ok(Math.abs(middlePlace.left - 50) < 15);
  assert.ok(Math.abs(middlePlace.topo - 50) < 15);
});

test("the summary counts bands and averages and weighs points near the address more", () => {
  const points = [
    { row: 0, column: 0, rank: 4 },
    { row: 0, column: 1, rank: 2 },
    { row: 0, column: 2, rank: null },
    { row: 1, column: 0, rank: 12 },
    { row: 1, column: 1, rank: 1 },
    { row: 1, column: 2, rank: 3 },
    { row: 2, column: 0, rank: 8 },
    { row: 2, column: 1, rank: 2 },
    { row: 2, column: 2, rank: 20 },
  ];
  const r = gridSummary(points, 3);
  assert.equal(r.total, 9);
  assert.deepEqual(r.bands, { topo: 4, meio: 2, fundo: 2, fora: 1 });
  assert.equal(r.noTopo3, 4);
  assert.equal(r.noTopo20, 8);
  assert.equal(r.media, (4 + 2 + 21 + 12 + 1 + 3 + 8 + 2 + 20) / 9);
  assert.equal(r.nearbyAverage, r.media);
  assert.equal(pointRing({ row: 0, column: 6 }, 7), 3);
  assert.equal(pointRing({ row: 3, column: 3 }, 7), 0);
  assert.deepEqual([0, 1, 2, 3, 4].map(ringWeight), [3, 3, 2, 1, 1]);
  const grande = gridSummary(searchMaps({ palavra: "x", center: SAMPLE_GRID.center, tamanho: readSize("7", readSize(undefined, gridSizes()[0])) }).pontos, 7);
  assert.equal(grande.total, 49);
  assert.ok(grande.nearbyAverage < grande.media);
});

test("the level is standard when missing and null when unknown", () => {
  assert.deepEqual([...GRID_LEVELS], ["standard", "premium", "ultra"]);
  assert.equal(DEFAULT_LEVEL, "standard");
  assert.equal(gridLevel(undefined), "standard");
  assert.equal(gridLevel(null), "standard");
  for (const level of GRID_LEVELS) assert.equal(gridLevel(level), level);
  for (const raw of ["", "Standard", "turbo", " ultra", 1, true, {}, ["ultra"]]) assert.equal(gridLevel(raw), null);
  assert.equal(storedLevel("turbo"), "standard");
  assert.equal(storedLevel("ultra"), "ultra");
});

test("each level has its depth, price item and rate", () => {
  assert.deepEqual(LEVEL_DEPTH, { standard: 20, premium: 20, ultra: 100 });
  assert.deepEqual(LEVEL_PRICE_ITEM, { standard: "gradePonto", premium: "gradePontoPremium", ultra: "gradePontoUltra" });
  assert.deepEqual(GRID_LEVELS.map((level) => levelRate(level)), [{ credits: 1, points: 3 }, { credits: 2, points: 1 }, { credits: 4, points: 1 }]);
  assert.deepEqual(GRID_LEVELS.map((level) => gridListCost(level, 49)), [17, 98, 196]);
});

test("a rank past 20 stays outside the top 20 in the bands and the averages, and still counts as found", () => {
  assert.equal(rankBand(20), "fundo");
  assert.equal(rankBand(21), "fora");
  assert.equal(rankBand(100), "fora");
  const r = gridSummary(
    [
      { row: 0, column: 0, rank: 1 },
      { row: 0, column: 1, rank: 45 },
      { row: 1, column: 0, rank: 100 },
      { row: 1, column: 1, rank: null },
    ],
    2,
  );
  assert.deepEqual(r.bands, { topo: 1, meio: 0, fundo: 0, fora: 3 });
  assert.equal(r.noTopo20, 1);
  assert.equal(r.found, 3);
  assert.equal(r.media, (1 + 21 + 21 + 21) / 4);
});
