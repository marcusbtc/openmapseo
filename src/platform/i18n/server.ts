import { cookies, headers } from "next/headers";

import { LANGUAGE_HEADER } from "@/platform/i18n/locale-route";

import { TranslatableError } from "./error";
import { DEFAULT_LOCALE, LOCALE_COOKIE, type Locale, isLocale, parseLocale } from "./locale";
import { translator, type Translate } from "./translator";

export async function currentLanguage(): Promise<Locale> {
  try {
    const fromRoute = (await headers()).get(LANGUAGE_HEADER);
    if (isLocale(fromRoute)) return fromRoute;
    return parseLocale((await cookies()).get(LOCALE_COOKIE)?.value);
  } catch (e) {
    if (e && typeof e === "object" && "digest" in e) throw e;
    return DEFAULT_LOCALE;
  }
}

export async function serverTranslation(namespace: string): Promise<Translate> {
  return translator(await currentLanguage(), namespace);
}

export async function errorText(e: unknown): Promise<string | null> {
  if (e instanceof TranslatableError) return e.translated(await serverTranslation(e.ns));
  return e instanceof Error ? e.message : null;
}
