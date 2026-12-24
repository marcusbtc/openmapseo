"use client";

import { rankBand, type RankBand } from "@/features/grid/model";
import { startGridHref } from "@/features/keywords/grid";
import { AppIcon } from "@/ui/app/icons";
import Link from "@/ui/app/link";

import { intentOf } from "./cluster";
import { fill, type ListEditorSetup } from "./list-editor-setup";
import type { KeywordItem } from "./model";
import { positionOf } from "./overview";
import type { ListEditorState } from "./use-list-editor";

const BAND_CLASS: Record<RankBand, string> = { topo: "oml-r1", meio: "oml-r2", fundo: "oml-r3", fora: "oml-r4" };

type RowProps = { item: KeywordItem; setup: ListEditorSetup; editor: ListEditorState; highest: number; withClick: boolean };

export function WordRow({ item, setup, editor, highest, withClick }: RowProps) {
  const { list, t, locale, businessId, canWrite } = setup;
  const intent = intentOf(item.keyword, list.city);
  return (
    <tr data-keyword={item.keyword}>
      <th scope="row" className="kl-word">
        {item.keyword}
        {intent === "general" ? null : <span className="oml-s kl-wants">{t.wants[intent]}</span>}
      </th>
      <td data-label={t.colVolume}>
        <Searches volume={item.volume} highest={highest} t={t} locale={locale} />
      </td>
      {businessId ? (
        <td data-label={t.colPosition}>
          <Position keyword={item.keyword} setup={setup} />
        </td>
      ) : null}
      {withClick ? (
        <td data-label={t.colClick}>
          <span className="oml-mono">{item.cpc === null ? t.unknown : new Intl.NumberFormat(locale, { minimumFractionDigits: 2, maximumFractionDigits: 2 }).format(item.cpc)}</span>
        </td>
      ) : null}
      {canWrite ? (
        <td className="kl-remove">
          <button type="button" className="oml-btn3 oml-sm" disabled={editor.pending} onClick={() => editor.removeOne(item.keyword)} aria-label={fill(t.removeLabel!, { keyword: item.keyword })} title={t.remove}>
            <AppIcon name="close" size={16} />
          </button>
        </td>
      ) : null}
    </tr>
  );
}

function Searches({ volume, highest, t, locale }: { volume: number | null; highest: number; t: ListEditorSetup["t"]; locale: string }) {
  if (volume === null) return <span className="oml-s">{t.unknown}</span>;
  if (volume === 0) return <span className="oml-s">{t.volumeLow}</span>;
  return (
    <span className="kl-searches">
      <span className="oml-mono">{new Intl.NumberFormat(locale).format(volume)}</span>
      <span className="oml-bar" aria-hidden="true">
        <i style={{ width: `${Math.max(3, (volume / highest) * 100)}%` }} />
      </span>
    </span>
  );
}

function Position({ keyword, setup }: { keyword: string; setup: ListEditorSetup }) {
  const { positions, t } = setup;
  const position = positionOf(positions, keyword);
  if (!position) {
    return (
      <Link className="kl-link" href={startGridHref({ palavra: keyword })} aria-label={fill(t.measureLabel!, { keyword })} data-keyword-measure="">
        {t.measure}
      </Link>
    );
  }
  return (
    <span className="kl-position">
      <span className={`oml-pin ${BAND_CLASS[rankBand(position.rank)]}`}>{position.rank ?? t.outside}</span>
      <Link className="kl-link" href={`/app/grid?leitura=${encodeURIComponent(position.readingId)}`} aria-label={fill(t.mapLabel!, { keyword })} data-keyword-map="">
        {position.top3Percent > 0 ? fill(t.mapShare!, { percent: position.top3Percent }) : t.mapNone}
      </Link>
      <span className="oml-s">{position.readOn}</span>
    </span>
  );
}
