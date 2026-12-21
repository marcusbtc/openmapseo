import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { SAMPLE_CENTER_RANK, SAMPLE_GRID_DATA, SAMPLE_GRID_SIDE } from "@/demo/grid";
import { translator } from "@/platform/i18n/translator";

import { nearPins } from "./near";

const pins = nearPins(translator("en", "site.home.near"));
const at = (row: number, column: number) => pins[row * SAMPLE_GRID_SIDE + column];

describe("what a customer sees from each spot of the sample map", () => {
  it("describes every pin of the sample grid with its own rank", () => {
    assert.equal(pins.length, SAMPLE_GRID_DATA.length);
    pins.forEach((pin, index) => {
      const sample = SAMPLE_GRID_DATA[index];
      assert.equal(pin.rank, sample === "voce" ? SAMPLE_CENTER_RANK : sample);
    });
  });

  it("names the place by its distance from the shop", () => {
    assert.equal(at(3, 3).place, "Your shop");
    assert.equal(at(1, 3).place, "2 km north");
    assert.equal(at(3, 6).place, "3 km east");
    assert.equal(at(4, 5).place, "1 km south, 2 km east");
    assert.equal(at(0, 0).place, "3 km north, 3 km west");
  });

  it("says in words what the rank means there", () => {
    assert.deepEqual([at(1, 1).figure, at(1, 1).meaning], ["#1", "You are in the first three results"]);
    assert.equal(at(4, 5).meaning, "You are below the first three results");
    assert.equal(at(3, 6).meaning, "You are far down the list");
    assert.deepEqual([at(6, 6).figure, at(6, 6).meaning], ["Not found", "You do not show up at all"]);
  });

  it("starts on one pin away from the shop", () => {
    const chosen = pins.filter((pin) => pin.first);
    assert.equal(chosen.length, 1);
    assert.notEqual(chosen[0].place, "Your shop");
  });
});
