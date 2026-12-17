import assert from "node:assert/strict";
import test from "node:test";

import { gridMetrics, roundMetric } from "./metrics";

const ranks = (values: Array<number | null>) => values.map((rank) => ({ rank }));

test("ARP averages only the pins where the business ranks", () => {
  const metrics = gridMetrics(ranks([1, 3, null, 8, null, 2, null, null, 6]), 20);
  assert.equal(metrics.found, 5);
  assert.equal(metrics.arp, 4);
});

test("ATRP counts a pin outside the depth as depth + 1 and says which depth it used", () => {
  const metrics = gridMetrics(ranks([1, 3, null, 8, null, 2, null, null, 6]), 20);
  assert.equal(metrics.depth, 20);
  assert.equal(metrics.missRank, 21);
  assert.equal(metrics.atrp, (1 + 3 + 8 + 2 + 6 + 4 * 21) / 9);
});

test("SoLV is the share of pins in the top 3, 0 to 100", () => {
  assert.equal(gridMetrics(ranks([1, 3, null, 8, null, 2, null, null, 6]), 20).solv, 33);
  assert.equal(gridMetrics(ranks([1, 2, 3, 3]), 20).solv, 100);
  assert.equal(gridMetrics(ranks([4, null, 9]), 20).solv, 0);
});

test("at the ultra depth a miss counts as 101 and a rank past 20 is kept", () => {
  const metrics = gridMetrics(ranks([45, null, 2]), 100);
  assert.equal(metrics.missRank, 101);
  assert.equal(metrics.arp, (45 + 2) / 2);
  assert.equal(metrics.atrp, (45 + 101 + 2) / 3);
  assert.equal(metrics.solv, 33);
});

test("a rank deeper than the depth searched counts as a miss", () => {
  const metrics = gridMetrics(ranks([25, 2]), 20);
  assert.equal(metrics.found, 1);
  assert.equal(metrics.arp, 2);
  assert.equal(metrics.atrp, (21 + 2) / 2);
});

test("no pin found leaves ARP empty and ATRP at depth + 1", () => {
  const metrics = gridMetrics(ranks([null, null, null]), 20);
  assert.equal(metrics.arp, null);
  assert.equal(metrics.atrp, 21);
  assert.equal(metrics.solv, 0);
});

test("an empty grid has no ARP and zero ATRP and SoLV", () => {
  assert.deepEqual(gridMetrics([], 20), { depth: 20, missRank: 21, total: 0, found: 0, inTop3: 0, arp: null, atrp: 0, solv: 0 });
});

test("roundMetric keeps two decimals for the API", () => {
  assert.equal(roundMetric(4.666666), 4.67);
  assert.equal(roundMetric(null), null);
});
