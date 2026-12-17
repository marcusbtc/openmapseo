import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createTranslator, NextIntlClientProvider, type Messages } from "next-intl";
import { createElement, type ComponentProps } from "react";
import { renderToStaticMarkup } from "react-dom/server";


const root = new URL("../../../", import.meta.url);
const read = (c: string) => readFileSync(new URL(c, root), "utf8");
const MSG = {
  "pt-BR": JSON.parse(read("messages/pt-BR.json")) as { app: { nav: Record<string, string> } },
  en: JSON.parse(read("messages/en.json")) as { app: { nav: Record<string, string> } },
  es: JSON.parse(read("messages/es.json")) as { app: { nav: Record<string, string> } },
};

const NEW_ITEMS = ["homeLabel", "openMenu", "closeMenu", "collapseMenu", "expandMenu", "accountMenuLabel", "accountMenuOpen", "myAccount", "preferences", "signOut", "signingOut"];

describe("sidebar: texts", () => {
  it("the three languages have the same keys in app.nav and none empty", () => {
    const base = Object.keys(MSG["pt-BR"].app.nav).sort();
    assert.deepEqual(Object.keys(MSG.en.app.nav).sort(), base);
    assert.deepEqual(Object.keys(MSG.es.app.nav).sort(), base);
    for (const loc of Object.keys(MSG) as Array<keyof typeof MSG>) for (const k of NEW_ITEMS) assert.ok(MSG[loc].app.nav[k]?.trim(), `${loc} ${k}`);
  });

  it("the account menu and the mobile menu speak the person's language", () => {
    const t = (loc: keyof typeof MSG) => createTranslator({ locale: loc, messages: MSG[loc] as unknown as Messages, namespace: "app.nav" });
    assert.equal(t("pt-BR")("signOut"), "Sair");
    assert.equal(t("es")("myAccount"), "Mi cuenta");
    assert.equal(t("es")("openMenu"), "Abrir el menú");
  });

  it("no hard-coded English text in the bar components", () => {
    const ingles = /Open menu|Close menu|Collapse the menu|Open the menu|My account|Preferences|Sign out|Signing out|Use dark theme|Use light theme|Open account menu|Open Map SEO, home|\d waiting/;
    for (const f of ["src/ui/app/sidebar.tsx", "src/ui/app/account-menu.tsx"]) {
      const without = read(f).replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:])\/\/.*$/gm, "$1");
      assert.doesNotMatch(without, ingles, f);
      assert.doesNotMatch(without, /lang="en"/, f);
    }
  });
});

describe("sidebar: one theme", () => {
  const exists = (c: string) => existsSync(new URL(c, root));

  it("the bar has no theme button and the shell never sets a theme", () => {
    assert.equal(exists("src/ui/app/theme-button.tsx"), false);
    assert.equal(exists("src/ui/app/theme-actions.ts"), false);
    assert.doesNotMatch(read("src/ui/app/sidebar.tsx"), /theme/i);
    for (const f of ["src/app/app/layout.tsx", "src/app/setup/[step]/layout.tsx"]) assert.doesNotMatch(read(f), /data-theme|readTheme/, f);
  });

  it("no style depends on a dark variant", () => {
    for (const f of ["src/ui/styles/app.css", "src/ui/styles/globals.css", "src/ui/styles/panels.css"]) assert.doesNotMatch(read(f), /data-theme|cx-theme-button/, f);
  });

  it("the account screen neither offers nor saves a theme", () => {
    assert.doesNotMatch(read("src/features/account/forms.tsx"), /name="theme"/);
    assert.doesNotMatch(read("src/features/account/actions.ts"), /panelTheme|darkTheme/);
  });
});

describe("sidebar: style", () => {
  const globals = read("src/ui/styles/globals.css");
  const app = read("src/ui/styles/app.css");

  it("collapsed it scrolls inside, so the footer and Sign out stay on screen", () => {
    const rule = globals.split("\n").find((l) => l.includes(".cx-side[data-collapsed] {"));
    assert.ok(rule);
    assert.match(rule, /overflow-y: auto/);
    assert.doesNotMatch(rule, /overflow: visible/);
  });

  it("no gradient or glow in the bar rules", () => {
    for (const l of globals.split("\n")) {
      if (/cx-side|cx-nav-|cx-business|cx-account-button/.test(l)) assert.doesNotMatch(l, /gradient/, l);
    }
    assert.doesNotMatch(globals.slice(globals.indexOf(".cx-side { background: var(--color-navy-side)"), globals.indexOf("/* Rodapé: o cartão da pessoa")), /gradient|0 0 0 3px/);
  });

  it("an open menu on mobile locks the page behind", () => {
    assert.match(globals, /html:has\(\.cx-side\[data-open="true"\]\)[^{]*\{ overflow: hidden; \}/);
    assert.match(globals, /\.cx-side\[data-open="true"\] \{ height: 100svh; overscroll-behavior: contain;/);
  });

  it("the old .cx-account rule (account list) does not leak into the bar footer", () => {
    assert.doesNotMatch(app, /^\.cx-account \{/m);
    assert.doesNotMatch(app, /^\.cx-account:hover/m);
  });
});

describe("sidebar: layout", () => {
  const source = read("src/ui/app/sidebar.tsx");
  const app = read("src/ui/styles/app.css");

  function blocksOf(css: string, header: string): string {
    const bodies: string[] = [];
    for (let i = css.indexOf(`${header} {`); i !== -1; i = css.indexOf(`${header} {`, i + 1)) {
      const opens = css.indexOf("{", i);
      let background = 1;
      let j = opens + 1;
      for (; background > 0 && j < css.length; j += 1) background += css[j] === "{" ? 1 : css[j] === "}" ? -1 : 0;
      bodies.push(css.slice(opens + 1, j - 1));
    }
    return bodies.join("\n");
  }



  it("on desktop the item list scrolls inside the bar", () => {
    const wide = blocksOf(app, "@media (min-width: 900px)");
    assert.match(wide, /\.cx-side:not\(\[data-collapsed\]\) \.cx-side-body \{ min-height: 0; \}/);
    const list = /\.cx-side:not\(\[data-collapsed\]\) \.cx-nav \{([^}]*)\}/.exec(wide);
    assert.ok(list, "a lista de itens tem regra própria no desktop");
    assert.match(list[1], /overflow-y: auto;/);
    assert.match(source.slice(source.indexOf("</nav>")), /^<\/nav>\s*<AccountMenu /);
    const high = blocksOf(app, "@media (min-width: 900px) and (min-height: 900px)");
    assert.match(high, /:not\(:has\(\.cx-nav-group \+ \.cx-nav-group\)\) \.cx-side-body \{ min-height: auto; \}/);
    assert.equal(app.split(".cx-side-body { min-height: auto;").length, 2, "nenhuma outra regra devolve a rolagem à barra inteira");
  });

});
