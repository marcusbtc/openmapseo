import { SlidersHorizontal } from "lucide-react";
import type { getTranslations } from "next-intl/server";

import { saveAlertsAction } from "@/features/alerts/actions";
import { EmailChannel } from "@/features/alerts/email-channel";
import type { Preferences } from "@/features/alerts/preferences";
import { SettingsForm } from "@/features/settings/settings-form";
import { DEFAULT_LOCALE, LOCALES, isLocale } from "@/platform/i18n/locale";

type AlertTexts = Awaited<ReturnType<typeof getTranslations<"app.alerts">>>;

const KINDS = ["negativeReview", "newReview", "listing", "rank", "suspension"] as const;

type PreferencesFormProps = { preferences: Preferences; emailOn: boolean; defaultEmails: string; t: AlertTexts; locale: string };

export function PreferencesForm({ preferences: p, emailOn, defaultEmails, t, locale }: PreferencesFormProps) {
  return (
    <section className="oml-card" aria-labelledby="al-prefs">
      <h2 id="al-prefs" className="oml-h2 oml-section-title">
        <span className="oml-section-icon" aria-hidden="true">
          <SlidersHorizontal size={15} strokeWidth={1.8} />
        </span>
        <span>{t("prefsTitle")}</span>
      </h2>
      <SettingsForm action={saveAlertsAction} button={t("save")}>
        <div className="al-prefs">
          <fieldset className="al-group">
            <legend className="oml-h3">{t("types")}</legend>
            {KINDS.map((kind) => (
              <label key={kind} className="al-check">
                <input type="checkbox" name={kind} defaultChecked={p.kinds[kind]} />
                <span className="oml-col al-type">
                  <span>{t(`type.${kind}`)}</span>
                  <span className="oml-hint">{t(`typeHint.${kind}`)}</span>
                </span>
              </label>
            ))}
            <p className="oml-hint">{t("alwaysOn")}</p>
          </fieldset>
          <fieldset className="al-group">
            <legend className="oml-h3">{t("channels")}</legend>
            <EmailChannel
              ready={emailOn}
              enabled={p.email.enabled}
              to={p.email.to.join(", ")}
              placeholder={defaultEmails}
              texts={{ channel: t("channel.email"), emailTo: t("emailTo"), emailToHint: t("emailToHint"), emailOff: t("emailOff") }}
            />
          </fieldset>
        </div>
        <details className="oml-fold oml-fold-line">
          <summary>{t("limits")}</summary>
          <div className="st-form-grid al-limits">
            <label className="oml-lb">
              {t("badRating")}
              <select className="oml-in" name="negativeRating" defaultValue={String(p.negativeRating)}>
                {[1, 2, 3, 4].map((n) => (
                  <option key={n} value={n}>
                    {t("badRatingOption", { n })}
                  </option>
                ))}
              </select>
            </label>
            <label className="oml-lb">
              {t("rankDrop")}
              <input className="oml-in" name="rankDrop" type="number" min={1} max={20} defaultValue={p.rankDrop} />
              <span className="oml-hint">{t("rankDropHint")}</span>
            </label>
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
          </div>
        </details>
      </SettingsForm>
    </section>
  );
}
