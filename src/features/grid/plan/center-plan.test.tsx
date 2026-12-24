import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { centerDistanceKm, shiftCenter } from "../grid-center";
import { dragMeters, fullPlan, inView, PLAN_TEXT_KEYS, planPreview, type PlanTexts } from "./plan";
import { PlanMap } from "./plan-map";

const BUSINESS = { latitude: -16.6769539, longitude: -49.2754011 };
const en = JSON.parse(readFileSync(new URL("../../../../messages/en.json", import.meta.url), "utf8")) as { app: { grid: Record<string, string> } };
const TEXTS = Object.fromEntries(PLAN_TEXT_KEYS.map((key) => [key, en.app.grid[key]!])) as PlanTexts;

function render(center: { latitude: number; longitude: number }, moved: boolean) {
  const plan = planPreview(center, 5, 1_000, BUSINESS);
  const state = fullPlan(5, 1_000);
  return renderToStaticMarkup(
    <PlanMap plan={plan} active={state.active} texts={TEXTS} name="Padaria" address={null} city="Goiânia" source="exact" spanKm={4} moved={moved} onCenterMove={() => {}} tools={{ onToggle: () => {}, onAddRing: () => {}, onReset: () => {}, canAddRing: true, canReset: false, ringAdded: false }} />,
  );
}

describe("moving the grid centre on the plan", () => {
  it("lays the preview around the chosen centre and places the business pin apart from it", () => {
    const moved = shiftCenter(BUSINESS, 1_000, 1_000);
    const plan = planPreview(moved, 5, 1_000, BUSINESS);
    const middle = plan.pins.find((pin) => pin.row === 0 && pin.column === 0)!;
    const southWest = plan.pins.find((pin) => pin.row === 1 && pin.column === -1)!;
    assert.ok(Math.abs(plan.business.left - southWest.left) < 0.5, `${plan.business.left} ${southWest.left}`);
    assert.ok(Math.abs(plan.business.topo - southWest.topo) < 0.5);
    assert.ok(plan.business.left < middle.left && plan.business.topo > middle.topo);
    assert.equal(inView(plan.business), true);
    assert.equal(inView(planPreview(shiftCenter(BUSINESS, 30_000, 0), 5, 1_000, BUSINESS).business), false);
  });

  it("turns a drag in pixels into metres north and east, one pin step per spacing", () => {
    const plan = planPreview(BUSINESS, 5, 1_000);
    const width = 400;
    const height = (400 * plan.height) / plan.width;
    const step = (plan.pitchX / 100) * width;
    const moved = dragMeters(plan, step, 0, width, height);
    assert.ok(Math.abs(moved.east - 1_000) < 1);
    assert.equal(moved.north, 0);
    const up = dragMeters(plan, 0, -(plan.pitchY / 100) * height * 2, width, height);
    assert.ok(Math.abs(up.north - 2_000) < 1);
    assert.deepEqual(dragMeters(plan, 10, 10, 0, 0), { north: 0, east: 0 });
    const target = shiftCenter(BUSINESS, up.north, moved.east);
    assert.ok(Math.abs(centerDistanceKm(BUSINESS, target) - Math.hypot(1, 2)) < 0.01);
  });

  it("renders the centre as a labelled control and keeps the business pin on the map while it is in view", () => {
    const html = render(shiftCenter(BUSINESS, 1_000, 0), true);
    assert.match(html, /data-grid="center-pin"[^>]*aria-label="Grid centre: drag it or use the arrow keys to move the grid"/);
    assert.match(html, /class="gr-plan-pin"/);
    assert.match(html, /around the grid centre\./);
    const plain = render(BUSINESS, false);
    assert.match(plain, /around the business\./);
    const far = render(shiftCenter(BUSINESS, 30_000, 0), true);
    assert.doesNotMatch(far, /class="gr-plan-pin"/);
  });
});
