import type { CSSProperties } from "react";

import { SAMPLE_GRID_DATA, type SamplePin } from "@/demo/grid";

export function rankBand(rank: SamplePin): string {
  if (rank === "voce") return "rv";
  if (rank === null) return "r4";
  if (rank <= 3) return "r1";
  if (rank <= 10) return "r2";
  return "r3";
}

export function distanceFromCenter(index: number, side: number): number {
  const center = (side - 1) / 2;
  return Math.max(Math.abs(Math.floor(index / side) - center), Math.abs((index % side) - center));
}

export function Pins({ grade = SAMPLE_GRID_DATA, voce, rotulo }: { grade?: readonly SamplePin[]; voce: string; rotulo: string }) {
  const side = Math.round(Math.sqrt(grade.length));
  return (
    <div className="pins" role="img" aria-label={rotulo}>
      {grade.map((rank, index) => (
        <span
          key={index}
          className={`pin ${rankBand(rank)}`}
          data-ring={distanceFromCenter(index, side)}
          style={{ "--pin-ring": distanceFromCenter(index, side), "--pin-order": index % 3 } as CSSProperties}
          aria-hidden="true"
        >
          {rank === "voce" ? voce : rank === null ? "–" : rank}
        </span>
      ))}
    </div>
  );
}
