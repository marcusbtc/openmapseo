import { ArrowDown, ArrowUp } from "lucide-react";

import type { Change } from "@/features/organic-rank/read";
import type { RankTexts } from "@/features/organic-rank/texts";

const RISING = ["subiu", "entrou"];

export function MoveMark({ move, t }: { move: Change; t: RankTexts }) {
  if (!move) return null;
  const rising = RISING.includes(move.type);
  const Arrow = rising ? ArrowUp : ArrowDown;
  const places = "houses" in move ? move.houses : null;
  const label = places === null ? t(rising ? "entered" : "left") : t(rising ? "up" : "down", { n: places });
  return (
    <span className="rk-move" data-direction={rising ? "up" : "down"}>
      <Arrow size={14} strokeWidth={2.2} aria-hidden="true" />
      {places === null ? label : <span aria-hidden="true">{places}</span>}
      {places === null ? null : <span className="cx-only-reader">{label}</span>}
    </span>
  );
}
