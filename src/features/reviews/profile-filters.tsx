import { Check, ChevronDown } from "lucide-react";

import type { Translate } from "@/features/health/types";
import type { Filter, Stars } from "@/features/reviews/machine";
import { hrefDe, SORT_ORDERS, viewHref, viewOf, type ReviewsView, type Search, type SortOrder } from "@/features/reviews/profile-search";
import estilos from "@/features/reviews/reviews.module.css";
import type { ReviewsSummary } from "@/features/reviews/summary";
import Link from "@/ui/app/link";

const RATINGS: Stars[] = [5, 4, 3, 2, 1];

type Option = { key: string; label: string; href: string; current: boolean };

function Menu({ label, value, options }: { label: string; value: string; options: Option[] }) {
  return (
    <details key={value} className={estilos.menu}>
      <summary className={`oml-btn2 oml-sm ${estilos.trigger}`}>
        <span className={estilos.triggerLabel}>{label}</span>
        {value}
        <ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" />
      </summary>
      <nav className={`oml-card ${estilos.options}`} aria-label={label}>
        {options.map((option) => (
          <Link key={option.key} className={estilos.option} href={option.href} scroll={false} aria-current={option.current ? "true" : undefined}>
            {option.label}
            {option.current ? <Check size={16} strokeWidth={1.5} aria-hidden="true" /> : null}
          </Link>
        ))}
      </nav>
    </details>
  );
}

export function ProfileFilters({ t, starLabel, sp, activeFilter, order, summary }: { t: Translate; starLabel: (n: number) => string; sp: Search; activeFilter: Filter; order: SortOrder; summary: ReviewsSummary }) {
  const view = viewOf(activeFilter);
  const views: { key: ReviewsView; n: number }[] = [
    { key: "all", n: summary.total },
    { key: "waiting", n: summary.waiting },
    { key: "drafts", n: summary.drafts },
    { key: "approved", n: summary.approved },
    { key: "answered", n: summary.answered },
    { key: "changed", n: summary.created + summary.changed },
  ];
  const ratings = activeFilter.estrelas;
  const single = ratings?.length === 1 ? ratings[0] : null;
  const ratingName = !ratings ? t("allRatings") : single ? starLabel(single) : t("lowRatings");
  return (
    <div className={estilos.filterBar}>
      <nav className={`oml-seg ${estilos.views}`} aria-label={t("viewsLabel")}>
        {views
          .filter(({ key, n }) => n > 0 || key === "all" || key === view)
          .map(({ key, n }) => (
            <Link key={key} href={viewHref(sp, key)} scroll={false} aria-current={key === view ? "true" : undefined}>
              {t(`views.${key}`)}
              <span className={estilos.count}>{n}</span>
            </Link>
          ))}
      </nav>
      <div className={estilos.menus}>
        <Menu
          label={t("ratingLabel")}
          value={ratingName}
          options={[
            { key: "all", label: t("allRatings"), href: hrefDe(sp, { e: null }), current: !ratings },
            ...RATINGS.map((n) => ({ key: String(n), label: starLabel(n), href: hrefDe(sp, { e: String(n) }), current: single === n })),
            { key: "low", label: t("lowRatings"), href: hrefDe(sp, { e: "low" }), current: Boolean(ratings) && !single },
          ]}
        />
        <Menu label={t("sortLabel")} value={t(`sort.${order}`)} options={SORT_ORDERS.map((key) => ({ key, label: t(`sort.${key}`), href: hrefDe(sp, { o: key === "newest" ? null : key }), current: key === order }))} />
      </div>
    </div>
  );
}
