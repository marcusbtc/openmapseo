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
  chave: string;
  nome: string;
  voce: boolean;
  categoria: string | null;
  bands: Array<{ band: RankBand; rotulo: PointView }>;
  resumo: GridSummary;
  metrics: GridMetrics;
};

export type VistaGrade = {
  fonte: "exemplo" | "real";
  nome: string;
  palavra: string;
  tamanho: GridSize;
  level: GridLevel;
  custom: boolean;
  spacingKm: number;
  creditos: number;
  mosaic: Mosaic;
  pontos: PointView[];
  resumo: GridSummary;
  metrics: GridMetrics;
  centerKm: number | null;
  businessSlot: Place | null;
  quem: WhoRow[];
  lidaEm: Date | null;
};

function visibleSlot(place: Place): Place | null {
  return place.left >= 0 && place.left <= 100 && place.topo >= 0 && place.topo <= 100 ? place : null;
}

function buildView(input: {
  fonte: VistaGrade["fonte"];
  nome: string;
  palavra: string;
  tamanho: GridSize;
  level?: GridLevel;
  pins?: readonly PinOffset[] | null;
  spacing?: SpacingMeters;
  pontos: GridPoint[];
  concorrentes: readonly Competitor[];
  lidaEm: Date | null;
  business?: Center | null;
  gridCenter?: Center | null;
}): VistaGrade {
  const { tamanho } = input;
  const depth = LEVEL_DEPTH[input.level ?? DEFAULT_LEVEL];
  const moved = input.business ? movedCenter(input.business, input.gridCenter ?? null) : null;
  const spacing = input.spacing ?? STEP_METERS;
  const level = input.level ?? DEFAULT_LEVEL;
  const mosaic = osmMosaic(input.pontos);
  const middle = (tamanho - 1) / 2;
  const points = input.pontos.map(
    (point): PointView => ({
      row: point.row,
      column: point.column,
      rank: point.rank,
      band: rankBand(point.rank),
      center: point.row === middle && point.column === middle,
      ...mosaicSlot(point, mosaic),
    }),
  );
  const summary = gridSummary(input.pontos, tamanho);
  const rowOf = (key: string, name: string, you: boolean, category: string | null, ranks: ReadonlyArray<number | null>): WhoRow => {
    const withRank = points.map((p, i) => ({ ...p, rank: ranks[i] ?? null, band: rankBand(ranks[i] ?? null) }));
    return { chave: key, nome: name, voce: you, categoria: category, bands: withRank.map((p) => ({ band: p.band, rotulo: p })), resumo: gridSummary(withRank, tamanho), metrics: gridMetrics(withRank, depth) };
  };
  const who = [
    rowOf("voce", input.nome, true, null, input.pontos.map((p) => p.rank)),
    ...input.concorrentes.filter((c) => c.ranks.length === points.length).map((c) => rowOf(c.key, c.name, false, c.category, c.ranks)),
  ].sort((a, b) => a.resumo.nearbyAverage - b.resumo.nearbyAverage || Number(b.voce) - Number(a.voce));
  return {
    fonte: input.fonte,
    nome: input.nome,
    palavra: input.palavra,
    tamanho,
    level,
    custom: (input.pins ?? null) !== null || spacing !== STEP_METERS,
    spacingKm: spacingKm(spacing),
    creditos: gridListCost(level, input.pontos.length),
    mosaic,
    resumo: summary,
    metrics: gridMetrics(input.pontos, depth),
    centerKm: moved && input.business ? centerDistanceKm(input.business, moved) : null,
    businessSlot: moved && input.business ? visibleSlot(mosaicSlot(input.business, mosaic)) : null,
    pontos: points,
    quem: who,
    lidaEm: input.lidaEm,
  };
}

export function vistaGrade(input: { rawSize?: string; rawKeyword?: string | string[] }): VistaGrade {
  const size = readSize(input.rawSize, DEFAULT_SIZE);
  const result = searchMaps({
    palavra: readKeyword(input.rawKeyword),
    center: SAMPLE_GRID.center,
    tamanho: size,
  });
  return buildView({ fonte: "exemplo", nome: SAMPLE_GRID.nome, palavra: result.palavra, tamanho: size, pontos: result.pontos, concorrentes: [], lidaEm: null });
}

export function readingView(input: {
  nome: string;
  leitura: {
    palavra: string;
    tamanho: GridSize;
    level?: GridLevel;
    pins?: readonly PinOffset[] | null;
    spacing?: SpacingMeters;
    pontos: GridPoint[];
    concorrentes: readonly Competitor[];
    lidaEm: Date;
    center?: Center | null;
    gridCenter?: Center | null;
  };
}): VistaGrade {
  const { leitura } = input;
  return buildView({
    fonte: "real",
    nome: input.nome,
    palavra: leitura.palavra,
    tamanho: leitura.tamanho,
    level: leitura.level,
    pins: leitura.pins,
    spacing: leitura.spacing,
    pontos: leitura.pontos,
    concorrentes: leitura.concorrentes,
    lidaEm: leitura.lidaEm,
    business: leitura.center ?? null,
    gridCenter: leitura.gridCenter ?? null,
  });
}
