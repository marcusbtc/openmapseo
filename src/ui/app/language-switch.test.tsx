import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { switchedPath } from "@/platform/i18n/locale-route";

import { LanguageItems } from "./language-items";

const read = (path: string) => readFileSync(new URL(path, import.meta.url), "utf8");

describe("language switch inside the app and on sign-in pages", () => {
  it("moves a localized page to the chosen language prefix and refreshes app pages in place", () => {
    assert.equal(switchedPath("/pt/login", "es"), "/es/login");
    assert.equal(switchedPath("/login", "pt-BR"), "/pt/login");
    assert.equal(switchedPath("/es/signup", "en"), "/signup");
    assert.equal(switchedPath("/app/locations", "es"), null);
    assert.equal(switchedPath("/invite/abc", "pt-BR"), null);
  });

  it("lists the three languages as menu radio items with the current one checked", () => {
    const html = renderToStaticMarkup(<LanguageItems selected="pt-BR" label="Idioma" onBack={() => undefined} onChoose={() => undefined} />);
    assert.equal((html.match(/role="menuitemradio"/g) ?? []).length, 3);
    assert.match(html, /aria-checked="true"[^>]*lang="pt-BR"|lang="pt-BR"[^>]*aria-checked="true"/);
    assert.match(html, />English</);
    assert.match(html, />Español</);
    assert.match(html, /role="group" aria-label="Idioma"/);
    assert.equal((html.match(/role="menuitem"/g) ?? []).length, 1);
  });

  it("the account menu shows the current language in one row and the email once, inside the open menu", () => {
    const menu = read("../../features/shell/account-menu.tsx");
    assert.match(menu, /\{LANGUAGE_NAMES\[language\.selected\]\}/);
    assert.equal(menu.split("<ProtectedEmailText").length, 2);
    assert.ok(menu.indexOf("<ProtectedEmailText") < menu.indexOf('className="cx-account-button"'));
  });

  it("the account menu offers the language items and the sign-in screens show the switch", () => {
    const menu = read("../../features/shell/account-menu.tsx");
    assert.match(menu, /<LanguageItems\s/);
    assert.match(menu, /\[role\^=menuitem\]/);
    assert.match(read("../../features/access/screen.tsx"), /<LanguageSelect\s/);
    for (const page of ["../../app/login/page.tsx", "../../app/signup/page.tsx"]) assert.match(read(page), /<AccessScreen/);
  });
});
