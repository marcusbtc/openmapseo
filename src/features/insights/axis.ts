export const AXIS_TIERS = [
  { name: "xs", minWidth: 0, fitWidth: 200 },
  { name: "sm", minWidth: 260, fitWidth: 260 },
  { name: "md", minWidth: 360, fitWidth: 360 },
  { name: "lg", minWidth: 480, fitWidth: 480 },
  { name: "xl", minWidth: 640, fitWidth: 640 },
  { name: "xxl", minWidth: 880, fitWidth: 880 },
] as const;

export type AxisTier = (typeof AXIS_TIERS)[number]["name"];

export const MAX_AXIS_LABELS = 6;
export const AXIS_LABEL_GAP = 8;
const AXIS_CHAR_WIDTH = 7.2;

export function axisLabelWidth(labels: readonly string[]): number {
  return Math.ceil(Math.max(0, ...labels.map((label) => label.length)) * AXIS_CHAR_WIDTH);
}

function spread(count: number, labels: number): number[] {
  return Array.from({ length: labels }, (_, k) => Math.round((k * (count - 1)) / (labels - 1)));
}

export function labelBox(index: number, count: number, axisWidth: number, labelWidth: number): [number, number] {
  if (index === 0) return [0, labelWidth];
  if (index === count - 1) return [axisWidth - labelWidth, axisWidth];
  const center = (index / (count - 1)) * axisWidth;
  return [center - labelWidth / 2, center + labelWidth / 2];
}

export function ticksFit(ticks: readonly number[], count: number, axisWidth: number, labelWidth: number): boolean {
  return ticks.every((index, k) => {
    if (k === 0) return true;
    const [, previousEnd] = labelBox(ticks[k - 1], count, axisWidth, labelWidth);
    const [start] = labelBox(index, count, axisWidth, labelWidth);
    return start - previousEnd >= AXIS_LABEL_GAP;
  });
}

export function axisTicks(count: number, axisWidth: number, labelWidth: number): number[] {
  if (count <= 1) return count === 1 ? [0] : [];
  for (let labels = Math.min(MAX_AXIS_LABELS, count); labels >= 2; labels -= 1) {
    const ticks = spread(count, labels);
    if (ticksFit(ticks, count, axisWidth, labelWidth)) return ticks;
  }
  return [count - 1];
}

export function axisLabels(count: number, labelWidth: number): Array<{ index: number; tiers: AxisTier[] }> {
  const perTier = AXIS_TIERS.map((tier) => ({ name: tier.name, ticks: axisTicks(count, tier.fitWidth, labelWidth) }));
  const indexes = [...new Set(perTier.flatMap((tier) => tier.ticks))].sort((a, b) => a - b);
  return indexes.map((index) => ({ index, tiers: perTier.filter((tier) => tier.ticks.includes(index)).map((tier) => tier.name) }));
}
