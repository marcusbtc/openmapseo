import { offset, world, type Center, type SpacingMeters } from "@/features/grid/lattice";

const TILE = 256;
const ZOOMS = { first: 8, last: 18 } as const;
const PIN_STEP_PX = 50;
const PIN_SPAN_PX = 426;
const SHARP_ENOUGH = 0.8;
const REACH_PX = { left: 830, right: 490, vertical: 265 } as const;

export type StreetTile = { url: string; left: number; top: number };
export type StreetMap = { side: number; tiles: StreetTile[] };
export type StageView = { size: number; street: StreetMap | null; home: { x: number; y: number } };
export type StageArea = { size: number; spacing: SpacingMeters; center: Center | null; business: Center | null };

export function pinStep(size: number): number {
  return Math.min(PIN_STEP_PX, PIN_SPAN_PX / Math.max(1, size - 1));
}

function stepAt(center: Center, spacing: SpacingMeters, zoom: number): number {
  return world(offset(center, 0, spacing), zoom).x - world(center, zoom).x;
}

export function streetMap(center: Center, spacing: SpacingMeters, size: number): StreetMap {
  const shown = pinStep(size);
  let zoom: number = ZOOMS.first;
  while (zoom < ZOOMS.last && stepAt(center, spacing, zoom) < shown * SHARP_ENOUGH) zoom += 1;
  const step = stepAt(center, spacing, zoom);
  const middle = world(center, zoom);
  const scale = step / shown;
  const tilesAcross = 2 ** zoom;
  const columns = { from: Math.floor((middle.x - REACH_PX.left * scale) / TILE), to: Math.floor((middle.x + REACH_PX.right * scale) / TILE) };
  const rows = { from: Math.max(0, Math.floor((middle.y - REACH_PX.vertical * scale) / TILE)), to: Math.min(tilesAcross - 1, Math.floor((middle.y + REACH_PX.vertical * scale) / TILE)) };
  const tiles: StreetTile[] = [];
  for (let y = rows.from; y <= rows.to; y += 1) {
    for (let x = columns.from; x <= columns.to; x += 1) {
      const wrapped = ((x % tilesAcross) + tilesAcross) % tilesAcross;
      tiles.push({ url: `https://tile.openstreetmap.org/${zoom}/${wrapped}/${y}.png`, left: (x * TILE - middle.x) / step, top: (y * TILE - middle.y) / step });
    }
  }
  return { side: TILE / step, tiles };
}

export function stepsFrom(center: Center, place: Center, spacing: SpacingMeters): { x: number; y: number } {
  const zoom = ZOOMS.last;
  const step = stepAt(center, spacing, zoom);
  const from = world(center, zoom);
  const to = world(place, zoom);
  return { x: (to.x - from.x) / step, y: (to.y - from.y) / step };
}

export function stageOf({ center, business, spacing, size }: StageArea): StageView {
  if (!center) return { size, street: null, home: { x: 0, y: 0 } };
  return { size, street: streetMap(center, spacing, size), home: business ? stepsFrom(center, business, spacing) : { x: 0, y: 0 } };
}
