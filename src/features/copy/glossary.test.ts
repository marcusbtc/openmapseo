import assert from "node:assert/strict";
import { describe, it } from "node:test";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import pt from "../../../messages/pt-BR.json";

import { SLUGS } from "@/features/site/resources";

import { GLOSSARY, GRID_POINT, LOCALES, SAMPLE_SCREEN, type Entry, type Locale } from "./glossary";

type Tree = { [key: string]: string | Tree };

const CATALOGS = { en, "pt-BR": pt, es } as unknown as Record<Locale, Tree>;

function flatten(tree: Tree, prefix = ""): Array<[string, string]> {
  return Object.entries(tree).flatMap(([key, value]) => {
    const path = prefix ? `${prefix}.${key}` : key;
    return typeof value === "string" ? [[path, value] as [string, string]] : flatten(value, path);
  });
}

const TEXTS = Object.fromEntries(LOCALES.map((locale) => [locale, new Map(flatten(CATALOGS[locale]))])) as Record<Locale, Map<string, string>>;

function text(locale: Locale, key: string): string {
  const value = TEXTS[locale].get(key);
  assert.ok(value !== undefined, `${key} is missing in messages/${locale}.json`);
  return value;
}

const SITE_COPY = /^site\.(items\.[^.]+\.(name|title|lede|benefit)|home\.|hub\.|featurePage\.|plans\.|costs\.)/;

function siteCopy(locale: Locale): Array<[string, string]> {
  return [...TEXTS[locale]].filter(([key]) => SITE_COPY.test(key));
}

function withoutArguments(value: string): string {
  return value.replace(/\{\s*\w+\s*(,\s*(number|date|time)[^{}]*)?\}/g, "");
}

function escape(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function mentions(value: string, name: string): boolean {
  return new RegExp(`(?<![\\p{L}\\p{N}-])${escape(name)}(?![\\p{L}\\p{N}-])`, "iu").test(value);
}

const ENTRIES = Object.entries(GLOSSARY) as Array<[string, Entry]>;

function eachLocale(check: (locale: Locale) => string[]): string[] {
  return LOCALES.flatMap(check);
}

describe("glossary: the site names each tool the way the app does", () => {
  it("every public feature page describes a tool from the glossary", () => {
    const pages = new Set(ENTRIES.map(([, entry]) => entry.page));
    const missing = SLUGS.filter((slug) => !pages.has(slug));
    assert.deepEqual(missing, [], "add these feature slugs to src/features/copy/glossary.ts with the message key of the name the app shows");
  });

  it("each feature page is titled with the app's name for its tool", () => {
    const problems = eachLocale((locale) =>
      ENTRIES.flatMap(([tool, entry]) => {
        if (!entry.page) return [];
        const app = text(locale, entry.app);
        const site = text(locale, `site.items.${entry.page}.name`);
        return site === app ? [] : [`${locale} site.items.${entry.page}.name is "${site}", the app calls ${tool} "${app}" (${entry.app})`];
      }),
    );
    assert.deepEqual(problems, []);
  });

  it("each price row names its tool the way the app does", () => {
    const problems = eachLocale((locale) =>
      ENTRIES.flatMap(([tool, entry]) =>
        (entry.prices ?? []).flatMap((row) => {
          const app = text(locale, entry.app);
          const site = text(locale, `site.costs.${row}`);
          return mentions(site, app) ? [] : [`${locale} site.costs.${row} is "${site}", the app calls ${tool} "${app}" (${entry.app})`];
        }),
      ),
    );
    assert.deepEqual(problems, []);
  });

  it("the app screen drawn on the home page copies the app's labels", () => {
    const problems = eachLocale((locale) =>
      Object.entries(SAMPLE_SCREEN).flatMap(([siteKey, appKey]) => {
        const app = text(locale, appKey);
        const site = text(locale, siteKey);
        return site === app ? [] : [`${locale} ${siteKey} is "${site}", the app shows "${app}" (${appKey})`];
      }),
    );
    assert.deepEqual(problems, []);
  });

  it("the site does not use the names the glossary rules out", () => {
    const problems = eachLocale((locale) =>
      siteCopy(locale).flatMap(([key, value]) =>
        ENTRIES.flatMap(([tool, entry]) =>
          (entry.avoid?.[locale] ?? []).filter((name) => mentions(value, name)).map((name) => `${locale} ${key} says "${name}", the app calls ${tool} "${text(locale, entry.app)}" (${entry.app})`),
        ),
      ),
    );
    assert.deepEqual(problems, []);
  });
});

describe("glossary: units match the app", () => {
  it("the app still names a rank grid point with the glossary word", () => {
    const problems = eachLocale((locale) => {
      const app = text(locale, GRID_POINT.app);
      return mentions(app, GRID_POINT.word[locale]) ? [] : [`${locale} ${GRID_POINT.app} is "${app}": set GRID_POINT.word in src/features/copy/glossary.ts to the word the app uses`];
    });
    assert.deepEqual(problems, []);
  });

  it("rank grid copy on the site calls a point what the app calls it", () => {
    const problems = eachLocale((locale) =>
      siteCopy(locale)
        .filter(([key]) => GRID_POINT.siteCopy.test(key))
        .flatMap(([key, value]) => {
          const hit = GRID_POINT.avoid[locale].exec(withoutArguments(value));
          return hit ? [`${locale} ${key} says "${hit[0]}" for a rank grid point, the app says "${GRID_POINT.word[locale]}" (${GRID_POINT.app})`] : [];
        }),
    );
    assert.deepEqual(problems, []);
  });

  it("grid sizes are written like the app, as 7×7", () => {
    const loose = /(\d|\{\w+\})\s*[xX]\s*(\d|\{\w+\})|(\d|\{\w+\})(\s+×\s*|\s*×\s+)(\d|\{\w+\})/;
    const problems = eachLocale((locale) =>
      siteCopy(locale).flatMap(([key, value]) => {
        const hit = loose.exec(value);
        return hit ? [`${locale} ${key} writes a grid size as "${hit[0]}", the app writes {size}×{size} with no spaces`] : [];
      }),
    );
    assert.deepEqual(problems, []);
  });
});
