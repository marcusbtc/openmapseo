import type { CSSProperties } from "react";

import { RANK_BAND_ATTR } from "@/features/grid/model";

import type { MapPin } from "./dashboard-model";
import type { StreetMap } from "./street-map";

const OPEN_SIZE = 7;
const SAME_SPOT = 0.05;

const openPins = Array.from({ length: OPEN_SIZE * OPEN_SIZE }, (_, index) => ({ row: Math.floor(index / OPEN_SIZE), column: index % OPEN_SIZE }));

export type StageView = { size: number; street: StreetMap | null; home: { x: number; y: number } };

export const OPEN_STAGE: StageView = { size: OPEN_SIZE, street: null, home: { x: 0, y: 0 } };

const at = (x: number, y: number) => ({ "--x": x, "--y": y }) as CSSProperties;

export function MapStage({ stage, pins, label }: { stage: StageView; pins: readonly MapPin[] | null; label: string }) {
  const { size, street, home } = stage;
  const middle = (size - 1) / 2;
  const isHome = ({ row, column }: { row: number; column: number }) => Math.abs(column - middle - home.x) < SAME_SPOT && Math.abs(row - middle - home.y) < SAME_SPOT;
  return (
    <div className="db-stage" data-street={street ? "" : undefined} style={{ "--steps": size - 1 } as CSSProperties}>
      <div className="db-plane">
        {street ? (
          <div className="db-tiles" aria-hidden="true" style={{ "--tile": street.side } as CSSProperties}>
            {street.tiles.map((tile) => (
              <img key={tile.url} alt="" src={tile.url} width={256} height={256} decoding="async" referrerPolicy="origin" style={at(tile.left, tile.top)} />
            ))}
          </div>
        ) : null}
        <div role="img" aria-label={label}>
          <span className="db-home" style={at(home.x, home.y)} />
          {pins
            ? pins.map(({ row, column, rank, band }) => (
                <span key={`${row}-${column}`} className="db-pin" data-band={RANK_BAND_ATTR[band]} style={at(column - middle, row - middle)}>
                  {rank ?? "–"}
                </span>
              ))
            : openPins.map(({ row, column }) => (
                <span key={`${row}-${column}`} className="db-pin" data-band={isHome({ row, column }) ? "you" : "open"} style={at(column - middle, row - middle)} />
              ))}
          {pins && !pins.some(isHome) ? <span className="db-home-dot" style={at(home.x, home.y)} /> : null}
        </div>
      </div>
      {street ? (
        <a className="db-credit" href="https://www.openstreetmap.org/copyright" target="_blank" rel="noreferrer">
          © OpenStreetMap
        </a>
      ) : null}
    </div>
  );
}
