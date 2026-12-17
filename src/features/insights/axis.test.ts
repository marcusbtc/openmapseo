import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { AXIS_LABEL_GAP, AXIS_TIERS, MAX_AXIS_LABELS, axisLabelWidth, axisLabels, axisTicks, labelBox, ticksFit } from "./axis";

const counts = Array.from({ length: 200 }, (_, k) => k + 1);
const labelWidths = [axisLabelWidth(["Dec 4"]), axisLabelWidth(["Nov 17"]), axisLabelWidth(["18 sept"]), axisLabelWidth(["17 de nov."])];

describe("insights chart x-axis", () => {
  it("measures a label by its longest text in the mono font", () => {
    assert.equal(axisLabelWidth(["Dec 4", "Nov 17"]), 44);
    assert.equal(axisLabelWidth(["17 de nov."]), 72);
    assert.equal(axisLabelWidth([]), 0);
  });

  it("no two labels overlap at any tier width, for any series length and label width", () => {
    for (const tier of AXIS_TIERS) {
      for (const width of labelWidths) {
        for (const count of counts) {
          const ticks = axisTicks(count, tier.fitWidth, width);
          for (let k = 1; k < ticks.length; k += 1) {
            const [, end] = labelBox(ticks[k - 1], count, tier.fitWidth, width);
            const [start] = labelBox(ticks[k], count, tier.fitWidth, width);
            assert.ok(start - end >= AXIS_LABEL_GAP, `${tier.name} ${width}px ${count} points: ${ticks.join(",")}`);
          }
        }
      }
    }
  });

  it("keeps the first and the last date, in order, within the label cap", () => {
    for (const count of counts.filter((n) => n > 1)) {
      for (const width of labelWidths) {
        const ticks = axisTicks(count, 200, width);
        assert.ok(ticks.length >= 2 && ticks.length <= MAX_AXIS_LABELS);
        assert.equal(ticks[0], 0);
        assert.equal(ticks.at(-1), count - 1);
        assert.deepEqual([...ticks].sort((a, b) => a - b), [...new Set(ticks)]);
      }
    }
    assert.deepEqual(axisTicks(1, 200, 44), [0]);
    assert.deepEqual(axisTicks(0, 200, 44), []);
  });

  it("shows fewer dates on a phone than on a desktop", () => {
    assert.deepEqual(axisTicks(30, 640, 44), [0, 6, 12, 17, 23, 29]);
    assert.deepEqual(axisTicks(30, 260, 44), [0, 10, 19, 29]);
    assert.deepEqual(axisTicks(30, 200, 44), [0, 15, 29]);
    assert.deepEqual(axisTicks(30, 260, 72), [0, 15, 29]);
    assert.deepEqual(axisTicks(30, 200, 72), [0, 29]);
    assert.deepEqual(axisTicks(30, 120, 72), [29]);
  });

  it("the old six labels overlap on a 390 px phone and the thinned ones do not", () => {
    const phoneAxis = 272;
    assert.equal(ticksFit([0, 6, 12, 17, 23, 29], 30, phoneAxis, 44), false);
    assert.equal(ticksFit(axisTicks(30, 260, 44), 30, phoneAxis, 44), true);
  });

  it("tags each label with the widths that show it", () => {
    const labels = axisLabels(30, 44);
    for (const tier of AXIS_TIERS) {
      assert.deepEqual(
        labels.filter((label) => label.tiers.includes(tier.name)).map((label) => label.index),
        axisTicks(30, tier.fitWidth, 44),
      );
    }
    assert.ok(labels.every((label) => label.tiers.length > 0));
  });

  it("the stylesheet switches label sets at the same widths as the tiers", () => {
    const css = readFileSync(new URL("./insights.css", import.meta.url), "utf8");
    const [first, ...rest] = AXIS_TIERS;
    assert.equal(first.minWidth, 0);
    assert.match(css, new RegExp(`\\.ins-chart-x span\\[data-axis~="${first.name}"\\] \\{ display: block; \\}`));
    for (const tier of rest) {
      assert.equal(tier.fitWidth, tier.minWidth);
      assert.match(css, new RegExp(`@container ins-axis \\(min-width: ${tier.minWidth}px\\) \\{[^}]*\\}\\s*\\.ins-chart-x span\\[data-axis~="${tier.name}"\\] \\{ display: block; \\}`));
    }
  });
});
