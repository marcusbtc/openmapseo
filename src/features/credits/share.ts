export function shareCredits(total: number, parts: number): number[] {
  if (!Number.isInteger(parts) || parts < 1) return [];
  const base = Math.floor(total / parts);
  const extra = total - base * parts;
  return Array.from({ length: parts }, (_, index) => base + (index < extra ? 1 : 0));
}

export function sharesOf(shares: readonly number[], picked: (index: number) => boolean): number {
  return shares.reduce((sum, share, index) => (picked(index) ? sum + share : sum), 0);
}
