import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import { LOCALES } from "@/platform/i18n/locale";
import { translator } from "@/platform/i18n/translator";

import { pageHead, type HeadTag } from "./head";

const ORIGIN = "http://localhost:3111";

const BASELINE_HOME = {
  en: { title: "Manage your Google Business Profile · Open Map SEO", canonical: ORIGIN, ogImage: `${ORIGIN}/og/en` },
  "pt-BR": { title: "Gerencie o seu Perfil da Empresa no Google · Open Map SEO", canonical: `${ORIGIN}/pt`, ogImage: `${ORIGIN}/og/pt-BR` },
  es: { title: "Gestiona tu Perfil de Empresa de Google · Open Map SEO", canonical: `${ORIGIN}/es`, ogImage: `${ORIGIN}/og/es` },
} as const;

const find = (tags: HeadTag[], attribute: string, value: string) => tags.filter((tag) => tag.attributes[attribute] === value);

describe("page head", () => {
  const saved = { app: process.env.APP_URL, site: process.env.NEXT_PUBLIC_SITE_URL };
  before(() => {
    process.env.APP_URL = ORIGIN;
    delete process.env.NEXT_PUBLIC_SITE_URL;
  });
  after(() => {
    process.env.APP_URL = saved.app;
    if (saved.site === undefined) delete process.env.NEXT_PUBLIC_SITE_URL;
    else process.env.NEXT_PUBLIC_SITE_URL = saved.site;
  });

  for (const locale of LOCALES) {
    it(`matches the Next home head in ${locale}`, () => {
      const t = translator(locale, "site.landing");
      const head = pageHead("/", locale, { title: t("title"), description: t("lede") });
      const expected = BASELINE_HOME[locale];
      assert.equal(head.title, expected.title);
      assert.equal(find(head.tags, "rel", "canonical")[0]?.attributes.href, expected.canonical);
      assert.deepEqual(Object.fromEntries(find(head.tags, "rel", "alternate").map((tag) => [tag.attributes.hreflang, tag.attributes.href])), {
        en: ORIGIN,
        "pt-BR": `${ORIGIN}/pt`,
        es: `${ORIGIN}/es`,
        "x-default": ORIGIN,
      });
      assert.equal(find(head.tags, "property", "og:title")[0]?.attributes.content, t("title"));
      assert.equal(find(head.tags, "property", "og:image")[0]?.attributes.content, expected.ogImage);
      assert.equal(find(head.tags, "property", "og:url")[0]?.attributes.content, expected.canonical);
      assert.equal(find(head.tags, "name", "robots")[0]?.attributes.content, "index, follow");
    });
  }
});
