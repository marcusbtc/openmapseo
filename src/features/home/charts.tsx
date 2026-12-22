import type { CSSProperties } from "react";

import type { RankBand } from "@/features/grid/model";
import type { GridCell } from "@/features/home/model";

export type LineSeries = { nome: string; cor: string; pontos: number[] };

export function Ring({ valor }: { valor: number | null }) {
  const r = 60;
  const c = 2 * Math.PI * r;
  const v = valor === null ? 0 : Math.max(0, Math.min(100, valor));
  const offset = c * (1 - v / 100);
  const progressStyle = {
    "--ring-circ": c.toFixed(1),
    "--ring-offset": offset.toFixed(1),
  } as CSSProperties;
  return (
    <svg width="132" height="132" viewBox="0 0 132 132" aria-hidden="true">
      <circle cx="66" cy="66" r={r} fill="none" stroke="var(--mist-400)" strokeWidth="12" />
      {valor !== null ? (
        <circle
          className="in-ring-progress"
          cx="66"
          cy="66"
          r={r}
          fill="none"
          stroke="var(--color-accent)"
          strokeWidth="12"
          strokeLinecap="round"
          strokeDasharray={c.toFixed(1)}
          strokeDashoffset={offset.toFixed(1)}
          style={progressStyle}
          transform="rotate(-90 66 66)"
        />
      ) : null}
    </svg>
  );
}

const BAND_COLOR: Record<RankBand, string> = {
  topo: "var(--color-success)",
  meio: "var(--color-notice)",
  fundo: "var(--color-rank-low)",
  fora: "var(--color-error)",
};

export function MiniGrade({ size, cells }: { size: number; cells: readonly GridCell[] }) {
  const side = size * 12 - 3;
  return (
    <svg width="48" height="48" viewBox={`0 0 ${side} ${side}`} aria-hidden="true">
      {cells.map(({ row, column, band }) => (
        <rect key={`${row}-${column}`} x={column * 12} y={row * 12} width="9" height="9" rx="4.5" fill={BAND_COLOR[band]} />
      ))}
    </svg>
  );
}

const STAR = "M6 .8l1.5 3.2 3.5.4-2.6 2.4.7 3.5L6 8.6 2.9 10.3l.7-3.5L1 4.4l3.5-.4z";

export function Stars({ nota, aria }: { nota: number; aria: string }) {
  const fullOnes = Math.round(nota);
  return (
    <svg width="68" height="12" viewBox="0 0 68 12" role="img" aria-label={aria}>
      {[0, 1, 2, 3, 4].map((i) => (
        <path key={i} transform={`translate(${i * 14} 0)`} d={STAR} fill={i < fullOnes ? "var(--color-star)" : "var(--mist-500)"} />
      ))}
    </svg>
  );
}

type IconName = "pino" | "olho" | "fone" | "estrela" | "alvo" | "relogio" | "lista";

const TRACOS: Record<IconName, string> = {
  pino: "M8 14s5-4.6 5-8.2A5 5 0 0 0 3 5.8C3 9.4 8 14 8 14z M9.8 6a1.8 1.8 0 1 1-3.6 0a1.8 1.8 0 1 1 3.6 0",
  olho: "M1.5 8s2.4-4.5 6.5-4.5S14.5 8 14.5 8 12.1 12.5 8 12.5 1.5 8 1.5 8z M10 8a2 2 0 1 1-4 0a2 2 0 1 1 4 0",
  fone: "M5.5 2.5l1.3 3-1.6 1.2a8 8 0 0 0 4.1 4.1l1.2-1.6 3 1.3-.5 2.4c-6 .4-10.3-3.9-9.9-9.9z",
  estrela: "M8 2.3l1.7 3.5 3.8.5-2.8 2.6.7 3.8L8 10.9l-3.4 1.8.7-3.8L2.5 6.3l3.8-.5z",
  alvo: "M13.8 8a5.8 5.8 0 1 1-11.6 0a5.8 5.8 0 1 1 11.6 0 M10.5 8a2.5 2.5 0 1 1-5 0a2.5 2.5 0 1 1 5 0",
  relogio: "M13.8 8a5.8 5.8 0 1 1-11.6 0a5.8 5.8 0 1 1 11.6 0 M8 4.8V8l2.2 1.4",
  lista: "M4.5 2.5h7a2 2 0 0 1 2 2v7a2 2 0 0 1-2 2h-7a2 2 0 0 1-2-2v-7a2 2 0 0 1 2-2z M5 6h6M5 8.5h6M5 11h3.5",
};

export function Icon({ nome }: { nome: IconName }) {
  return (
    <svg width="16" height="16" viewBox="0 0 16 16" aria-hidden="true" fill="none" stroke="currentColor" strokeWidth="1.5" strokeLinecap="round" strokeLinejoin="round">
      <path d={TRACOS[nome]} />
    </svg>
  );
}
