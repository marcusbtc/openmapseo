import { translator } from "@/platform/i18n/translator";

const TITLE_KEYS: Readonly<Record<string, string>> = { "/login": "loginTitle", "/signup": "signupTitle" };

export function ogTitleFor(route: string, locale: string): string | null {
  const key = TITLE_KEYS[route];
  return key ? translator(locale, "acesso")(key) : null;
}
