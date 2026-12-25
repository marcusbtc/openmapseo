const STAR = "M6 .8l1.5 3.2 3.5.4-2.6 2.4.7 3.5L6 8.6 2.9 10.3l.7-3.5L1 4.4l3.5-.4z";

export function Stars({ nota: score, aria }: { nota: number; aria: string }) {
  const fullOnes = Math.round(score);
  return (
    <svg width="68" height="12" viewBox="0 0 68 12" role="img" aria-label={aria}>
      {[0, 1, 2, 3, 4].map((i) => (
        <path key={i} transform={`translate(${i * 14} 0)`} d={STAR} fill={i < fullOnes ? "var(--color-star)" : "var(--mist-500)"} />
      ))}
    </svg>
  );
}
