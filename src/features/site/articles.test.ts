import assert from "node:assert/strict";
import { describe, it } from "node:test";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import pt from "../../../messages/pt-BR.json";

import { LOCALES, type Locale } from "@/platform/i18n/locale";

import { docText } from "./articles";

const REPO = "https://example.com/owner/openmapseo";

const LATER: Record<Locale, RegExp> = { en: /\bsoon\b/i, "pt-BR": /\bem breve\b/i, es: /\bpronto\b/i };

const CATALOGS: Record<Locale, unknown> = { en, "pt-BR": pt, es };

function leaves(value: unknown): string[] {
  if (typeof value === "string") return [value];
  if (value && typeof value === "object") return Object.values(value).flatMap(leaves);
  return [];
}

function withRepo<T>(value: string, run: () => T): T {
  const before = process.env.PUBLIC_REPO_URL;
  process.env.PUBLIC_REPO_URL = value;
  try {
    return run();
  } finally {
    if (before === undefined) delete process.env.PUBLIC_REPO_URL;
    else process.env.PUBLIC_REPO_URL = before;
  }
}

describe("docs and blog text", () => {
  it("shows how to clone the public repository and links to it in every language", () => {
    for (const locale of LOCALES) {
      const { body } = withRepo(REPO, () => docText("self-host", locale));
      assert.ok(body.includes(`git clone ${REPO} openmapseo`), locale);
      assert.ok(body.includes(`](${REPO})`), locale);
    }
  });

  it("never says the code will be public later", () => {
    for (const locale of LOCALES) {
      const catalog = CATALOGS[locale] as { site: { docs: unknown; docsHub: unknown }; blog: unknown };
      const text = leaves([catalog.site.docs, catalog.site.docsHub, catalog.blog]).join("\n");
      assert.doesNotMatch(text, LATER[locale], locale);
    }
  });

});
