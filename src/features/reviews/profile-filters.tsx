import { Check, ChevronDown } from "lucide-react";
import Link from "@/ui/app/link";

import type { Translate } from "@/features/health/types";
import type { Filter, PhaseKind, Stars } from "@/features/reviews/machine";
import { hrefDe, type Search } from "@/features/reviews/profile-search";
import estilos from "@/features/reviews/reviews.module.css";

const RATINGS: Stars[] = [1, 2, 3, 4, 5];
const STAGES: PhaseKind[] = ["sem_rascunho", "aguardando", "aprovada", "publicada"];

export function ProfileFilters({
  t,
  starLabel,
  sp,
  activeFilter,
  creditos,
}: {
  t: Translate;
  starLabel: (n: number) => string;
  sp: Search;
  activeFilter: Filter;
  creditos: number;
}) {
  const currentRating = activeFilter.estrelas?.[0] ?? null;
  return (
    <div className={`oml-row ${estilos.filterBar}`}>
      <details className={estilos.menu}>
        <summary className={`oml-btn2 oml-sm ${estilos.trigger}`}>
          <span className={estilos.triggerLabel}>{t("ratingLabel")}</span>
          {currentRating ? starLabel(currentRating) : t("allRatings")}
          <ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" />
        </summary>
        <nav className={`oml-card ${estilos.options}`} aria-label={t("ratingLabel")}>
          <Link className={estilos.option} href={hrefDe(sp, { e: null })} aria-current={currentRating ? undefined : "true"}>
            {t("allRatings")}
            {currentRating ? null : <Check size={16} strokeWidth={1.5} aria-hidden="true" />}
          </Link>
          {RATINGS.map((rating) => (
            <Link key={rating} className={estilos.option} href={hrefDe(sp, { e: String(rating) })} aria-current={currentRating === rating ? "true" : undefined}>
              {starLabel(rating)}
              {currentRating === rating ? <Check size={16} strokeWidth={1.5} aria-hidden="true" /> : null}
            </Link>
          ))}
        </nav>
      </details>
      <details className={estilos.menu}>
        <summary className={`oml-btn2 oml-sm ${estilos.trigger}`}>
          <span className={estilos.triggerLabel}>{t("stageLabel")}</span>
          {activeFilter.fase ? t(`stageShort.${activeFilter.fase}`) : t("allStages")}
          <ChevronDown size={16} strokeWidth={1.5} aria-hidden="true" />
        </summary>
        <nav className={`oml-card ${estilos.options}`} aria-label={t("stageLabel")}>
          <Link className={estilos.option} href={hrefDe(sp, { f: null })} aria-current={activeFilter.fase ? undefined : "true"}>
            {t("allStages")}
            {activeFilter.fase ? null : <Check size={16} strokeWidth={1.5} aria-hidden="true" />}
          </Link>
          {STAGES.map((stage) => (
            <Link key={stage} className={estilos.option} href={hrefDe(sp, { f: stage })} aria-current={activeFilter.fase === stage ? "true" : undefined}>
              {t(`stageShort.${stage}`)}
              {activeFilter.fase === stage ? <Check size={16} strokeWidth={1.5} aria-hidden="true" /> : null}
            </Link>
          ))}
        </nav>
      </details>
      <Link className={`oml-btn2 oml-sm ${estilos.toggle}`} href={hrefDe(sp, { m: activeFilter.changeOnly ? null : "1" })} aria-current={activeFilter.changeOnly ? "true" : undefined}>
        {t("withChange")}
      </Link>
      <Link
        className={`oml-btn2 oml-sm ${estilos.toggle}`}
        href={hrefDe(sp, { s: activeFilter.onlyUnansweredGoogle ? null : "1" })}
        aria-current={activeFilter.onlyUnansweredGoogle ? "true" : undefined}
      >
        {t("noGoogleReply")}
      </Link>
      {creditos > 0 ? <span className={`oml-s ${estilos.spent}`}>{t("creditsSpent", { n: creditos })}</span> : null}
    </div>
  );
}
