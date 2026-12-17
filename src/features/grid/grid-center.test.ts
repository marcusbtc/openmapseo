import assert from "node:assert/strict";
import test from "node:test";

import { CENTER_REACH_KM, centerDistanceKm, movedCenter, parseCoordinates, readCenterInput, shiftCenter, withinReach } from "./grid-center";
import { shapePoints, type GridShape, type GridSize } from "./model";

const BUSINESS = { latitude: -25.5163, longitude: -54.5854 };

test("no centre means the business pin", () => {
  assert.equal(readCenterInput(undefined), null);
  assert.equal(readCenterInput(null), null);
});

test("a centre needs a finite latitude and longitude on the globe", () => {
  assert.deepEqual(readCenterInput({ latitude: -25.5, longitude: -54.6 }), { latitude: -25.5, longitude: -54.6 });
  assert.equal(readCenterInput({ latitude: 91, longitude: 0 }), "invalid");
  assert.equal(readCenterInput({ latitude: 0, longitude: -181 }), "invalid");
  assert.equal(readCenterInput({ latitude: Number.NaN, longitude: 0 }), "invalid");
  assert.equal(readCenterInput({ latitude: "-25.5", longitude: -54.6 }), "invalid");
  assert.equal(readCenterInput({ latitude: -25.5 }), "invalid");
  assert.equal(readCenterInput("-25.5,-54.6"), "invalid");
});

test("the centre must stay within 50 km of the business", () => {
  assert.equal(CENTER_REACH_KM, 50);
  const near = shiftCenter(BUSINESS, 30_000, 30_000);
  const far = shiftCenter(BUSINESS, 40_000, 40_000);
  assert.ok(Math.abs(centerDistanceKm(BUSINESS, near) - 42.4) < 0.3);
  assert.equal(withinReach(BUSINESS, near), true);
  assert.equal(withinReach(BUSINESS, far), false);
});

test("a centre within a metre of the business is not a moved centre", () => {
  assert.equal(movedCenter(BUSINESS, { ...BUSINESS }), null);
  assert.equal(movedCenter(BUSINESS, null), null);
  const moved = shiftCenter(BUSINESS, 2_000, 0);
  assert.deepEqual(movedCenter(BUSINESS, moved), moved);
});

test("typed coordinates read as latitude, longitude", () => {
  assert.deepEqual(parseCoordinates(" -25.51, -54.58 "), { latitude: -25.51, longitude: -54.58 });
  assert.deepEqual(parseCoordinates("-25.51 -54.58"), { latitude: -25.51, longitude: -54.58 });
  assert.deepEqual(parseCoordinates("-25.51;-54.58"), { latitude: -25.51, longitude: -54.58 });
  assert.equal(parseCoordinates("Rua 3A 211, Goiânia"), null);
  assert.equal(parseCoordinates("95, 10"), null);
  assert.equal(parseCoordinates(""), null);
});

test("pins are laid out around the chosen centre, not the business", () => {
  const center = shiftCenter(BUSINESS, 5_000, -3_000);
  const shape: GridShape = { size: 3 as GridSize, spacing: 1_000, pins: null };
  const points = shapePoints(center, shape);
  const middle = points.find((p) => p.row === 1 && p.column === 1)!;
  assert.ok(Math.abs(middle.latitude - center.latitude) < 1e-9);
  assert.ok(Math.abs(middle.longitude - center.longitude) < 1e-9);
  const north = points.find((p) => p.row === 0 && p.column === 1)!;
  assert.ok(Math.abs(centerDistanceKm(center, north) - 1) < 0.01);
  assert.ok(Math.abs(centerDistanceKm(BUSINESS, middle) - Math.hypot(5, 3)) < 0.05);
});
