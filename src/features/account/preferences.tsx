"use client";

import { Languages, Mail } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";

import { savePreferences } from "@/features/account/actions";
import type { AlertEmailRoute } from "@/features/account/overview";
import { LOCALES } from "@/platform/i18n/locale";
import { LANGUAGE_NAMES } from "@/ui/app/language-items";
import { useLanguageChoice } from "@/ui/app/language-switch";

export function Preferences({ emailNotifications, alertEmails, emailPrice }: { emailNotifications: boolean; alertEmails: AlertEmailRoute; emailPrice: number }) {
  const t = useTranslations("app.telas.account");
  const router = useRouter();
  const language = useLanguageChoice(useLocale());
  const [emailOn, setEmailOn] = useState(emailNotifications);
  const [problem, setProblem] = useState<string | null>(null);
  const [saving, startSaving] = useTransition();

  function switchEmail() {
    const next = !emailOn;
    const form = new FormData();
    if (next) form.set("notificacoesEmail", "on");
    setEmailOn(next);
    setProblem(null);
    startSaving(async () => {
      const result = await savePreferences(form).catch(() => ({ ok: false, message: t("emailError") }));
      if (result.ok) return router.refresh();
      setEmailOn(!next);
      setProblem(result.message);
    });
  }

  return (
    <section className="oml-card oml-compact ma-list" aria-labelledby="ma-preferences">
      <h2 id="ma-preferences" className="oml-h2">
        {t("preferences")}
      </h2>
      <div className="ma-row">
        <span className="ma-icon">
          <Languages size={18} strokeWidth={1.75} aria-hidden="true" />
        </span>
        <span className="ma-row-text">
          <strong>{t("language")}</strong>
          <span className="oml-s">{t("languageHint")}</span>
        </span>
        <div role="group" aria-label={t("language")} className="oml-seg ma-languages">
          {LOCALES.map((locale) => (
            <button key={locale} type="button" lang={locale} aria-pressed={locale === language.selected} onClick={() => language.choose(locale)}>
              {LANGUAGE_NAMES[locale]}
            </button>
          ))}
        </div>
      </div>
      <div className="ma-row">
        <span className="ma-icon">
          <Mail size={18} strokeWidth={1.75} aria-hidden="true" />
        </span>
        <span className="ma-row-text">
          <strong id="ma-email">{t("email")}</strong>
          <span id="ma-email-hint" className="oml-s">
            {t(`emailRoute.${alertEmails}`)}
            {alertEmails === "own" && emailPrice > 0 ? ` · ${t("emailPrice", { n: emailPrice })}` : null}
          </span>
          {problem ? (
            <span role="alert" className="oml-s oml-bad">
              {problem}
            </span>
          ) : null}
        </span>
        <button type="button" role="switch" className="oml-switch" aria-checked={emailOn} aria-labelledby="ma-email" aria-describedby="ma-email-hint" aria-busy={saving} disabled={saving} onClick={switchEmail} />
      </div>
    </section>
  );
}
