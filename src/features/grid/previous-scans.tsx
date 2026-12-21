import Link from "next/link";

import { fill } from "@/features/grid/fill-text";
import type { GridTexts } from "@/features/grid/grid-screen";
import { DEFAULT_SPACING } from "@/features/grid/model";
import type { GridState } from "@/features/grid/store";
import { dateFormatter } from "@/platform/i18n/dates";

export function PreviousScans({
  texts,
  lang,
  kilometers,
  previous,
  currentId,
}: {
  texts: GridTexts;
  lang: string;
  kilometers: Intl.NumberFormat;
  previous: GridState["previous"];
  currentId: string;
}) {
  const um = new Intl.NumberFormat(lang, { minimumFractionDigits: 1, maximumFractionDigits: 1 });
  const data = dateFormatter(lang, { dateStyle: "medium" });
  return (
    <nav className="oml-card gr-previous" aria-label={texts.earlier}>
      <h2 className="oml-h3">{texts.earlier}</h2>
      <ul>
        {previous.map((a) => (
          <li key={a.id}>
            <Link href={`/app/grid?leitura=${encodeURIComponent(a.id)}`} aria-current={a.id === currentId ? "true" : undefined}>
              {data.format(a.readAt)}
            </Link>{" "}
            <span className="oml-s">
              {a.custom || a.spacing !== DEFAULT_SPACING
                ? fill(texts.earlierPins, { keyword: a.keyword, total: a.total, step: kilometers.format(a.spacing / 1000), average: um.format(a.nearAverage) })
                : fill(texts.earlierItem, { keyword: a.keyword, n: a.size, average: um.format(a.nearAverage) })}
              {a.level === "ultra" ? ` · ${texts.levelUltra}` : a.level === "premium" ? ` · ${texts.levelPremium}` : ""}</span>
          </li>
        ))}
      </ul>
    </nav>
  );
}
