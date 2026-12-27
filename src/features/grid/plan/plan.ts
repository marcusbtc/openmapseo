import {
  DEFAULT_SPACING,
  LATTICE_SIDE,
  latticePoints,
  mosaicSlot,
  offsetsSide,
  osmMosaic,
  spacingKm,
  squareOffsets,
  type Center,
  type Mosaic,
  type PinOffset,
  type Place,
  type SpacingMeters,
} from "../lattice";

type PlanPin = Place & { row: number; column: number };

type PlanTile = Place & { url: string; width: number; height: number };

export type PlanPreview = {
  size: number;
  spacing: SpacingMeters;
  zoom: number;
  width: number;
  height: number;
  tiles: PlanTile[];
  business: Place;
  pins: PlanPin[];
  pitchX: number;
  pitchY: number;
};

export type ScannedPin = { rank: number | null; depth: number };

export type PlanScan = { running: boolean; pins: ReadonlyMap<string, ScannedPin> };

export type ScanEvent = { kind: "started" | "done" | "failed" } | { kind: "arrived"; point: { row: number; column: number; rank: number | null }; size: number; depth: number };

export type PlanState = {
  size: number;
  side: number;
  spacing: SpacingMeters;
  active: ReadonlySet<string>;
  ringAdded: boolean;
};

export type PlanTexts = {
  centerTitle: string;
  centerOnBusiness: string;
  centerMoved: string;
  centerSearch: string;
  centerFind: string;
  centerFinding: string;
  centerReset: string;
  centerHint: string;
  centerNotFound: string;
  centerTooFar: string;
  centerPinLabel: string;
  planCoverageCenter: string;
  planAria: string;
  planFromAddress: string;
  planFromCity: string;
  planCoverage: string;
  mapCredit: string;
  pinsOn: string;
  pinsKeys: string;
  pinLabel: string;
  pinNorth: string;
  pinSouth: string;
  pinEast: string;
  pinWest: string;
  pinOn: string;
  pinOff: string;
  pinsArrived: string;
  rank: string;
  outside: string;
  outPin: string;
  addRing: string;
  ringAdded: string;
  reset: string;
};

export const PLAN_TEXT_KEYS = [
  "centerTitle",
  "centerOnBusiness",
  "centerMoved",
  "centerSearch",
  "centerFind",
  "centerFinding",
  "centerReset",
  "centerHint",
  "centerNotFound",
  "centerTooFar",
  "centerPinLabel",
  "planCoverageCenter",
  "planAria",
  "planFromAddress",
  "planFromCity",
  "planCoverage",
  "mapCredit",
  "pinsOn",
  "pinsKeys",
  "pinLabel",
  "pinNorth",
  "pinSouth",
  "pinEast",
  "pinWest",
  "pinOn",
  "pinOff",
  "pinsArrived",
  "rank",
  "outside",
  "outPin",
  "addRing",
  "ringAdded",
  "reset",
] as const satisfies ReadonlyArray<keyof PlanTexts>;

const DENSE_FROM = 11;

export function densePlan(size: number): boolean {
  return size >= DENSE_FROM;
}

const MARGIN_MAX = 64;
const TILE = 256;

function hundredth(n: number): number {
  return Math.round(n * 100) / 100;
}

type Window = { x: number; y: number; width: number; height: number };

function pixels(place: Place, mosaic: Mosaic): { x: number; y: number } {
  return { x: (place.left / 100) * mosaic.width, y: (place.top / 100) * mosaic.height };
}

function inWindow(point: { x: number; y: number }, view: Window): Place {
  return { left: hundredth(((point.x - view.x) / view.width) * 100), top: hundredth(((point.y - view.y) / view.height) * 100) };
}

function latticeWindow(points: ReadonlyArray<{ x: number; y: number }>): Window {
  const xs = points.map((p) => p.x);
  const ys = points.map((p) => p.y);
  const pitch = Math.abs(points[1]!.x - points[0]!.x);
  const pad = Math.min(MARGIN_MAX, Math.max(pitch / 2, 24));
  const left = Math.min(...xs) - pad;
  const top = Math.min(...ys) - pad;
  return { x: left, y: top, width: Math.max(...xs) - left + pad, height: Math.max(...ys) - top + pad };
}

export function pinKey(row: number, column: number): string {
  return `${row === 0 ? 0 : row},${column === 0 ? 0 : column}`;
}

export function isCenterPin(row: number, column: number): boolean {
  return row === 0 && column === 0;
}

