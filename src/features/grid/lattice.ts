export type Center = { latitude: number; longitude: number };

export type Place = { left: number; topo: number };

type Tile = { x: number; y: number; url: string };

export type Mosaic = {
  zoom: number;
  columns: number;
  linhas: number;
  width: number;
  height: number;
  originX: number;
  originY: number;
  tiles: Tile[];
};

export type PinOffset = readonly [row: number, column: number];

export type LatticeCell = { row: number; column: number };

export const SPACING_METERS = [500, 1_000, 2_000, 5_000] as const;

export type SpacingMeters = (typeof SPACING_METERS)[number];

export const DEFAULT_SPACING: SpacingMeters = 1_000;

export const LATTICE_SIDE = 15;

export const LATTICE_REACH = (LATTICE_SIDE - 1) / 2;

export const PIN_LIMIT = LATTICE_SIDE * LATTICE_SIDE;

const SIDE_MIN = 3;
const EARTH_RADIUS = 6_378_137;
const TILE = 256;
const METERS_PER_PIXEL_Z0 = 156_543.03392804097;
const ZOOM_FIRST = 11;
const ZOOM_LAST = 17;
const ZOOM_WIDEST = 8;

export function spacingOf(raw: unknown): SpacingMeters | null {
  return SPACING_METERS.find((meters) => meters === raw) ?? null;
}

export function spacingFromKm(raw: unknown): SpacingMeters | null {
  if (raw === undefined || raw === null) return DEFAULT_SPACING;
  if (typeof raw !== "number" || !Number.isFinite(raw)) return null;
  return spacingOf(Math.round(raw * 1000));
}

export function storedSpacing(raw: unknown): SpacingMeters {
  return spacingOf(raw) ?? DEFAULT_SPACING;
}

export function spacingKm(spacing: SpacingMeters): number {
  return spacing / 1000;
}

function offsetKey(row: number, column: number): string {
  return `${row},${column}`;
}

function byRowThenColumn(a: PinOffset, b: PinOffset): number {
  return a[0] - b[0] || a[1] - b[1];
}

export function squareOffsets(side: number): PinOffset[] {
  const reach = (side - 1) / 2;
  const offsets: PinOffset[] = [];
  for (let row = -reach; row <= reach; row += 1) {
    for (let column = -reach; column <= reach; column += 1) offsets.push([row, column]);
  }
  return offsets;
}

function isOffset(raw: unknown): raw is PinOffset {
  return (
    Array.isArray(raw) &&
    raw.length === 2 &&
    raw.every((part) => typeof part === "number" && Number.isInteger(part) && Math.abs(part) <= LATTICE_REACH)
  );
}

export function readOffsets(raw: unknown): PinOffset[] | null {
  if (!Array.isArray(raw) || raw.length < 1 || raw.length > PIN_LIMIT) return null;
  const seen = new Set<string>();
  const offsets: PinOffset[] = [];
  for (const entry of raw) {
    if (!isOffset(entry)) return null;
    const row = entry[0] === 0 ? 0 : entry[0];
    const column = entry[1] === 0 ? 0 : entry[1];
    const key = offsetKey(row, column);
    if (seen.has(key)) return null;
    seen.add(key);
    offsets.push([row, column]);
  }
  if (!seen.has(offsetKey(0, 0))) return null;
  return offsets.sort(byRowThenColumn);
}

export function offsetsSide(offsets: readonly PinOffset[]): number {
  const reach = offsets.reduce((most, [row, column]) => Math.max(most, Math.abs(row), Math.abs(column)), 0);
  return Math.max(SIDE_MIN, reach * 2 + 1);
}

export function offsetCells(offsets: readonly PinOffset[], side: number): LatticeCell[] {
  const middle = (side - 1) / 2;
  return offsets.map(([row, column]) => ({ row: row + middle, column: column + middle }));
}

export function squareCells(side: number): LatticeCell[] {
  const cells: LatticeCell[] = [];
  for (let row = 0; row < side; row += 1) {
    for (let column = 0; column < side; column += 1) cells.push({ row, column });
  }
  return cells;
}

export function cellOffsets(cells: readonly LatticeCell[], side: number): PinOffset[] | null {
  if (side % 2 === 0) return null;
  const middle = (side - 1) / 2;
  return cells.map((cell) => [cell.row - middle, cell.column - middle] as const);
}

export function radiusKm(cells: readonly LatticeCell[], side: number, spacing: SpacingMeters): number {
  const middle = (side - 1) / 2;
  const reach = cells.reduce((most, { row, column }) => Math.max(most, Math.abs(row - middle), Math.abs(column - middle)), 0);
  return reach * spacingKm(spacing);
}

export function shapeKey(side: number, offsets: readonly PinOffset[] | null, spacing: SpacingMeters): string {
  const pins = offsets ? [...offsets].sort(byRowThenColumn).map(([row, column]) => offsetKey(row, column)).join(";") : "square";
  return `${side}|${spacing}|${pins}`;
}

export function latticePoints(center: Center, side: number, spacing: SpacingMeters, cells: readonly LatticeCell[] = squareCells(side)): Array<Center & LatticeCell> {
  const middle = (side - 1) / 2;
  return cells.map(({ row, column }) => ({ ...offset(center, (middle - row) * spacing, (column - middle) * spacing), row, column }));
}

