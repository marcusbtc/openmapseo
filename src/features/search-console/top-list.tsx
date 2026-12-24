import type { ReactNode } from "react";

import { FoldedList } from "@/features/insights/folded-list";

import type { Metric } from "./model";
import type { SearchConsoleTexts } from "./texts";

export type TopItem = { key: string; name: ReactNode; detail?: ReactNode; value: number };

const OPEN_ITEMS = 5;

export function TopList({ id, title, empty, items, metric, t, locale }: { id: string; title: string; empty: string; items: TopItem[]; metric: Metric; t: SearchConsoleTexts; locale: string }) {
  const highest = Math.max(1, ...items.map((item) => item.value));
  const number = new Intl.NumberFormat(locale);
  return (
    <section className="oml-card" aria-labelledby={id}>
      <div className="oml-row oml-sp">
        <h2 id={id} className="oml-h2">
          {title}
        </h2>
        {items.length ? <span className="oml-s">{t(`unit.${metric}`)}</span> : null}
      </div>
      {items.length ? (
        <FoldedList
          shown={OPEN_ITEMS}
          more={t("showMore", { n: items.length - OPEN_ITEMS })}
          less={t("showLess")}
          items={items.map((item) => (
            <li key={item.key} className="sc-top">
              <span className="sc-top-name">{item.name}</span>
              <span className="sc-top-value">{number.format(item.value)}</span>
              {item.detail ? <span className="sc-top-detail">{item.detail}</span> : null}
              <span className="oml-bar oml-bar-thin sc-top-bar" aria-hidden="true">
                <i style={{ width: `${(item.value / highest) * 100}%` }} />
              </span>
            </li>
          ))}
        />
      ) : (
        <p className="oml-p">{empty}</p>
      )}
    </section>
  );
}
