"use client";

import { useRouter } from "next/navigation";
import { useLocale } from "next-intl";

import { switchedPath } from "@/platform/i18n/locale-route";
import { DEFAULT_LOCALE, LOCALES, htmlLanguage, isLocale, localeCookie, type Locale } from "@/platform/i18n/locale";

import { LANGUAGE_NAMES } from "./language-items";

export function useLanguageChoice(current: string): { selected: Locale; choose: (locale: Locale) => void } {
  const router = useRouter();
  const selected = isLocale(current) ? current : DEFAULT_LOCALE;
  function choose(locale: Locale) {
    if (locale === selected) return;
    document.cookie = localeCookie(locale, location.protocol === "https:");
    document.documentElement.lang = htmlLanguage(locale);
    const destination = switchedPath(location.pathname, locale);
    if (destination) window.location.assign(new URL(`${destination}${window.location.search}${window.location.hash}`, window.location.origin));
    else router.refresh();
  }
  return { selected, choose };
}

export function LanguageSwitch({ label, className = "oml-in pw-language" }: { label: string; className?: string }) {
  return <LanguageSelect label={label} className={className} current={useLocale()} />;
}

export function LanguageSelect({ label, className, current }: { label: string; className: string; current: string }) {
  const { selected, choose } = useLanguageChoice(current);
  return (
    <select
      className={className}
      aria-label={label}
      value={selected}
      onChange={(event) => {
        const next = event.target.value;
        if (isLocale(next)) choose(next);
      }}
    >
      {LOCALES.map((locale) => (
        <option key={locale} value={locale} lang={locale}>
          {LANGUAGE_NAMES[locale]}
        </option>
      ))}
    </select>
  );
}
