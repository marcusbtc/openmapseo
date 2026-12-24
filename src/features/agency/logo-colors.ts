type Rgb = readonly [red: number, green: number, blue: number];

const STEP = 32;
const OPAQUE = 160;
const NEAR_WHITE = 238;
const MIN_SHARE = 0.02;
const MIN_DISTANCE = 48;
const GRAY_WEIGHT = 0.25;

const distance = (a: Rgb, b: Rgb) => Math.hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]);

function vividness(color: Rgb): number {
  const high = Math.max(...color);
  return high === 0 ? 0 : (high - Math.min(...color)) / high;
}

function rgbOf(value: number): Rgb {
  return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
}

function mostUsed(counts: Map<number, number>): { color: Rgb; total: number } {
  let best = { value: 0, count: 0 };
  let total = 0;
  for (const [value, count] of counts) {
    total += count;
    if (count > best.count) best = { value, count };
  }
  return { color: rgbOf(best.value), total };
}

export function logoColors(pixels: ArrayLike<number>, limit = 4): string[] {
  const families = new Map<string, Map<number, number>>();
  let counted = 0;
  for (let i = 0; i + 3 < pixels.length; i += 4) {
    const color: Rgb = [pixels[i]!, pixels[i + 1]!, pixels[i + 2]!];
    if (pixels[i + 3]! < OPAQUE || Math.min(...color) >= NEAR_WHITE) continue;
    counted += 1;
    const family = color.map((channel) => Math.floor(channel / STEP)).join();
    const value = (color[0] << 16) | (color[1] << 8) | color[2];
    const counts = families.get(family) ?? new Map<number, number>();
    families.set(family, counts.set(value, (counts.get(value) ?? 0) + 1));
  }
  const ranked = [...families.values()]
    .map(mostUsed)
    .filter(({ total }) => total / counted >= MIN_SHARE)
    .map(({ color, total }) => ({ color, rank: total * (GRAY_WEIGHT + vividness(color)) }))
    .sort((a, b) => b.rank - a.rank);
  const kept: Rgb[] = [];
  for (const { color } of ranked) {
    if (kept.length < limit && kept.every((other) => distance(other, color) >= MIN_DISTANCE)) kept.push(color);
  }
  return kept.map((color) => `#${color.map((channel) => channel.toString(16).padStart(2, "0")).join("")}`.toUpperCase());
}
