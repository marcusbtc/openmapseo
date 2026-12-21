import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { legacyRedirect, localizedPath, alternateLanguages, localizedRoute, prefixLocale, splitLanguage } from "./locale-route";

describe("routes per language", () => {
  it("splits the language prefix from the path", () => {
    assert.deepEqual(splitLanguage("/pt"), { locale: "pt-BR", rest: "/" });
    assert.deepEqual(splitLanguage("/pt/"), { locale: "pt-BR", rest: "/" });
    assert.deepEqual(splitLanguage("/es/pricing"), { locale: "es", rest: "/pricing" });
    assert.equal(splitLanguage("/pricing"), null);
    assert.equal(splitLanguage("/es2"), null);
    assert.equal(splitLanguage("/ptx/pricing"), null);
  });

  it("reads the language of a first path segment", () => {
    assert.equal(prefixLocale(undefined), "en");
    assert.equal(prefixLocale("pt"), "pt-BR");
    assert.equal(prefixLocale("es"), "es");
    for (const segment of ["en", "pt-BR", "fr", "pt/pricing", "es2"]) assert.equal(prefixLocale(segment), null, segment);
  });

  it("only localizes the public pages", () => {
    for (const route of ["/", "/pricing", "/features/grid", "/docs/mcp", "/blog", "/demo/grid", "/privacy", "/terms", "/signup", "/login"]) {
      assert.equal(localizedRoute(route), true, route);
    }
    for (const route of ["/app", "/activate", "/api/health", "/report/abc", "/setup", "/og/pt-BR/pricing"]) {
      assert.equal(localizedRoute(route), false, route);
    }
  });

  it("leaves English without a prefix", () => {
    assert.equal(localizedPath("/pricing", "en"), "/pricing");
    assert.equal(localizedPath("/pt/pricing", "en"), "/pricing");
    assert.equal(localizedPath("/", "pt-BR"), "/pt");
    assert.equal(localizedPath("/features/grid", "es"), "/es/features/grid");
    assert.equal(localizedPath("/es/features", "pt-BR"), "/pt/features");
    assert.equal(localizedPath("/login", "es"), "/es/login");
    assert.equal(localizedPath("/signup", "pt-BR"), "/pt/signup");
    assert.equal(localizedPath("/app", "es"), "/app");
  });

  it("builds hreflang with x-default in English", () => {
    assert.deepEqual(alternateLanguages("https://x.example", "/"), {
      en: "https://x.example/",
      "pt-BR": "https://x.example/pt",
      es: "https://x.example/es",
      "x-default": "https://x.example/",
    });
  });
});

it("localizedPath keeps query and hash", () => {
  assert.equal(localizedPath("/?a=1", "es"), "/es?a=1");
  assert.equal(localizedPath("/#topo", "pt-BR"), "/pt#topo");
  assert.equal(localizedPath("/pt/pricing?x=1#y", "en"), "/pricing?x=1#y");
  assert.equal(localizedPath("/app?x=1", "es"), "/app?x=1");
});

it("sends an old page straight to the localized page that replaced it", () => {
  assert.equal(legacyRedirect("/google-business-profile"), "/");
  assert.equal(legacyRedirect("/google-business-profile/"), "/");
  assert.equal(legacyRedirect("/pt/google-business-profile"), "/pt");
  assert.equal(legacyRedirect("/es/google-business-profile"), "/es");
  assert.equal(legacyRedirect("/google-business-profile", "pt-BR"), "/pt");
  assert.equal(legacyRedirect("/es/google-business-profile", "pt-BR"), "/es");
  assert.equal(legacyRedirect("/features/whatsapp"), "/features/reviews");
  assert.equal(legacyRedirect("/pt/features/whatsapp"), "/pt/features/reviews");
  assert.equal(legacyRedirect("/es/docs/whatsapp"), "/es/docs/getting-started");
  assert.equal(legacyRedirect("/pricing"), null);
  assert.equal(legacyRedirect("/pt/pricing"), null);
});
