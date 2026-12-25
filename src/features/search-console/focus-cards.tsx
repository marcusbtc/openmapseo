import { ArrowUpRight, MousePointerClick, TrendingDown, TrendingUp, type LucideIcon } from "lucide-react";

import type { FocusKind, SearchFocus } from "@/platform/google-business/search-focus";

import { pageName } from "./model";
import type { SearchConsoleTexts } from "./texts";

const LOOK: Record<FocusKind, { icon: LucideIcon; tone: string }> = {
  fewClicks: { icon: MousePointerClick, tone: "clicks" },
  nearFirstPage: { icon: TrendingUp, tone: "near" },
  lostPlaces: { icon: TrendingDown, tone: "dropped" },
};

export function FocusCards({ focus, property, t, locale }: { focus: SearchFocus[]; property: string; t: SearchConsoleTexts; locale: string }) {
  const position = new Intl.NumberFormat(locale, { maximumFractionDigits: 1 });
  return (
    <section className="oml-card" aria-labelledby="sc-focus">
      <h2 id="sc-focus" className="oml-h2">
        {t("focusTitle")}
      </h2>
      {focus.length ? (
        <ul className="sc-focus" data-count={focus.length}>
          {focus.map(({ kind, search, page }) => {
            const name = page ? pageName(page, property) : null;
            const { icon: Icon, tone } = LOOK[kind];
            return (
              <li key={search.query}>
                <span className="rk-focus-icon sc-focus-icon" data-kind={tone}>
                  <Icon size={18} strokeWidth={1.75} aria-hidden="true" />
                </span>
                <div className="rk-focus-text">
                  <h3 className="oml-h3">{search.query}</h3>
                  <p className="oml-p">
                    {t(`focus.${kind}`, { shown: search.impressions, clicks: search.clicks, position: position.format(search.position), before: position.format(search.positionBefore ?? search.position) })}{" "}
                    {t(`focusStep.${kind}`)}
                  </p>
                  {page ? (
                    <a className="rk-focus-link" href={page} target="_blank" rel="noopener noreferrer nofollow">
                      <span>{name ? t("openPage", { page: name }) : t("openHome")}</span>
                      <ArrowUpRight size={14} strokeWidth={2} aria-hidden="true" />
                    </a>
                  ) : null}
                </div>
              </li>
            );
          })}
        </ul>
      ) : (
        <p className="oml-p">{t("focusNone")}</p>
      )}
    </section>
  );
}
