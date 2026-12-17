import { gridSummary } from "@/features/grid/model";

export type SamplePin = number | null | "voce";

export const SAMPLE_GRID_SIDE = 7;

export const SAMPLE_CENTER_RANK = 2;

export const SAMPLE_GRID_DATA: readonly SamplePin[] = [
  3, 2, 1, 4, 6, 9, 14,
  2, 1, 1, 2, 5, 8, 12,
  4, 1, 1, 1, 3, 6, 11,
  6, 2, 1, "voce", 4, 7, 16,
  9, 5, 3, 4, 6, 10, null,
  13, 8, 6, 7, 9, 15, null,
  null, 12, 10, 11, 14, null, null,
];

export function sampleGridRanks(grid: readonly SamplePin[] = SAMPLE_GRID_DATA): Array<number | null> {
  return grid.map((rank) => (rank === "voce" ? SAMPLE_CENTER_RANK : rank));
}

export type SampleGridStats = { points: number; average: number; inTop3: number };

export function sampleGridStats(grid: readonly SamplePin[] = SAMPLE_GRID_DATA, side = SAMPLE_GRID_SIDE): SampleGridStats {
  const points = sampleGridRanks(grid).map((rank, index) => ({ row: Math.floor(index / side), column: index % side, rank }));
  const summary = gridSummary(points, side);
  return { points: summary.total, average: Math.round(summary.media * 10) / 10, inTop3: summary.noTopo3 };
}
