import { getLocale, getTranslations } from "next-intl/server";

import type { ListNumbers } from "./overview";

export async function ListNumberTiles({ numbers }: { numbers: ListNumbers }) {
  const [t, locale] = await Promise.all([getTranslations("app.keywordLists"), getLocale()]);
  const nf = new Intl.NumberFormat(locale);
  const { words, searches, withVolume, measured, inTop3 } = numbers;
  const tiles = [
    { id: "searches", label: t("numberSearches"), value: withVolume ? nf.format(searches) : t("unknown"), note: withVolume ? t("numberSearchesNote", { missing: words - withVolume }) : t("numberSearchesNone") },
    { id: "measured", label: t("numberMeasured"), value: nf.format(measured), note: t("numberMeasuredNote", { total: words }) },
    { id: "top3", label: t("numberTop3"), value: measured ? nf.format(inTop3) : t("unknown"), note: measured ? t("numberTop3Note", { total: measured }) : t("numberTop3None") },
  ];
  return (
    <div className="oml-g3" data-keyword-list-numbers="">
      {tiles.map((tile) => (
        <div key={tile.id} className="oml-tile" data-number={tile.id}>
          <span className="oml-k">{tile.label}</span>
          <span className="oml-num">{tile.value}</span>
          <span className="oml-s">{tile.note}</span>
        </div>
      ))}
    </div>
  );
}