export function osmMosaic(points: Center[], minimumSpan: number = DEFAULT_SPACING): Mosaic {
  return buildMosaic(points, gridZoom(points, minimumSpan));
}

function buildMosaic(points: Center[], zoom: number): Mosaic {
  const px = points.map((p) => world(p, zoom));
  const minX = Math.min(...px.map((p) => p.x));
  const maxX = Math.max(...px.map((p) => p.x));
  const minY = Math.min(...px.map((p) => p.y));
  const maxY = Math.max(...px.map((p) => p.y));
  const cx = (minX + maxX) / 2;
  const cy = (minY + maxY) / 2;
  const halfWidth = (maxX - minX) / 2 + 64;
  const halfHeight = (maxY - minY) / 2 + 64;
  const bandX = centeredWindow(cx, halfWidth);
  const bandY = centeredWindow(cy, halfHeight);
  const tiles: Tile[] = [];
  for (let y = bandY.start; y <= bandY.end; y += 1) {
    for (let x = bandX.start; x <= bandX.end; x += 1) {
      tiles.push({ x, y, url: `https://tile.openstreetmap.org/${zoom}/${x}/${y}.png` });
    }
  }
  const columns = bandX.end - bandX.start + 1;
  const rows = bandY.end - bandY.start + 1;
  return {
    zoom,
    columns,
    linhas: rows,
    width: columns * TILE,
    height: rows * TILE,
    originX: bandX.start * TILE,
    originY: bandY.start * TILE,
    tiles,
  };
}

export function mosaicSlot(point: Center, mosaic: Mosaic): Place {
  const px = world(point, mosaic.zoom);
  return {
    left: ((px.x - mosaic.originX) / mosaic.width) * 100,
    topo: ((px.y - mosaic.originY) / mosaic.height) * 100,
  };
}

export function offset(center: Center, northMeters: number, eastMeters: number): Center {
  const latRad = (center.latitude * Math.PI) / 180;
  const latitude = center.latitude + (northMeters / EARTH_RADIUS) * (180 / Math.PI);
  const longitude = center.longitude + (eastMeters / (EARTH_RADIUS * Math.cos(latRad))) * (180 / Math.PI);
  return { latitude, longitude };
}

function fits(span: number, cos: number, zoom: number): boolean {
  const spanPx = span / ((METERS_PER_PIXEL_Z0 * cos) / 2 ** zoom);
  const tiles = Math.max(1, Math.ceil((spanPx + 128) / TILE));
  return spanPx / (tiles * TILE) >= 0.62 && tiles <= 5;
}

function gridZoom(points: Center[], minimumSpan: number): number {
  const lats = points.map((p) => p.latitude);
  const lons = points.map((p) => p.longitude);
  const middle = {
    latitude: (Math.min(...lats) + Math.max(...lats)) / 2,
    longitude: (Math.min(...lons) + Math.max(...lons)) / 2,
  };
  const span = Math.max(
    distance(Math.min(...lats), middle.longitude, Math.max(...lats), middle.longitude),
    distance(middle.latitude, Math.min(...lons), middle.latitude, Math.max(...lons)),
    minimumSpan,
  );
  const cos = Math.cos((middle.latitude * Math.PI) / 180);
  let chosen: number | null = null;
  for (let zoom = ZOOM_FIRST; zoom <= ZOOM_LAST; zoom += 1) {
    if (fits(span, cos, zoom)) chosen = zoom;
  }
  if (chosen !== null) return chosen;
  for (let zoom = ZOOM_FIRST - 1; zoom >= ZOOM_WIDEST; zoom -= 1) {
    const spanPx = span / ((METERS_PER_PIXEL_Z0 * cos) / 2 ** zoom);
    if (spanPx + 128 <= 5 * TILE) return zoom;
  }
  return ZOOM_FIRST;
}

export function distance(aLat: number, aLon: number, bLat: number, bLon: number): number {
  const toRadians = (g: number) => (g * Math.PI) / 180;
  const dLat = toRadians(bLat - aLat);
  const dLon = toRadians(bLon - aLon);
  const lat1 = toRadians(aLat);
  const lat2 = toRadians(bLat);
  const h = Math.sin(dLat / 2) ** 2 + Math.cos(lat1) * Math.cos(lat2) * Math.sin(dLon / 2) ** 2;
  return 2 * EARTH_RADIUS * Math.asin(Math.min(1, Math.sqrt(h)));
}

export function world(center: Center, zoom: number): { x: number; y: number } {
  const n = 2 ** zoom * TILE;
  const lat = (center.latitude * Math.PI) / 180;
  return {
    x: ((center.longitude + 180) / 360) * n,
    y: ((1 - Math.log(Math.tan(lat) + 1 / Math.cos(lat)) / Math.PI) / 2) * n,
  };
}

function centeredWindow(center: number, half: number): { start: number; end: number } {
  const left = center - half;
  const right = center + half;
  let start = Math.floor(left / TILE);
  let end = Math.max(start, Math.floor((right - 1e-9) / TILE));
  const middle = (start * TILE + (end + 1) * TILE) / 2;
  const width = (end - start + 1) * TILE;
  if ((center - middle) / width > 0.06) end += 1;
  else if ((middle - center) / width > 0.06) start -= 1;
  return { start: start, end: end };
}
