import { Check, ChevronLeft } from "lucide-react";
import type { MouseEvent } from "react";

import { LOCALES, type Locale } from "@/platform/i18n/locale";

export const LANGUAGE_NAMES: Record<Locale, string> = { en: "English", "pt-BR": "Português", es: "Español" };

export function clickedByKeyboard(event: MouseEvent): boolean {
  return event.detail === 0;
}

type LanguageItemsProps = {
  selected: Locale;
  label: string;
  onBack: (byKeyboard: boolean) => void;
  onChoose: (locale: Locale) => void;
};

export function LanguageItems({ selected, label, onBack, onChoose }: LanguageItemsProps) {
  return (
    <>
      <button type="button" role="menuitem" className="cx-account-item" onClick={(e) => onBack(clickedByKeyboard(e))}>
        <ChevronLeft size={16} aria-hidden="true" />
        {label}
      </button>
      <span className="cx-account-sep" role="separator" />
      <div role="group" aria-label={label}>
        {LOCALES.map((locale) => (
          <button key={locale} type="button" role="menuitemradio" aria-checked={locale === selected} lang={locale} className="cx-account-item" onClick={() => onChoose(locale)}>
            {LANGUAGE_NAMES[locale]}
            {locale === selected ? <Check size={16} aria-hidden="true" /> : null}
          </button>
        ))}
      </div>
    </>
  );
}
