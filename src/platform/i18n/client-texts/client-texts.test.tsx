import assert from "node:assert/strict";
import { describe, it } from "node:test";
import { useLocale, useTimeZone, useTranslations } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";

import { APP_TIME_ZONE } from "../dates";
import EnglishTexts from "./en";
import SpanishTexts from "./es";
import PortugueseTexts from "./pt-br";

function Probe() {
  const t = useTranslations("app.nav");
  return [useLocale(), useTimeZone(), t("tabHome")].join("|");
}

describe("texts of the screens in the browser", () => {
  for (const [Texts, locale, home] of [
    [EnglishTexts, "en", "Home"],
    [PortugueseTexts, "pt-BR", "Início"],
    [SpanishTexts, "es", "Inicio"],
  ] as const) {
    it(`gives a client component the texts and the time zone in ${locale}`, () => {
      const html = renderToStaticMarkup(
        <Texts>
          <Probe />
        </Texts>,
      );
      assert.equal(html, `${locale}|${APP_TIME_ZONE}|${home}`);
    });
  }
});
