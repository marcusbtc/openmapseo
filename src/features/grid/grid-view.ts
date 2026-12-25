import {
  SAMPLE_GRID,
  searchMaps,
  rankBand,
  readKeyword,
  readSize,
  gridListCost,
  mosaicSlot,
  osmMosaic,
  gridSummary,
  DEFAULT_LEVEL,
  DEFAULT_SIZE,
  LEVEL_DEPTH,
  spacingKm,
  STEP_METERS,
  type PinOffset,
  type SpacingMeters,
  type GridLevel,
  type RankBand,
  type Mosaic,
  type GridSummary,
  type GridPoint,
  type GridSize,
} from "@/features/grid/model";
import type { Competitor } from "@/features/grid/scan";
import { centerDistanceKm, movedCenter } from "@/features/grid/grid-center";
import { gridMetrics, type GridMetrics } from "@/features/grid/metrics";
import type { Center, Place } from "@/features/grid/lattice";

export type PointView = {
  row: number;
  column: number;
  rank: number | null;
  left: number;
  topo: number;
  band: RankBand;
  center: boolean;
};

export type WhoRow = {
  key: string;
  name: string;
  you: boolean;
  category: string | null;
  bands: Array<{ band: RankBand; point: PointView }>;
  summary: GridSummary;
  metrics: GridMetrics;
};

export type GridView = {
  source: "exemplo" | "real";
  name: string;
  keyword: string;
  size: GridSize;
  level: GridLevel;
  custom: boolean;
  spacingKm: number;
  credits: number;
  mosaic: Mosaic;
  points: PointView[];
  summary: GridSummary;
  metrics: GridMetrics;
  centerKm: number | null;
  businessSlot: Place | null;
  who: WhoRow[];
  readAt: Date | null;
};

function visibleSlot(place: Place): Place | null {
  return place.left >= 0 && place.left <= 100 && place.topo >= 0 && place.topo <= 100 ? place : null;
}

function buildView(input: {
  source: GridView["source"];
  name: string;
  keyword: string;
  size: GridSize;
  level?: GridLevel;
  pins?: readonly PinOffset[] | null;
  spacing?: SpacingMeters;
  points: GridPoint[];
  competitors: readonly Competitor[];
  readAt: Date | null;
  business?: Center | null;
  gridCenter?: Center | null;
}): GridView {
  const { size } = input;
  const depth = LEVEL_DEPTH[input.level ?? DEFAULT_LEVEL];
  const moved = input.business ? movedCenter(input.business, input.gridCenter ?? null) : null;
  const spacing = input.spacing ?? STEP_METERS;
  const level = input.level ?? DEFAULT_LEVEL;
  const mosaic = osmMosaic(input.points);
  const middle = (size - 1) / 2;
  const points = input.points.map(
    (point): PointView => ({
      row: point.row,
      column: point.column,
      rank: point.rank,
      band: rankBand(point.rank),
      center: point.row === middle && point.column === middle,
      ...mosaicSlot(point, mosaic),
    }),
  );
  const summary = gridSummary(input.points, size);
  const rowOf = (key: string, name: string, you: boolean, category: string | null, ranks: ReadonlyArray<number | null>): WhoRow => {
    const withRank = points.map((p, i) => ({ ...p, rank: ranks[i] ?? null, band: rankBand(ranks[i] ?? null) }));
    return { key: key, name: name, you: you, category: category, bands: withRank.map((p) => ({ band: p.band, point: p })), summary: gridSummary(withRank, size), metrics: gridMetrics(withRank, depth) };
  };
  const who = [
    rowOf("voce", input.name, true, null, input.points.map((p) => p.rank)),
    ...input.competitors.filter((c) => c.ranks.length === points.length).map((c) => rowOf(c.key, c.name, false, c.category, c.ranks)),
  ].sort((a, b) => a.summary.nearbyAverage - b.summary.nearbyAverage || Number(b.you) - Number(a.you));
  return {
    source: input.source,
    name: input.name,
    keyword: input.keyword,
    size,
    level,
    custom: (input.pins ?? null) !== null || spacing !== STEP_METERS,
    spacingKm: spacingKm(spacing),
    credits: gridListCost(level, input.points.length),
    mosaic,
    summary: summary,
    metrics: gridMetrics(input.points, depth),
    centerKm: moved && input.business ? centerDistanceKm(input.business, moved) : null,
    businessSlot: moved && input.business ? visibleSlot(mosaicSlot(input.business, mosaic)) : null,
    points: points,
    who: who,
    readAt: input.readAt,
  };
}

export function gridView(input: { rawSize?: string; rawKeyword?: string | string[] }): GridView {
  const size = readSize(input.rawSize, DEFAULT_SIZE);
  const result = searchMaps({
    keyword: readKeyword(input.rawKeyword),
    center: SAMPLE_GRID.center,
    size: size,
  });
  return buildView({ source: "exemplo", name: SAMPLE_GRID.name, keyword: result.keyword, size: size, points: result.points, competitors: [], readAt: null });
}

export function readingView(input: {
  name: string;
  reading: {
    palavra: string;
    size: GridSize;
    level?: GridLevel;
    pins?: readonly PinOffset[] | null;
    spacing?: SpacingMeters;
    pontos: GridPoint[];
    concorrentes: readonly Competitor[];
    lidaEm: Date;
    center?: Center | null;
    gridCenter?: Center | null;
  };
}): GridView {
  const { reading } = input;
  return buildView({
    source: "real",
    name: input.name,
    keyword: reading.palavra,
    size: reading.size,
    level: reading.level,
    pins: reading.pins,
    spacing: reading.spacing,
    points: reading.pontos,
    competitors: reading.concorrentes,
    readAt: reading.lidaEm,
    business: reading.center ?? null,
    gridCenter: reading.gridCenter ?? null,
  });
}
