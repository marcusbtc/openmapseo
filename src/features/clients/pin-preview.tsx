import { RANK_BAND_ATTR, rankBand } from "@/features/grid/model";
import type { MapPin } from "@/features/home/dashboard-model";

const STEP = 14;
const RADIUS = 5;

const SAMPLE_RANKS = [
  [12, 6, 5, 4, 6, 9, 14],
  [7, 4, 3, 2, 3, 5, 11],
  [5, 3, 1, 1, 2, 4, 8],
  [4, 2, 1, 1, 1, 3, 6],
  [5, 3, 2, 1, 2, 4, 7],
  [8, 5, 3, 3, 4, 6, 12],
  [15, 9, 6, 5, 7, 11, 18],
];

export const SAMPLE_PINS: MapPin[] = SAMPLE_RANKS.flatMap((ranks, row) => ranks.map((rank, column) => ({ row, column, rank, band: rankBand(rank) })));

export function PinPreview({ pins }: { pins: readonly MapPin[] | null }) {
  const shown = pins ?? SAMPLE_PINS;
  const side = Math.max(...shown.map((pin) => Math.max(pin.row, pin.column)), 0) + 1;
  return (
    <svg className="cl-pins" viewBox={`0 0 ${side * STEP} ${side * STEP}`} aria-hidden="true">
      {shown.map(({ row, column, band }) => (
        <circle key={`${row}-${column}`} data-band={pins ? RANK_BAND_ATTR[band] : "open"} cx={(column + 0.5) * STEP} cy={(row + 0.5) * STEP} r={RADIUS} />
      ))}
    </svg>
  );
}
