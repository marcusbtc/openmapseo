import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { logoColors } from "./logo-colors";

const paint = (...parts: Array<[number, readonly [number, number, number, number]]>) => parts.flatMap(([count, pixel]) => Array.from({ length: count }, () => pixel).flat());

describe("the colors offered from a logo", () => {
  it("are its exact colors, the vivid ones first, without the background", () => {
    const pixels = paint([600, [255, 255, 255, 255]], [500, [0, 0, 0, 0]], [120, [51, 73, 94, 255]], [100, [11, 107, 76, 255]], [40, [242, 184, 75, 255]]);
    assert.deepEqual(logoColors(pixels), ["#0B6B4C", "#33495E", "#F2B84B"]);
  });

  it("join close shades and skip specks", () => {
    const pixels = paint([90, [31, 110, 140, 255]], [40, [40, 118, 150, 255]], [1, [255, 0, 0, 255]]);
    assert.deepEqual(logoColors(pixels), ["#1F6E8C"]);
  });

  it("are none for a white or empty logo, and never more than the limit", () => {
    assert.deepEqual(logoColors(paint([50, [255, 255, 255, 255]])), []);
    assert.deepEqual(logoColors([]), []);
    const many = paint([10, [255, 0, 0, 255]], [10, [0, 255, 0, 255]], [10, [0, 0, 255, 255]], [10, [255, 255, 0, 255]], [10, [0, 0, 0, 255]]);
    assert.equal(logoColors(many, 3).length, 3);
  });
});
