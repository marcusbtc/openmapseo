export const SAMPLE_HEALTH_SCORE = 72;

export const HEALTH_ITEMS = [
  { id: "telefone", open: false },
  { id: "horario", open: false },
  { id: "fotos", open: true },
  { id: "site", open: true },
] as const;

export function healthCount(items: readonly { open: boolean }[] = HEALTH_ITEMS) {
  const total = items.length;
  const open = items.filter((item) => item.open).length;
  return { total, pass: total - open, open };
}

export function screenTitle(name: string): string {
  return `${name} · Open Map SEO`;
}
