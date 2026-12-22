import { createTranslator, type AbstractIntlMessages, type Messages } from "next-intl";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import ptBR from "../../../messages/pt-BR.json";

import { DEFAULT_LOCALE, type Locale, parseLocale } from "./locale";
import { mergeMessages } from "./messages";

export type Translate = (key: string, values?: Record<string, string | number>) => string;

const CATALOGS: Record<Locale, AbstractIntlMessages> = {
  en,
  "pt-BR": mergeMessages(en, ptBR),
  es: mergeMessages(en, es),
};

export const messagesOf = (locale: Locale): AbstractIntlMessages => CATALOGS[locale];

export function translator(language: string | null | undefined, namespace: string): Translate {
  const locale = parseLocale(language ?? undefined);
  const t = createTranslator({ locale, messages: CATALOGS[locale] as Messages, namespace: namespace as never });
  return (key, values) => (t as unknown as Translate)(key, values);
}

export const englishTranslator = (namespace: string): Translate => translator(DEFAULT_LOCALE, namespace);
