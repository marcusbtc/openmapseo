import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { offset } from "@/features/grid/lattice";

import { pinStep, stepsFrom, streetMap } from "./street-map";

const curitiba = { latitude: -25.4284, longitude: -49.2733 };

describe("the street map behind the pins", () => {
  it("covers the whole card around the center, on every size of grid", () => {
    for (const [spacing, size] of [[500, 3], [1_000, 7], [2_000, 9], [5_000, 15]] as const) {
      const { tiles, side } = streetMap(curitiba, spacing, size);
      const px = pinStep(size);
      assert.ok(Math.min(...tiles.map((tile) => tile.left)) * px <= -830);
      assert.ok((Math.max(...tiles.map((tile) => tile.left)) + side) * px >= 490);
      assert.ok(Math.min(...tiles.map((tile) => tile.top)) * px <= -265);
      assert.ok((Math.max(...tiles.map((tile) => tile.top)) + side) * px >= 265);
    }
  });

  it("asks for few tiles and never shows them much larger than they are", () => {
    for (const [spacing, size] of [[500, 3], [1_000, 7], [2_000, 9], [5_000, 15]] as const) {
      const { tiles, side } = streetMap(curitiba, spacing, size);
      assert.ok(tiles.length <= 50, `${tiles.length} tiles`);
      assert.ok(side * pinStep(size) <= 256 / 0.79);
    }
  });

  it("keeps the addresses valid next to the 180th meridian", () => {
    const { tiles } = streetMap({ latitude: 0, longitude: 179.99 }, 5_000, 7);
    for (const { url } of tiles) assert.match(url, /^https:\/\/tile\.openstreetmap\.org\/\d+\/\d+\/\d+\.png$/);
  });

  it("measures how many pins away a place is, with north above", () => {
    const place = stepsFrom(curitiba, offset(curitiba, 2_000, -1_000), 1_000);
    assert.ok(Math.abs(place.x + 1) < 0.01);
    assert.ok(Math.abs(place.y + 2) < 0.01);
    assert.deepEqual(stepsFrom(curitiba, curitiba, 1_000), { x: 0, y: 0 });
  });
});