export function planPreview(center: Center, side: number, spacing: SpacingMeters = DEFAULT_SPACING, business: Center = center): PlanPreview {
  const middle = (side - 1) / 2;
  const points = latticePoints(center, side, spacing);
  const mosaic = osmMosaic(points, spacing);
  const spots = points.map((point) => pixels(mosaicSlot(point, mosaic), mosaic));
  const view = latticeWindow(spots);
  const pins = points.map((point, i) => ({ row: point.row - middle, column: point.column - middle, ...inWindow(spots[i]!, view) }));
  const tiles = mosaic.tiles.map((tile) => ({
    url: tile.url,
    ...inWindow({ x: tile.x * TILE - mosaic.originX, y: tile.y * TILE - mosaic.originY }, view),
    width: hundredth((TILE / view.width) * 100),
    height: hundredth((TILE / view.height) * 100),
  }));
  return {
    size: side,
    spacing,
    zoom: mosaic.zoom,
    width: Math.round(view.width),
    height: Math.round(view.height),
    tiles,
    business: inWindow(pixels(mosaicSlot(business, mosaic), mosaic), view),
    pins,
    pitchX: hundredth(((spots[1]!.x - spots[0]!.x) / view.width) * 100),
    pitchY: hundredth(((spots[side]!.y - spots[0]!.y) / view.height) * 100),
  };
}

function keys(offsets: readonly PinOffset[]): Set<string> {
  return new Set(offsets.map(([row, column]) => pinKey(row, column)));
}

export function fullPlan(size: number, spacing: SpacingMeters = DEFAULT_SPACING): PlanState {
  return { size, side: size, spacing, active: keys(squareOffsets(size)), ringAdded: false };
}

export function planFrom(size: number, spacing: SpacingMeters, pins: readonly PinOffset[] | null): PlanState {
  if (!pins) return fullPlan(size, spacing);
  const side = offsetsSide(pins);
  return { size: side, side, spacing, active: keys(pins), ringAdded: false };
}

export function togglePin(state: PlanState, row: number, column: number): PlanState {
  const reach = (state.side - 1) / 2;
  if (isCenterPin(row, column) || Math.abs(row) > reach || Math.abs(column) > reach) return state;
  const key = pinKey(row, column);
  const active = new Set(state.active);
  if (active.has(key)) active.delete(key);
  else active.add(key);
  return { ...state, active };
}

export function canAddRing(state: PlanState): boolean {
  return state.side < LATTICE_SIDE;
}

export function addRing(state: PlanState): PlanState {
  if (!canAddRing(state)) return state;
  return { ...state, side: state.side + 2, ringAdded: true };
}

export function resetPlan(state: PlanState): PlanState {
  return fullPlan(state.size, state.spacing);
}

export function isFullSquare(state: PlanState): boolean {
  return state.side === state.size && state.active.size === state.size * state.size;
}

export function activeOffsets(state: PlanState): PinOffset[] {
  return [...state.active].map((key) => key.split(",").map(Number) as unknown as PinOffset).sort((a, b) => a[0] - b[0] || a[1] - b[1]);
}

export type PlanRequest = { size: number; pins?: PinOffset[]; spacingKm: number; center?: Center };

export function inView(place: Place): boolean {
  return place.left >= 0 && place.left <= 100 && place.top >= 0 && place.top <= 100;
}

export function dragMeters(plan: Pick<PlanPreview, "pitchX" | "pitchY" | "spacing">, dx: number, dy: number, width: number, height: number): { north: number; east: number } {
  if (width <= 0 || height <= 0 || plan.pitchX <= 0 || plan.pitchY <= 0) return { north: 0, east: 0 };
  const east = ((dx / width) * 100 * plan.spacing) / plan.pitchX;
  const south = ((dy / height) * 100 * plan.spacing) / plan.pitchY;
  return { north: south === 0 ? 0 : -south, east };
}

export const NO_SCAN: PlanScan = { running: false, pins: new Map() };

export function followScan(scan: PlanScan, event: ScanEvent): PlanScan {
  if (event.kind === "arrived") {
    const middle = (event.size - 1) / 2;
    const { row, column, rank } = event.point;
    return { ...scan, pins: new Map(scan.pins).set(pinKey(row - middle, column - middle), { rank, depth: event.depth }) };
  }
  if (event.kind === "started") return { ...NO_SCAN, running: true };
  return event.kind === "failed" ? NO_SCAN : { ...scan, running: false };
}

export function planRequest(state: PlanState): PlanRequest {
  const pins = activeOffsets(state);
  const side = offsetsSide(pins);
  const square = pins.length === side * side;
  return { size: side, spacingKm: spacingKm(state.spacing), ...(square ? {} : { pins }) };
}

export function planSpanKm(state: PlanState): number {
  const reach = activeOffsets(state).reduce((most, [row, column]) => Math.max(most, Math.abs(row), Math.abs(column)), 0);
  return reach * 2 * spacingKm(state.spacing);
}
