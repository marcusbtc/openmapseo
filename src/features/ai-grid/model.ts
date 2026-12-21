import { groupsCost, priceGroups } from "@/features/ai-overview/charges";
import { shareOfVoice, SENTIMENTS, type Sentiment, type VoiceShare } from "@/features/ai-overview/mentions";
import { GRID_ENGINES, isGridEngine, type GridEngine } from "@/features/ai-overview/read";
import { latticePoints, spacingOf, DEFAULT_SPACING, type Center, type SpacingMeters } from "@/features/grid/lattice";
import type { RankBand } from "@/features/grid/model";

export const AI_GRID_SIZES = [3, 5] as const;
export type AiGridSize = (typeof AI_GRID_SIZES)[number];

export const MAX_PROMPT_LENGTH = 200;
export const CELL_TEXT = 1_200;

export function aiGridSize(raw: unknown): AiGridSize | null {
  if (raw === undefined || raw === null || raw === "") return 3;
  const n = typeof raw === "string" ? Number(raw) : raw;
  return AI_GRID_SIZES.find((size) => size === n) ?? null;
}

export function aiGridSpacing(raw: unknown): SpacingMeters | null {
  if (raw === undefined || raw === null || raw === "") return DEFAULT_SPACING;
  return spacingOf(typeof raw === "string" ? Number(raw) : raw);
}

export function gridEngines(raw: readonly unknown[]): GridEngine[] {
  return GRID_ENGINES.filter((engine) => raw.includes(engine));
}

export function cleanPrompt(raw: unknown): string | null {
  if (typeof raw !== "string") return null;
  const prompt = raw.replace(/\s+/g, " ").trim().slice(0, MAX_PROMPT_LENGTH).trim();
  return prompt.length >= 3 ? prompt : null;
}

export function aiGridCost(size: number, engines: readonly GridEngine[]): number {
  return groupsCost(priceGroups(size * size, engines));
}

export function gridPoints(center: Center, size: AiGridSize, spacing: SpacingMeters): Array<Center & { row: number; column: number }> {
  return latticePoints(center, size, spacing);
}

export type AiGridCell = {
  row: number;
  column: number;
  latitude: number;
  longitude: number;
  engine: GridEngine;
  ok: boolean;
  hasAnswer: boolean;
  cited: boolean;
  position: number | null;
  sentiment: Sentiment | null;
  sentence: string | null;
  mentions: string[];
  sources: string[];
  text: string;
};

export function cellBand(cells: readonly AiGridCell[]): RankBand {
  const best = bestPosition(cells);
  if (best === null) return "fora";
  if (best === 1) return "topo";
  if (best <= 3) return "meio";
  return "fundo";
}

function bestPosition(cells: readonly AiGridCell[]): number | null {
  const positions = cells.filter((c) => c.ok && c.cited).map((c) => c.position ?? Number.MAX_SAFE_INTEGER);
  if (!positions.length) return null;
  return Math.min(...positions);
}

export type PointView = { row: number; column: number; latitude: number; longitude: number; best: number | null; mentioned: number; checked: number; band: RankBand };

export function pointViews(cells: readonly AiGridCell[], engine: GridEngine | null = null): PointView[] {
  const byPoint = new Map<string, AiGridCell[]>();
  for (const c of cells) {
    if (engine && c.engine !== engine) continue;
    const key = `${c.row},${c.column}`;
    byPoint.set(key, [...(byPoint.get(key) ?? []), c]);
  }
  return [...byPoint.values()]
    .map((group) => {
      const first = group[0]!;
      const best = bestPosition(group);
      return {
        row: first.row,
        column: first.column,
        latitude: first.latitude,
        longitude: first.longitude,
        best: best === Number.MAX_SAFE_INTEGER ? null : best,
        mentioned: group.filter((c) => c.ok && c.cited).length,
        checked: group.filter((c) => c.ok).length,
        band: cellBand(group),
      };
    })
    .sort((a, b) => a.row - b.row || a.column - b.column);
}

