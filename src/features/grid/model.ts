import { CURRENT_PRICE, listPrice, quote, regularPrice, unitsPerPrice, type PriceItem } from "@/features/gbp/prices";

import {
  DEFAULT_SPACING,
  latticePoints,
  offsetCells,
  offsetsSide,
  readOffsets,
  spacingFromKm,
  squareCells,
  type Center,
  type LatticeCell,
  type PinOffset,
  type SpacingMeters,
} from "./lattice";

export {
  DEFAULT_SPACING,
  LATTICE_REACH,
  LATTICE_SIDE,
  PIN_LIMIT,
  SPACING_METERS,
  cellOffsets,
  mosaicSlot,
  osmMosaic,
  readOffsets,
  shapeKey,
  spacingFromKm,
  spacingKm,
  squareOffsets,
  storedSpacing,
  type Center,
  type LatticeCell,
  type Mosaic,
  type PinOffset,
  type Place,
  type SpacingMeters,
} from "./lattice";

declare const sizeMark: unique symbol;

export type GridSize = number & { readonly [sizeMark]: true };

export type GridPoint = Center & {
  row: number;
  column: number;
  rank: number | null;
};

export type MapsResult = {
  fonte: "exemplo";
  palavra: string;
  pontos: GridPoint[];
  creditos: number;
};

export type RankBand = "topo" | "meio" | "fundo" | "fora";

export const RANK_BAND_ATTR: Record<RankBand, string> = { topo: "top", meio: "middle", fundo: "bottom", fora: "outside" };

export const GRID_LEVELS = ["standard", "premium", "ultra"] as const;

export type GridLevel = (typeof GRID_LEVELS)[number];

export const DEFAULT_LEVEL: GridLevel = "standard";

export const STANDARD_DEPTH = 20;

export const LEVEL_DEPTH: Record<GridLevel, number> = { standard: STANDARD_DEPTH, premium: STANDARD_DEPTH, ultra: 100 };

export const LEVEL_PRICE_ITEM: Record<GridLevel, PriceItem> = { standard: "gradePonto", premium: "gradePontoPremium", ultra: "gradePontoUltra" };

export function gridLevel(raw: unknown): GridLevel | null {
  if (raw === undefined || raw === null) return DEFAULT_LEVEL;
  return GRID_LEVELS.find((level) => level === raw) ?? null;
}

export function storedLevel(raw: unknown): GridLevel {
  return gridLevel(raw) ?? DEFAULT_LEVEL;
}

export type LevelRate = { credits: number; points: number };

export function levelRate(level: GridLevel = DEFAULT_LEVEL): LevelRate {
  const item = LEVEL_PRICE_ITEM[level];
  return { credits: CURRENT_PRICE[item], points: unitsPerPrice(item) };
}

export function listLevelRate(level: GridLevel = DEFAULT_LEVEL, now: Date = new Date()): LevelRate {
  const item = LEVEL_PRICE_ITEM[level];
  const points = unitsPerPrice(item);
  return { credits: listPrice(item, points, now), points };
}

export function gridListCost(level: GridLevel, points: number): number {
  return listPrice(LEVEL_PRICE_ITEM[level], points);
}

export function gridCost(level: GridLevel, points: number): number {
  return quote(LEVEL_PRICE_ITEM[level], points);
}

export function gridRegularCost(level: GridLevel, points: number): number {
  return quote(LEVEL_PRICE_ITEM[level], points) === 0 ? 0 : regularPrice(LEVEL_PRICE_ITEM[level], points);
}

export const STEP_METERS = DEFAULT_SPACING;
const SIZE_MIN = 3;
const SIZE_MAX = 15;

export const SAMPLE_GRID = {
  nome: "Pet Shop do Largo",
  palavra: "banho e tosa",
  center: { latitude: -25.5163, longitude: -54.5854 },
} as const;

const KEYWORD_LIMIT = 80;

function mark(n: number): GridSize {
  return n as GridSize;
}

export const DEFAULT_SIZE = mark(7);

export function gridSize(n: number): GridSize | null {
  if (!Number.isInteger(n) || n < SIZE_MIN || n > SIZE_MAX) return null;
  return mark(n);
}

export function gridSizes(): GridSize[] {
  return Array.from({ length: SIZE_MAX - SIZE_MIN + 1 }, (_, i) => mark(SIZE_MIN + i));
}

export function readSize(raw: string | undefined, defaultValue: GridSize): GridSize {
  if (raw === undefined) return defaultValue;
  return gridSize(Number(raw)) ?? defaultValue;
}

export function readKeyword(raw: string | string[] | undefined): string {
  const first = Array.isArray(raw) ? raw.find((part) => typeof part === "string") : raw;
  const text = (typeof first === "string" ? first : "").trim().replace(/\s+/g, " ");
  if (!text) return SAMPLE_GRID.palavra;
  return [...text].slice(0, KEYWORD_LIMIT).join("");
}

