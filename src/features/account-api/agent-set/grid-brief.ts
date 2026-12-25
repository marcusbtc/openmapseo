import { gridMetrics, roundMetric } from "@/features/grid/metrics";
import { LEVEL_DEPTH } from "@/features/grid/model";
import type { GridReadingView } from "@/features/grid/store";

type Reading = Pick<GridReadingView, "id" | "tamanho" | "level" | "pins" | "spacing" | "pontos" | "concorrentes" | "lidaEm">;
type Rival = Reading["concorrentes"][number];

const TOP = 3;
const RIVALS_SHOWN = 8;
const NOT_FOUND = "-";

const SIDES = {
  north: (row: number) => row < 0,
  south: (row: number) => row > 0,
  west: (_: number, column: number) => column < 0,
  east: (_: number, column: number) => column > 0,
} as const;

export type Side = keyof typeof SIDES;
export const SIDE_NAMES = Object.keys(SIDES) as [Side, ...Side[]];

const top3 = (ranks: ReadonlyArray<number | null>) => ranks.filter((rank) => rank !== null && rank <= TOP).length;
const pick = <T>(values: readonly T[], pins: readonly number[]) => pins.map((pin) => values[pin]!);

function pinsOf(reading: Reading, side: Side): number[] {
  const middle = (reading.tamanho - 1) / 2;
  return reading.pontos.flatMap((point, pin) => (SIDES[side](point.row - middle, point.column - middle) ? [pin] : []));
}

function averageRank(ranks: ReadonlyArray<number | null>, reading: Reading): number {
  return roundMetric(gridMetrics(ranks.map((rank) => ({ rank })), LEVEL_DEPTH[reading.level]).atrp);
}

const ranksOf = (reading: Reading) => reading.pontos.map((point) => point.rank);

const samePins = (one: Reading, other: Reading) =>
  one.spacing === other.spacing && one.pontos.length === other.pontos.length && one.pontos.every((point, pin) => point.row === other.pontos[pin]!.row && point.column === other.pontos[pin]!.column);

function leaderOf(reading: Reading, pins: readonly number[]) {
  const best = reading.concorrentes
    .map((rival) => ({ name: rival.name, inTop3: top3(pick(rival.ranks, pins)), averageRank: averageRank(pick(rival.ranks, pins), reading) }))
    .sort((a, b) => b.inTop3 - a.inTop3 || a.averageRank - b.averageRank)[0];
  return best ?? null;
}

function sidesOf(reading: Reading, before: Reading | null) {
  return SIDE_NAMES.flatMap((side) => {
    const pins = pinsOf(reading, side);
    if (!pins.length) return [];
    const own = pick(ranksOf(reading), pins);
    return {
      side,
      pins: pins.length,
      inTop3: top3(own),
      notFound: own.filter((rank) => rank === null).length,
      averageRank: averageRank(own, reading),
      previousAverageRank: before ? averageRank(pick(ranksOf(before), pins), before) : null,
      leader: leaderOf(reading, pins),
    };
  });
}

const sameRival = (rival: Rival) => (other: Rival) => other.key === rival.key || other.name === rival.name;

function rivalsOf(reading: Reading, before: Reading | null) {
  const own = ranksOf(reading);
  const missing = LEVEL_DEPTH[reading.level] + 1;
  return reading.concorrentes
    .map((rival) => {
      const earlier = before?.concorrentes.find(sameRival(rival));
      return {
        name: rival.name,
        rating: rival.rating,
        reviews: rival.reviews,
        inTop3: top3(rival.ranks),
        previousInTop3: before ? top3(earlier?.ranks ?? []) : null,
        pinsAheadOfYou: rival.ranks.filter((rank, pin) => (rank ?? missing) < (own[pin] ?? missing)).length,
        averageRank: averageRank(rival.ranks, reading),
      };
    })
    .sort((a, b) => b.inTop3 - a.inTop3 || a.averageRank - b.averageRank)
    .slice(0, RIVALS_SHOWN);
}

function mapRows(reading: Reading): string[] {
  return Array.from({ length: reading.tamanho }, (_, row) =>
    Array.from({ length: reading.tamanho }, (_, column) => {
      const point = reading.pontos.find((candidate) => candidate.row === row && candidate.column === column);
      return point ? String(point.rank ?? NOT_FOUND) : "x";
    }).join(" "),
  );
}

export function gridBrief(reading: Reading, before: Reading | null) {
  const comparable = before && samePins(reading, before) ? before : null;
  const metrics = before ? gridMetrics(before.pontos, LEVEL_DEPTH[before.level]) : null;
  return {
    previous: before && metrics ? { id: before.id, readAt: before.lidaEm.toISOString(), solv: metrics.solv, averageRank: roundMetric(metrics.atrp), inTop3: metrics.inTop3, total: metrics.total, samePins: comparable !== null } : null,
    sides: sidesOf(reading, comparable),
    rivals: rivalsOf(reading, comparable),
    rivalsFound: reading.concorrentes.length,
    rows: mapRows(reading),
  };
}
