import type { getTranslations } from "next-intl/server";
import type { ReactNode } from "react";

import { saveAlertsAction } from "@/features/alerts/actions";
import type { Preferences } from "@/features/alerts/preferences";
import { SettingsForm } from "@/features/settings/settings-form";
import { DEFAULT_LOCALE, LOCALES, isLocale } from "@/platform/i18n/locale";

type AlertTexts = Awaited<ReturnType<typeof getTranslations<"app.alerts">>>;

const KINDS = ["negativeReview", "newReview", "listing", "rank", "suspension"] as const;

export function PreferencesForm({ preferences: p, t, locale }: { preferences: Preferences; t: AlertTexts; locale: string }) {
  const limits: Partial<Record<(typeof KINDS)[number], ReactNode>> = {
    negativeReview: (
      <select className="oml-in oml-in-s" name="negativeRating" defaultValue={String(p.negativeRating)} aria-label={t("badRating")}>
        {[1, 2, 3, 4].map((n) => (
          <option key={n} value={n}>
            {t("badRatingOption", { n })}
          </option>
        ))}
      </select>
    ),
    rank: (
      <label className="al-rank-limit oml-s">
        <input className="oml-in oml-in-s" name="rankDrop" type="number" min={1} max={20} defaultValue={p.rankDrop} aria-label={t("rankDrop")} />
        {t("rankDropUnit")}
      </label>
    ),
  };
  return (
    <section className="oml-card" aria-labelledby="al-prefs">
      <h2 id="al-prefs" className="oml-h2">
        {t("prefsTitle")}
      </h2>
      <SettingsForm action={saveAlertsAction} button={t("save")}>
        <ul className="st-list">
          {KINDS.map((kind) => (
            <li key={kind} className="al-trigger">
              <label className="al-check">
                <input type="checkbox" name={kind} defaultChecked={p.kinds[kind]} />
                <span className="oml-col al-type">
                  <span>{t(`type.${kind}`)}</span>
                  <span className="oml-hint">{t(`typeHint.${kind}`)}</span>
                </span>
              </label>
              {limits[kind] ? <div className="al-limit">{limits[kind]}</div> : null}
            </li>
          ))}
        </ul>
        <p className="oml-hint">{t("alwaysOn")}</p>
        <label className="oml-lb">
          {t("language")}
          <select className="oml-in" name="language" defaultValue={p.language ?? (isLocale(locale) ? locale : DEFAULT_LOCALE)}>
            {LOCALES.map((option) => (
              <option key={option} value={option}>
                {t(`languageOption.${option}`)}
              </option>
            ))}
          </select>
        </label>
      </SettingsForm>
    </section>
  );
}
