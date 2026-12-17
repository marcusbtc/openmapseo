import { SAMPLE_GRID_DATA, type SamplePin } from "@/demo/grid";

function band(rank: SamplePin): string {
  if (rank === "voce") return "rv";
  if (rank === null) return "r4";
  if (rank <= 3) return "r1";
  if (rank <= 10) return "r2";
  return "r3";
}

export function Pins({ grade = SAMPLE_GRID_DATA, voce, rotulo }: { grade?: readonly SamplePin[]; voce: string; rotulo: string }) {
  return (
    <div className="pins" role="img" aria-label={rotulo}>
      {grade.map((rank, index) => (
        <span key={index} className={`pin ${band(rank)}`} aria-hidden="true">
          {rank === "voce" ? voce : rank === null ? "–" : rank}
        </span>
      ))}
    </div>
  );
}
