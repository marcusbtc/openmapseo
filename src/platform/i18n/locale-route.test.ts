import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { legacyRedirect, localizedPath, localizedRoute, splitLanguage } from "./locale-route";

describe("routes per language", () => {
  it("splits the language prefix from the path", () => {
    assert.deepEqual(splitLanguage("/pt"), { locale: "pt-BR", rest: "/" });
    assert.deepEqual(splitLanguage("/pt/"), { locale: "pt-BR", rest: "/" });
    assert.deepEqual(splitLanguage("/es/login"), { locale: "es", rest: "/login" });
    assert.equal(splitLanguage("/login"), null);
    assert.equal(splitLanguage("/es2"), null);
    assert.equal(splitLanguage("/ptx/login"), null);
  });

  it("only localizes the pages a signed-out visitor can open", () => {
    for (const route of ["/", "/signup", "/login"]) assert.equal(localizedRoute(route), true, route);
    for (const route of ["/app", "/activate", "/api/health", "/report/abc", "/setup", "/og/pt-BR/login", "/pricing", "/docs/mcp"]) {
      assert.equal(localizedRoute(route), false, route);
    }
  });

  it("leaves English without a prefix", () => {
    assert.equal(localizedPath("/login", "en"), "/login");
    assert.equal(localizedPath("/pt/login", "en"), "/login");
    assert.equal(localizedPath("/", "pt-BR"), "/pt");
    assert.equal(localizedPath("/login", "es"), "/es/login");
    assert.equal(localizedPath("/es/signup", "pt-BR"), "/pt/signup");
    assert.equal(localizedPath("/app", "es"), "/app");
  });

  it("keeps the query and the hash", () => {
    assert.equal(localizedPath("/?a=1", "es"), "/es?a=1");
    assert.equal(localizedPath("/#top", "pt-BR"), "/pt#top");
    assert.equal(localizedPath("/pt/login?x=1#y", "en"), "/login?x=1#y");
    assert.equal(localizedPath("/app?x=1", "es"), "/app?x=1");
  });

  it("has no old page to redirect", () => {
    for (const path of ["/", "/login", "/pt/features/whatsapp"]) assert.equal(legacyRedirect(path), null, path);
  });
});
