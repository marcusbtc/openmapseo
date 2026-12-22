import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { LOCALES } from "@/platform/i18n/locale";

import { ogTitleFor } from "./og-title";
import { canonico, ogImagePath, pageOpenGraph, publicOrigin } from "./public";

function withEnv(values: { NEXT_PUBLIC_SITE_URL?: string; APP_URL?: string }, body: () => void) {
  const before = { NEXT_PUBLIC_SITE_URL: process.env.NEXT_PUBLIC_SITE_URL, APP_URL: process.env.APP_URL };
  try {
    for (const name of ["NEXT_PUBLIC_SITE_URL", "APP_URL"] as const) {
      if (values[name] === undefined) delete process.env[name];
      else process.env[name] = values[name];
    }
    body();
  } finally {
    for (const name of ["NEXT_PUBLIC_SITE_URL", "APP_URL"] as const) {
      if (before[name] === undefined) delete process.env[name];
      else process.env[name] = before[name];
    }
  }
}

describe("public origin", () => {
  it("prefers NEXT_PUBLIC_SITE_URL when both exist", () => {
    withEnv({ NEXT_PUBLIC_SITE_URL: "https://site.example", APP_URL: "https://maps.example" }, () => {
      assert.equal(publicOrigin(), "https://site.example");
    });
  });

  it("falls back to localhost only when neither works", () => {
    withEnv({ APP_URL: "maps.example" }, () => assert.equal(publicOrigin(), "http://localhost:3000"));
    withEnv({}, () => assert.equal(publicOrigin(), "http://localhost:3000"));
  });
});

describe("canonical and image of the sign-in pages", () => {
  it("point og:image at the page language", () => {
    for (const route of ["/login", "/signup"]) {
      const page = new URL(`../../app${route}/`, import.meta.url);
      assert.equal(existsSync(new URL("./opengraph-image.tsx", page)), false, `${route} still has a file-based image shared by every language`);
      assert.match(readFileSync(new URL("./page.tsx", page), "utf8"), new RegExp(`pageOpenGraph\\("${route}", await getLocale\\(\\)`), `${route} sets no per-language Open Graph`);
      for (const locale of LOCALES) assert.ok(ogTitleFor(route, locale), `${route} ${locale}`);
      assert.notEqual(ogTitleFor(route, "pt-BR"), ogTitleFor(route, "en"));
      assert.equal(ogImagePath(route, "es"), `/og/es${route}`);
    }
    assert.equal(ogTitleFor("/app", "en"), null);
  });

  it("declare og:locale and the address of the page in its language", () => {
    withEnv({ APP_URL: "https://maps.example" }, () => {
      const page = pageOpenGraph("/login", "pt-BR", { title: "Entrar" });
      assert.equal(page.locale, "pt_BR");
      assert.deepEqual(page.alternateLocale, ["en_US", "es_ES"]);
      assert.equal(page.url, "https://maps.example/pt/login");
      assert.equal(page.images[0].url, "https://maps.example/og/pt-BR/login");
    });
  });

  it("builds the absolute canonical from publicOrigin", () => {
    withEnv({ APP_URL: "https://maps.example/" }, () => assert.equal(canonico("/login"), "https://maps.example/login"));
  });

  it("has the app icon", () => assert.ok(existsSync(new URL("../../app/icon.svg", import.meta.url))));
});
