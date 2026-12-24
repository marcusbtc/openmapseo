import { BusinessPin } from "@/features/grid/plan/business-pin";
import { fill, pointLabel, type GridTexts } from "@/features/grid/grid-texts";
import type { VistaGrade } from "@/features/grid/grid-view";
import { LEVEL_DEPTH, RANK_BAND_ATTR } from "@/features/grid/model";

export function GridMap({ vista, texts, lang }: { vista: VistaGrade; texts: GridTexts; lang: string }) {
  const { mosaic } = vista;
  const moved = vista.centerKm !== null;
  const step1 = new Intl.NumberFormat(lang, { maximumFractionDigits: 1 });
  const dense = vista.tamanho >= 11;
  const depth = LEVEL_DEPTH[vista.level];
  return (
    <section className="gr-map-frame" aria-label={texts.aria}>
      <div className="gr-map" data-dense={dense ? "true" : "false"} style={{ aspectRatio: `${mosaic.width} / ${mosaic.height}` }}>
        <div
          className="gr-tiles"
          aria-hidden="true"
          style={{
            gridTemplateColumns: `repeat(${mosaic.columns}, 1fr)`,
            gridTemplateRows: `repeat(${mosaic.linhas}, 1fr)`,
          }}
        >
          {mosaic.tiles.map((tile) => (
            <img key={`${tile.x}-${tile.y}`} alt="" src={tile.url} width={256} height={256} />
          ))}
        </div>
        {vista.pontos.map((point) => (
          <span
            key={`${point.row}-${point.column}`}
            className="cx-grid-dot"
            role="img"
            data-band={RANK_BAND_ATTR[point.band]}
            data-center={point.center ? "true" : undefined}
            style={{ left: `${point.left}%`, top: `${point.topo}%` }}
            aria-label={pointLabel(point, texts, depth, moved)}
            title={pointLabel(point, texts, depth, moved)}
          >
            {point.rank ?? fill(texts.outPin, { n: depth })}
          </span>
        ))}
        {vista.businessSlot ? (
          <span className="gr-plan-pin" role="img" aria-label={texts.businessPin} data-grid="business-pin" style={{ left: `${vista.businessSlot.left}%`, top: `${vista.businessSlot.topo}%` }}>
            <BusinessPin />
          </span>
        ) : null}
      </div>
      {vista.centerKm !== null ? (
        <p className="oml-s" data-grid="center-note">
          {fill(texts.centerMovedNote, { km: step1.format(vista.centerKm) })}
        </p>
      ) : null}
      <p className="oml-s">
        {texts.mapCredit} <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>
      </p>
    </section>
  );
}