export function rankBand(rank: number | null): RankBand {
  if (rank === null) return "fora";
  if (rank <= 3) return "topo";
  if (rank <= 10) return "meio";
  if (rank <= STANDARD_DEPTH) return "fundo";
  return "fora";
}

export const RANK_OUTSIDE = STANDARD_DEPTH + 1;

export type GridSummary = {
  total: number;
  media: number;
  nearbyAverage: number;
  noTopo3: number;
  top3Percent: number;
  noTopo20: number;
  found: number;
  bands: Record<RankBand, number>;
};

export function pointRing(point: { row: number; column: number }, size: number): number {
  const middle = (size - 1) / 2;
  return Math.round(Math.max(Math.abs(point.row - middle), Math.abs(point.column - middle)));
}

export function ringWeight(ring: number): number {
  if (ring <= 1) return 3;
  if (ring === 2) return 2;
  return 1;
}

export function gridSummary(points: readonly { row: number; column: number; rank: number | null }[], size: number): GridSummary {
  const bands: Record<RankBand, number> = { topo: 0, meio: 0, fundo: 0, fora: 0 };
  let soma = 0;
  let weightSum = 0;
  let pesos = 0;
  let found = 0;
  for (const point of points) {
    const value = Math.min(point.rank ?? RANK_OUTSIDE, RANK_OUTSIDE);
    if (point.rank !== null) found += 1;
    const weight = ringWeight(pointRing(point, size));
    soma += value;
    weightSum += value * weight;
    pesos += weight;
    bands[rankBand(point.rank)] += 1;
  }
  const total = points.length;
  return {
    total,
    media: total ? soma / total : 0,
    nearbyAverage: pesos ? weightSum / pesos : 0,
    noTopo3: bands.topo,
    top3Percent: top3Percent(bands.topo, total),
    noTopo20: total - bands.fora,
    found,
    bands,
  };
}

export function gridPoints(center: Center, size: GridSize): Array<Center & LatticeCell> {
  return latticePoints(center, size, DEFAULT_SPACING);
}

export type GridShape = { size: GridSize; spacing: SpacingMeters; pins: PinOffset[] | null };

export function oddSizes(): GridSize[] {
  return gridSizes().filter((size) => size % 2 === 1);
}

export function oddSize(size: number): GridSize {
  return gridSize(size % 2 === 1 ? size : Math.min(size + 1, SIZE_MAX)) ?? DEFAULT_SIZE;
}

export function gridShape(input: { size: unknown; pins?: unknown; spacingKm?: unknown }): GridShape | null {
  const spacing = spacingFromKm(input.spacingKm);
  if (spacing === null) return null;
  if (input.pins === undefined || input.pins === null) {
    const size = typeof input.size === "number" ? gridSize(input.size) : null;
    return size ? { size, spacing, pins: null } : null;
  }
  const offsets = readOffsets(input.pins);
  if (!offsets) return null;
  const size = mark(offsetsSide(offsets));
  return { size, spacing, pins: offsets.length === size * size ? null : offsets };
}

export function shapeCells(shape: Pick<GridShape, "size" | "pins">): LatticeCell[] {
  return shape.pins ? offsetCells(shape.pins, shape.size) : squareCells(shape.size);
}

export function shapePoints(center: Center, shape: GridShape): Array<Center & LatticeCell> {
  return latticePoints(center, shape.size, shape.spacing, shapeCells(shape));
}

export function isPlainShape(shape: Pick<GridShape, "pins" | "spacing">): boolean {
  return shape.pins === null && shape.spacing === DEFAULT_SPACING;
}

export function searchMaps(search: { palavra: string; center: Center; tamanho: GridSize }): MapsResult {
  return {
    fonte: "exemplo",
    palavra: search.palavra,
    pontos: gridPoints(search.center, search.tamanho).map((point) => ({ ...point, rank: sampleRank(point.row, point.column, search.tamanho) })),
    creditos: gridListCost(DEFAULT_LEVEL, search.tamanho * search.tamanho),
  };
}

function sampleRank(row: number, column: number, size: number): number | null {
  const middle = (size - 1) / 2;
  const dist = Math.hypot(row - middle, column - middle);
  if (dist < 0.01) return 1;
  if (dist <= 1.01) return 2 + ((row + column) % 3);
  if (dist <= 2.01) return 5 + ((row * 3 + column) % 6);
  if (dist <= 4.01) return 11 + ((row + column * 2) % 8);
  return null;
}

export function top3Percent(inTop3: number, total: number): number {
  if (!Number.isFinite(inTop3) || !Number.isFinite(total) || total <= 0 || inTop3 <= 0) return 0;
  return Math.min(100, Math.round((inTop3 / total) * 100));
}
