import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { CURRENT_PRICE } from "@/features/gbp/prices";

import { AI_GRID_SIZES, aiGridCost, aiGridSize, cellBand, gridPoints, parseCells, parseScheduleGrid, pointViews, readScheduleGrid, summarizeGrid, type AiGridCell } from "./model";

const cell = (row: number, column: number, engine: "google" | "ai_mode", over: Partial<AiGridCell> = {}): AiGridCell => ({
  row,
  column,
  latitude: -25.4 + row / 100,
  longitude: -49.2 + column / 100,
  engine,
  ok: true,
  hasAnswer: true,
  cited: false,
  position: null,
  sentiment: null,
  sentence: null,
  mentions: [],
  sources: [],
  text: "",
  ...over,
});

describe("AI grid model", () => {
  it("only takes the small 3x3 and 5x5 grids", () => {
    assert.deepEqual([...AI_GRID_SIZES], [3, 5]);
    assert.equal(aiGridSize(3), 3);
    assert.equal(aiGridSize("5"), 5);
    assert.equal(aiGridSize(7), null);
    assert.equal(aiGridSize(undefined), 3);
  });

  it("costs one engine price per point and engine", () => {
    assert.equal(aiGridCost(3, ["ai_mode"]), 9 * CURRENT_PRICE.visaoIaBusca);
    assert.equal(aiGridCost(5, ["google", "ai_mode"]), 50 * CURRENT_PRICE.visaoIaBusca);
    assert.equal(aiGridCost(3, []), 0);
  });

  it("lays the points out around the center with the grid spacing", () => {
    const points = gridPoints({ latitude: -25.4284, longitude: -49.2733 }, 3, 1_000);
    assert.equal(points.length, 9);
    assert.deepEqual(points[4], { latitude: -25.4284, longitude: -49.2733, row: 1, column: 1 });
    assert.ok(points[0]!.latitude > points[8]!.latitude);
  });

  it("colours a point by its best position across engines", () => {
    assert.equal(cellBand([cell(0, 0, "google", { cited: true, position: 1 })]), "topo");
    assert.equal(cellBand([cell(0, 0, "google", { cited: true, position: 3 }), cell(0, 0, "ai_mode")]), "meio");
    assert.equal(cellBand([cell(0, 0, "google", { cited: true, position: 6 })]), "fundo");
    assert.equal(cellBand([cell(0, 0, "google"), cell(0, 0, "ai_mode", { ok: false, hasAnswer: false })]), "fora");
    const views = pointViews([cell(0, 0, "google", { cited: true, position: 2 }), cell(0, 0, "ai_mode", { cited: true, position: 1 }), cell(0, 1, "google")], "ai_mode");
    assert.deepEqual(
      views.map((v) => [v.row, v.column, v.best, v.mentioned, v.checked]),
      [[0, 0, 1, 1, 1]],
    );
  });

  it("gives share of AI voice over the answers read, competitors ranked and the sentiment of ours", () => {
    const cells = [
      cell(0, 0, "google", { cited: true, position: 1, sentiment: "positive", mentions: ["Clínica Sarraff"] }),
      cell(0, 0, "ai_mode", { cited: false, mentions: ["Clínica Sarraff", "Clínica Vous"] }),
      cell(0, 1, "google", { cited: true, position: 2, sentiment: "neutral", mentions: ["Clínica Sarraff"] }),
      cell(0, 1, "ai_mode", { ok: false, hasAnswer: false }),
    ];
    const summary = summarizeGrid(cells, "Fetalmed");
    assert.equal(summary.answers, 3);
    assert.equal(summary.failed, 1);
    assert.equal(summary.mentioned, 2);
    assert.equal(summary.saiv, 67);
    assert.deepEqual(summary.byEngine, [
      { engine: "google", answers: 2, mentioned: 2, saiv: 100 },
      { engine: "ai_mode", answers: 1, mentioned: 0, saiv: 0 },
    ]);
    assert.equal(summary.averagePosition, 1.5);
    assert.deepEqual(summary.sentiment, { positive: 1, neutral: 1, negative: 0 });
    assert.deepEqual(summary.competitors.slice(0, 2), [
      { name: "Clínica Sarraff", answers: 3, percent: 100, you: false },
      { name: "Fetalmed", answers: 2, percent: 67, you: true },
    ]);
  });

  it("reads stored cells back and drops broken ones", () => {
    const stored = JSON.stringify([cell(0, 0, "google", { cited: true, position: 1, sentiment: "positive" }), { row: "x" }]);
    const cells = parseCells(stored);
    assert.equal(cells.length, 1);
    assert.equal(cells[0]!.sentiment, "positive");
    assert.deepEqual(parseCells("nope"), []);
  });

  it("reads the grid a schedule repeats, or none", () => {
    assert.equal(readScheduleGrid(null), null);
    assert.deepEqual(readScheduleGrid({ prompt: " best  ultrasound ", size: 5, spacing: 2000, engines: ["ai_mode", "chatgpt"] }), { prompt: "best ultrasound", size: 5, spacing: 2000, engines: ["ai_mode"] });
    assert.equal(readScheduleGrid({ prompt: "best ultrasound", size: 9, engines: ["ai_mode"] }), "invalid");
    assert.equal(readScheduleGrid({ prompt: "best ultrasound", engines: ["claude"] }), "invalid");
    assert.deepEqual(parseScheduleGrid(JSON.stringify({ prompt: "best ultrasound", size: 3, spacing: 1000, engines: ["google"] })), { prompt: "best ultrasound", size: 3, spacing: 1000, engines: ["google"] });
    assert.equal(parseScheduleGrid("{bad"), null);
  });
});
