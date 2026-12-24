import Link from "@/ui/app/link";
import { getLocale, getTranslations } from "next-intl/server";

import { quote } from "@/features/gbp/prices";
import { AI_DRAFT_ITEM, aiWritingOn } from "@/features/posts/writing/ai-drafts";
import { writingLanguageOf } from "@/features/posts/ai-writer";
import { formatDate } from "@/platform/i18n/dates";

import { screenHref } from "./model";
import { RunRecommendations } from "./run-button";
import { getRecommendations } from "./service";

const ERRORS = ["no_profile", "no_readings", "off", "balance", "repeat", "ai", "role", "key"] as const;

export async function RecommendationsPanel({ accountId, profileId, canRun }: { accountId: string; profileId: string; canRun: boolean }) {
  const locale = await getLocale();
  const [view, t] = await Promise.all([getRecommendations(accountId, profileId, writingLanguageOf(locale)), getTranslations("app.recommendations")]);
  if (!view) return null;
  const ai = await aiWritingOn();
  const price = quote(AI_DRAFT_ITEM);
  const label = view.actions.length ? (price > 0 ? t("update", { n: price }) : t("updateFree")) : price > 0 ? t("build", { n: price }) : t("buildFree");
  const errors = Object.fromEntries(ERRORS.map((code) => [code, t(`errors.${code}`)]));
  const fresh = view.upToDate && view.sameLanguage;
  const showRun = canRun && ai && view.hasReadings && !fresh;
  const status = !view.hasReadings ? t("noReadings") : view.actions.length ? (!view.sameLanguage ? t("otherLanguage") : view.upToDate ? t("upToDate") : t("newReadings")) : ai ? t("empty") : t("off");
  const actions = view.sameLanguage ? view.actions : [];
  return (
    <section className="oml-card rc-card" aria-labelledby="recommendations-title" data-recommendations="">
      <div className="oml-col fg-head">
        <h2 className="oml-h2" id="recommendations-title">
          {t("title")}
        </h2>
        <p className="oml-s">{t("lede")}</p>
      </div>
      {actions.length ? (
        <ol className="oml-col rc-list">
          {actions.map((action, index) => (
            <li key={`${index}-${action.title}`} className="oml-row rc-item">
              <span className="oml-num rc-n" aria-hidden="true">
                {index + 1}
              </span>
              <span className="oml-col rc-body">
                <strong className="oml-p">{action.title}</strong>
                <span className="oml-s">{action.detail}</span>
              </span>
              <Link className="oml-btn3 oml-sm rc-go" href={screenHref(action.screen)}>
                {t(`screens.${action.screen}`)}
              </Link>
            </li>
          ))}
        </ol>
      ) : null}
      <p className="oml-s" data-recommendations-status="">
        {status}
        {view.builtAt && view.sameLanguage ? ` ${t("builtAt", { date: formatDate(view.builtAt, locale, { day: "numeric", month: "short", year: "numeric" }) })}` : ""}
      </p>
      {showRun ? <RunRecommendations profileId={profileId} texts={{ label, running: t("running"), errors }} /> : null}
    </section>
  );
}
