export const PRESENT_KINDS = ["pre", "profile", "proposal"] as const;
export type PresentKind = (typeof PRESENT_KINDS)[number];
export type PresentSource = { kind: PresentKind; id: string };

export function readPresentSource(raw: unknown): PresentSource | null {
  if (typeof raw !== "string") return null;
  const match = /^(pre|profile|proposal):([A-Za-z0-9_-]{1,64})$/.exec(raw.trim());
  return match ? { kind: match[1] as PresentKind, id: match[2]! } : null;
}

export function presentHref(source: PresentSource): string {
  return `/present?from=${encodeURIComponent(`${source.kind}:${source.id}`)}`;
}
