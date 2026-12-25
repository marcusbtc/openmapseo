import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { gridBrief } = await import("./grid-brief");

type Reading = Parameters<typeof gridBrief>[0];
type RankAt = (row: number, column: number) => number | null;

const cells = Array.from({ length: 9 }, (_, pin) => ({ row: Math.floor(pin / 3), column: pin % 3 }));
const rival = (name: string, rankAt: RankAt) => ({ key: name, name, rating: 4.5, reviews: 10, ranks: cells.map(({ row, column }) => rankAt(row, column)) });
const reading = (id: string, rankAt: RankAt, rivals: ReturnType<typeof rival>[] = [], pins = cells): Reading =>
  ({ id, tamanho: 3, level: "standard", pins: null, spacing: 1000, pontos: pins.map(({ row, column }) => ({ row, column, latitude: 0, longitude: 0, rank: rankAt(row, column) })), concorrentes: rivals, lidaEm: new Date("2026-12-01T00:00:00Z") }) as unknown as Reading;

const before = reading("before", () => 2, [rival("Alpha", () => 9)]);
const now = reading("now", (row) => (row === 2 ? null : 2), [rival("Beta", () => 5), rival("Alpha", (row) => (row === 2 ? 1 : 9))]);

describe("gridBrief", () => {
  const brief = gridBrief(now, before);
  const side = (name: string) => brief.sides.find((item) => item.side === name)!;

  it("says which side fell and who leads there", () => {
    assert.deepEqual(side("south"), { side: "south", pins: 3, inTop3: 0, notFound: 3, averageRank: 21, previousAverageRank: 2, leader: { name: "Alpha", inTop3: 3, averageRank: 1 } });
    assert.equal(side("north").averageRank, 2);
  });

  it("puts the rival with most pins in the top 3 first, with the number before", () => {
    assert.deepEqual(brief.rivals.map(({ name, inTop3, previousInTop3, pinsAheadOfYou }) => ({ name, inTop3, previousInTop3, pinsAheadOfYou })), [
      { name: "Alpha", inTop3: 3, previousInTop3: 0, pinsAheadOfYou: 3 },
      { name: "Beta", inTop3: 0, previousInTop3: 0, pinsAheadOfYou: 3 },
    ]);
  });

  it("draws the map from north to south", () => assert.deepEqual(brief.rows, ["2 2 2", "2 2 2", "- - -"]));

  it("does not compare sides with a reading of other pins", () => {
    const other = gridBrief(now, reading("small", () => 2, [], cells.slice(0, 6)));
    assert.equal(other.previous!.samePins, false);
    assert.ok(other.sides.every((item) => item.previousAverageRank === null));
  });

  it("leaves out a side without pins and marks the place of a missing pin", () => {
    const north = gridBrief(reading("north", () => 1, [], cells.slice(0, 6)), null);
    assert.deepEqual(north.sides.map((item) => item.side), ["north", "west", "east"]);
    assert.equal(north.rows[2], "x x x");
    assert.equal(north.previous, null);
  });
});
