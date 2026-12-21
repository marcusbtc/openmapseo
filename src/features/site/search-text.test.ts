import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LOCALES, type Locale } from "@/platform/i18n/locale";

import { pageHead } from "./head";
import { publicRoutes } from "./public";
import { searchText } from "./search-text";

const NEXT_ONLY = ["/demo"];
const ROUTES = publicRoutes().filter((route) => !NEXT_ONLY.includes(route));

const TARGETS: ReadonlyArray<{ route: string; terms: Record<Locale, string> }> = [
  { route: "/", terms: { en: "local seo software", "pt-BR": "google meu negócio", es: "google my business" } },
  { route: "/tools/review-goal", terms: { en: "google review calculator", "pt-BR": "calculadora de avaliações", es: "calculadora de reseñas" } },
  { route: "/features/grid", terms: { en: "google maps rank checker", "pt-BR": "google maps", es: "google maps" } },
  { route: "/features/health", terms: { en: "google business profile audit", "pt-BR": "google meu negócio", es: "perfil de empresa" } },
  { route: "/features/citations", terms: { en: "local citation checker", "pt-BR": "citações locais", es: "citas locales" } },
  { route: "/features/review-inbox", terms: { en: "google review management", "pt-BR": "avaliações do google", es: "reseñas de google" } },
  { route: "/features/reports", terms: { en: "local seo report", "pt-BR": "relatório de seo local", es: "informe de seo local" } },
  { route: "/blog/rank-higher-on-google-maps", terms: { en: "rank higher on google maps", "pt-BR": "empresa no google maps", es: "negocio en google maps" } },
  { route: "/blog/check-google-maps-ranking", terms: { en: "check your google maps ranking", "pt-BR": "posição no google maps", es: "posición en google maps" } },
  { route: "/blog/profile-audit-checklist", terms: { en: "google business profile audit checklist", "pt-BR": "google meu negócio", es: "perfil de empresa" } },
  { route: "/blog/complete-your-profile", terms: { en: "google business profile optimization", "pt-BR": "otimizar o google meu negócio", es: "optimizar" } },
  { route: "/blog/pick-a-category", terms: { en: "google business profile categories", "pt-BR": "categoria", es: "categoría" } },
  { route: "/blog/approve-the-reply", terms: { en: "respond to google reviews", "pt-BR": "responder avaliações no google", es: "responder reseñas de google" } },
];

describe("titles and descriptions for search results", () => {
  it("gives every page the site serves a title that fits a result and a description worth reading", () => {
    for (const locale of LOCALES) {
      for (const route of ROUTES) {
        const text = searchText(route, locale);
        assert.ok(text, `${locale} ${route} has no search text`);
        const { title } = pageHead(route, locale, text);
        assert.ok(title.length <= 65, `${locale} ${route}: ${title.length} characters in "${title}"`);
        assert.ok(text.description.length >= 70 && text.description.length <= 165, `${locale} ${route}: ${text.description.length} characters in "${text.description}"`);
        assert.doesNotMatch(text.description, /[{}]/, `${locale} ${route}`);
      }
    }
  });

  it("never repeats a title or a description inside a language", () => {
    for (const locale of LOCALES) {
      const texts = ROUTES.map((route) => searchText(route, locale));
      assert.equal(new Set(texts.map((text) => text?.title)).size, ROUTES.length, locale);
      assert.equal(new Set(texts.map((text) => text?.description)).size, ROUTES.length, locale);
    }
  });

  it("puts the words people search for in the title of each priority page", () => {
    for (const { route, terms } of TARGETS) {
      for (const locale of LOCALES) assert.ok(searchText(route, locale)?.title.toLowerCase().includes(terms[locale]), `${locale} ${route}: "${searchText(route, locale)?.title}" misses "${terms[locale]}"`);
    }
  });

  it("knows no text for a page that does not exist", () => {
    for (const route of ["/features/nope", "/docs/nope", "/blog/nope", "/tools/nope", "/app"]) assert.equal(searchText(route, "en"), null, route);
  });
});
