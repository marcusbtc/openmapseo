export function signed(delta: number): string {
  return `${delta > 0 ? "+" : delta < 0 ? "−" : ""}${Math.abs(delta)}`;
}

export function toneOf(delta: number | null): "up" | "down" | undefined {
  if (!delta) return undefined;
  return delta > 0 ? "up" : "down";
}