export type EngineShare = { engine: GridEngine; answers: number; mentioned: number; saiv: number };

export type GridSummary = {
  answers: number;
  failed: number;
  mentioned: number;
  saiv: number;
  byEngine: EngineShare[];
  averagePosition: number | null;
  sentiment: Record<Sentiment, number>;
  competitors: VoiceShare[];
};

const percent = (part: number, whole: number) => (whole > 0 ? Math.round((part / whole) * 100) : 0);

export function summarizeGrid(cells: readonly AiGridCell[], business: string): GridSummary {
  const read = cells.filter((c) => c.ok);
  const mentioned = read.filter((c) => c.cited);
  const engines = GRID_ENGINES.filter((engine) => cells.some((c) => c.engine === engine));
  const positions = mentioned.map((c) => c.position).filter((p): p is number => typeof p === "number");
  const sentiment = Object.fromEntries(SENTIMENTS.map((s) => [s, mentioned.filter((c) => c.sentiment === s).length])) as Record<Sentiment, number>;
  return {
    answers: read.length,
    failed: cells.length - read.length,
    mentioned: mentioned.length,
    saiv: percent(mentioned.length, read.length),
    byEngine: engines.map((engine) => {
      const mine = read.filter((c) => c.engine === engine);
      const named = mine.filter((c) => c.cited).length;
      return { engine, answers: mine.length, mentioned: named, saiv: percent(named, mine.length) };
    }),
    averagePosition: positions.length ? Math.round((positions.reduce((a, b) => a + b, 0) / positions.length) * 10) / 10 : null,
    sentiment,
    competitors: shareOfVoice(read, business),
  };
}

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const strings = (v: unknown): string[] => (Array.isArray(v) ? v.filter((x): x is string => typeof x === "string") : []);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);

export function parseCells(json: string): AiGridCell[] {
  let raw: unknown;
  try {
    raw = JSON.parse(json);
  } catch {
    return [];
  }
  if (!Array.isArray(raw)) return [];
  return raw.flatMap((entry): AiGridCell[] => {
    const o = obj(entry);
    const row = num(o.row);
    const column = num(o.column);
    const latitude = num(o.latitude);
    const longitude = num(o.longitude);
    if (row === null || column === null || latitude === null || longitude === null || !isGridEngine(o.engine)) return [];
    const position = num(o.position);
    return [
      {
        row,
        column,
        latitude,
        longitude,
        engine: o.engine,
        ok: o.ok === true,
        hasAnswer: o.hasAnswer === true,
        cited: o.cited === true,
        position: position !== null && position > 0 ? position : null,
        sentiment: SENTIMENTS.find((s) => s === o.sentiment) ?? null,
        sentence: typeof o.sentence === "string" ? o.sentence : null,
        mentions: strings(o.mentions),
        sources: strings(o.sources),
        text: typeof o.text === "string" ? o.text : "",
      },
    ];
  });
}

export type ScheduleGrid = { prompt: string; size: AiGridSize; spacing: SpacingMeters; engines: GridEngine[] };

export function readScheduleGrid(raw: unknown): ScheduleGrid | null | "invalid" {
  if (raw === undefined || raw === null) return null;
  const o = obj(raw);
  const prompt = cleanPrompt(o.prompt);
  const size = aiGridSize(o.size);
  const spacing = aiGridSpacing(o.spacing);
  const engines = gridEngines(Array.isArray(o.engines) ? o.engines : []);
  if (!prompt || !size || !spacing || !engines.length) return "invalid";
  return { prompt, size, spacing, engines };
}

export function parseScheduleGrid(json: string | null): ScheduleGrid | null {
  if (!json) return null;
  try {
    const read = readScheduleGrid(JSON.parse(json));
    return read === "invalid" ? null : read;
  } catch {
    return null;
  }
}
