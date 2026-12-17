import { Check } from "lucide-react";

import { LOCALES, type Locale } from "@/platform/i18n/locale";

export const LANGUAGE_NAMES: Record<Locale, string> = { en: "English", "pt-BR": "Português", es: "Español" };

export function LanguageItems({ selected, label, onChoose }: { selected: Locale; label: string; onChoose: (locale: Locale) => void }) {
  return (
    <div role="group" aria-label={label} className="cx-account-langs">
      <span className="cx-account-langs-label" aria-hidden="true">
        {label}
      </span>
      <span className="cx-account-langs-row">
        {LOCALES.map((locale) => (
          <button key={locale} type="button" role="menuitemradio" aria-checked={locale === selected} lang={locale} className="cx-account-lang" onClick={() => onChoose(locale)}>
            {LANGUAGE_NAMES[locale]}
            {locale === selected ? <Check size={14} strokeWidth={2} aria-hidden="true" /> : null}
          </button>
        ))}
      </span>
    </div>
  );
}
