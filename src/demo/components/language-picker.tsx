"use client";

import { Check, ChevronDown } from "lucide-react";
import { usePathname, useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { useEffect, useRef, useState, type KeyboardEvent } from "react";

import { Flag } from "@/demo/components/flag";
import { DEFAULT_LOCALE, LOCALES, cookieLanguage, htmlLanguage, isLocale, localeCookie, type Locale } from "@/platform/i18n/locale";
import { localizedPath, localizedRoute, splitLanguage } from "@/features/site/locale-route";

const NAMES: Record<Locale, string> = {
  en: "English",
  "pt-BR": "Português",
  es: "Español",
};

const SHORT: Record<Locale, string> = {
  en: "EN",
  "pt-BR": "PT",
  es: "ES",
};

const FOCUS = "openmapseo-focar-idioma";

function storeChoice(locale: Locale) {
  document.cookie = localeCookie(locale, location.protocol === "https:");
  try {
    sessionStorage.setItem(FOCUS, "1");
  } catch {
    return;
  }
}

export function LanguagePicker() {
  const t = useTranslations("nav");
  const site = useTranslations("site.chrome");
  const active = useLocale();
  const selected = isLocale(active) ? active : DEFAULT_LOCALE;
  const router = useRouter();
  const path = usePathname();
  const [open, setOpen] = useState(false);
  const box = useRef<HTMLDivElement | null>(null);
  const button = useRef<HTMLButtonElement | null>(null);
  const options = useRef<Partial<Record<Locale, HTMLButtonElement | null>>>({});

  useEffect(() => {
    document.documentElement.lang = htmlLanguage(selected);
    try {
      if (sessionStorage.getItem(FOCUS) === "1") button.current?.focus();
      sessionStorage.removeItem(FOCUS);
    } catch {
    }
    return () => {
      document.documentElement.lang = cookieLanguage(document.cookie);
    };
  }, [selected]);

  useEffect(() => {
    if (!open) return;
    options.current[selected]?.focus();
    function outside(event: MouseEvent) {
      if (box.current && !box.current.contains(event.target as Node)) setOpen(false);
    }
    document.addEventListener("mousedown", outside);
    return () => document.removeEventListener("mousedown", outside);
  }, [open, selected]);

  function choose(locale: Locale) {
    setOpen(false);
    if (locale === selected) {
      button.current?.focus();
      return;
    }
    storeChoice(locale);
    const base = splitLanguage(path)?.rest ?? path;
    if (localizedRoute(base)) window.location.assign(`${localizedPath(base, locale)}${window.location.search}${window.location.hash}`);
    else router.refresh();
  }

  function mover(event: KeyboardEvent<HTMLButtonElement>, index: number) {
    const last = LOCALES.length - 1;
    let next = index;
    if (event.key === "ArrowDown") next = index === last ? 0 : index + 1;
    else if (event.key === "ArrowUp") next = index === 0 ? last : index - 1;
    else if (event.key === "Home") next = 0;
    else if (event.key === "End") next = last;
    else if (event.key === "Escape" || event.key === "Tab") {
      setOpen(false);
      if (event.key === "Escape") {
        event.preventDefault();
        button.current?.focus();
      }
      return;
    } else return;
    event.preventDefault();
    const destination = LOCALES[next];
    if (destination) options.current[destination]?.focus();
  }

  return (
    <div className="langs" ref={box}>
      <button
        ref={button}
        type="button"
        className="langs-button"
        aria-haspopup="menu"
        aria-expanded={open}
        aria-controls="idiomas-lista"
        aria-label={`${t("language")}: ${NAMES[selected]}`}
        onClick={() => setOpen(!open)}
        onKeyDown={(event) => {
          if (event.key === "ArrowDown") {
            event.preventDefault();
            setOpen(true);
          }
        }}
      >
        <Flag locale={selected} />
        <span aria-hidden="true">{SHORT[selected]}</span>
        <ChevronDown size={12} aria-hidden="true" />
      </button>
      <ul className="langs-list" id="idiomas-lista" role="menu" aria-label={site("chooseLanguage")} hidden={!open}>
        {LOCALES.map((locale, index) => (
          <li key={locale} role="none">
            <button
              ref={(element) => {
                options.current[locale] = element;
              }}
              type="button"
              role="menuitemradio"
              lang={locale}
              aria-checked={locale === selected}
              tabIndex={-1}
              onClick={() => choose(locale)}
              onKeyDown={(event) => mover(event, index)}
            >
              <Flag locale={locale} />
              {NAMES[locale]}
              {locale === selected ? <Check className="langs-mark" size={14} aria-hidden="true" /> : null}
            </button>
          </li>
        ))}
      </ul>
    </div>
  );
}
