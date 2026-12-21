import { SAMPLE_GRID_DATA, SAMPLE_GRID_SIDE, sampleGridRanks } from "@/demo/grid";

import { rankBand } from "./pins";

type Translate = (key: string, values?: Record<string, string | number>) => string;

export type NearPin = { rank: number | null; band: string; you: boolean; place: string; figure: string; meaning: string; first: boolean };

const FIRST = { row: 4, column: 5 };

const MEANING: Record<string, string> = { r1: "top", r2: "page", r3: "far", r4: "none" };

function placeOf(t: Translate, row: number, column: number): string {
  const center = (SAMPLE_GRID_SIDE - 1) / 2;
  const north = center - row;
  const east = column - center;
  const vertical = north === 0 ? null : t(north > 0 ? "north" : "south", { km: Math.abs(north) });
  const horizontal = east === 0 ? null : t(east > 0 ? "east" : "west", { km: Math.abs(east) });
  if (vertical && horizontal) return t("both", { first: vertical, second: horizontal });
  return vertical ?? horizontal ?? t("shop");
}

export function nearPins(t: Translate): NearPin[] {
  return sampleGridRanks().map((rank, index) => {
    const row = Math.floor(index / SAMPLE_GRID_SIDE);
    const column = index % SAMPLE_GRID_SIDE;
    return {
      rank,
      band: rankBand(SAMPLE_GRID_DATA[index]),
      you: SAMPLE_GRID_DATA[index] === "voce",
      place: placeOf(t, row, column),
      figure: rank === null ? t("missing") : t("rank", { rank }),
      meaning: t(MEANING[rankBand(rank)]),
      first: row === FIRST.row && column === FIRST.column,
    };
  });
}
