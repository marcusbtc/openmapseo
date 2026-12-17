import { cookies, headers } from "next/headers";
import { getRequestConfig } from "next-intl/server";

import en from "../../../messages/en.json";

import { LANGUAGE_HEADER } from "@/features/site/locale-route";

import { APP_TIME_ZONE } from "./dates";
import { DEFAULT_LOCALE, savedLocale, type Locale, isLocale, parseLocale } from "./locale";
import { mergeMessages } from "./messages";

const CATALOGS = {
  en: () => import("../../../messages/en.json"),
  "pt-BR": () => import("../../../messages/pt-BR.json"),
  es: () => import("../../../messages/es.json"),
} satisfies Record<Locale, () => Promise<{ default: typeof en }>>;

async function requestLanguage(): Promise<Locale> {
  const fromRoute = (await headers()).get(LANGUAGE_HEADER);
  if (isLocale(fromRoute)) return fromRoute;
  const pot = await cookies();
  return parseLocale(savedLocale((name) => pot.get(name)?.value));
}

export default getRequestConfig(async () => {
  const locale = await requestLanguage();
  const messages = (await CATALOGS[locale]()).default;
  return {
    locale,
    timeZone: APP_TIME_ZONE,
    messages: locale === DEFAULT_LOCALE ? messages : mergeMessages(en, messages),
  };
});
