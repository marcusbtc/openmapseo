export type Delta = { texto: string; bom: boolean | null };

export function delta(current: number, before: number | null | undefined, fmt: (n: number) => string, bestLowest = false): Delta | null {
  if (before === null || before === undefined) return null;
  const d = Math.round((current - before) * 10) / 10;
  if (d === 0) return { texto: "=", bom: null };
  const improved = bestLowest ? d < 0 : d > 0;
  return { texto: `${improved ? "+" : "-"}${fmt(Math.abs(d))}`, bom: improved };
}

export function pct(current: number, before: number | undefined): Delta | null {
  if (!before) return null;
  const v = Math.round(((current - before) / before) * 100);
  if (v === 0) return { texto: "=", bom: null };
  return { texto: `${v > 0 ? "+" : "-"}${Math.abs(v)}%`, bom: v > 0 };
}

export function Chip({ d }: { d: Delta | null }) {
  if (!d) return null;
  return (
    <span className="rp-delta" data-tone={d.bom === null ? "neutral" : d.bom ? "good" : "bad"}>
      {d.texto}
    </span>
  );
}
