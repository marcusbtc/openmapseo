import type { CSSProperties } from "react";

import { RANK_BAND_ATTR, rankBand } from "@/features/grid/model";

import type { ReportPreviewData } from "./list/report-list-data";
import type { SearchMap } from "./shared-report/report-story";

const FIGURES_SHOWN = 3;

function PreviewMap({ map }: { map: SearchMap }) {
  return (
    <div className="rl-paper-map">
      <p>
        <strong>{map.percent}%</strong>
        <span>{map.keyword}</span>
      </p>
      <div style={{ "--steps": map.size } as CSSProperties}>
        {map.area.pins.map(([row, column, rank]) => (
          <i key={`${row}-${column}`} data-band={RANK_BAND_ATTR[rankBand(rank)]} style={{ gridRow: row + 1, gridColumn: column + 1 }} />
        ))}
      </div>
    </div>
  );
}

export function ReportPreview({ preview, texts }: { preview: ReportPreviewData | null; texts: { empty: string; open: string } }) {
  if (!preview) return <p className="rl-paper-none">{texts.empty}</p>;
  const { brand, story } = preview;
  const map = story.maps[0];
  return (
    <a className="rl-paper" href={preview.page} target="_blank" rel="noopener" aria-label={texts.open} style={{ "--brand": brand.color } as CSSProperties}>
      <span className="rl-paper-brand">
        {brand.logoUrl ? (
          // eslint-disable-next-line @next/next/no-img-element -- external agency logo
          <img src={brand.logoUrl} alt={brand.logoName ?? brand.name} />
        ) : (
          <>
            <i aria-hidden="true" />
            {brand.name}
          </>
        )}
        <span>{preview.month}</span>
      </span>
      <strong className="rl-paper-name">{preview.client}</strong>
      <span className="rl-paper-lead">{story.headline}</span>
      {map ? <PreviewMap map={map} /> : null}
      <span className="rl-paper-figures">
        {story.figures.slice(0, FIGURES_SHOWN).map((figure) => (
          <span key={figure.id}>
            {figure.label}
            <b>{figure.value}</b>
          </span>
        ))}
      </span>
    </a>
  );
}
