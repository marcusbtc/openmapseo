import assert from "node:assert/strict";
import { existsSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { createElement } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import { AccountTabs } from "@/features/account/tabs";

import { roleLinks, PUBLIC_ROUTES, adminRoute } from "./admin";
import { accountWithAdmin } from "@/features/extension/admin";
import { roleOf } from "./role";
import { saveSystem } from "./system";

describe("admin gate", () => {
  it("hides the legacy routes and their APIs", () => {
    assert.equal(adminRoute("/api/app/image"), true);
    for (const path of ["/app/extension", "/api/extension", "/api/extension/account"]) {
      assert.equal(adminRoute(path), false, path);
    }
  });

  it("leaves Open Map SEO open to non-admins", () => {
    for (const path of PUBLIC_ROUTES) {
      assert.equal(adminRoute(path), false, path);
    }
    assert.equal(adminRoute("/app/pre-analysis"), false);
    assert.equal(adminRoute("/app/account/settings"), false);
    assert.equal(adminRoute("/api/app/connect/instagram"), false);
  });

  it("does not treat an open prefix as the closed route", () => {
    assert.equal(adminRoute("/app"), false);
    assert.equal(adminRoute("/appearance"), false);
  });

  it("only marks as admin who is in OPENMAPSEO_ADMINS", () => {
    const previous = process.env.OPENMAPSEO_ADMINS;
    process.env.OPENMAPSEO_ADMINS = " Ada@Example.com , outro@example.com ";
    try {
      assert.equal(roleOf("ada@example.com"), "SUPER_ADMIN");
      assert.equal(roleOf("  ADA@example.com "), "SUPER_ADMIN");
      assert.equal(roleOf("visita@example.com"), "CLIENT_ADMIN");
    } finally {
      if (previous === undefined) delete process.env.OPENMAPSEO_ADMINS;
      else process.env.OPENMAPSEO_ADMINS = previous;
    }
    delete process.env.OPENMAPSEO_ADMINS;
    assert.equal(roleOf("ada@example.com"), "CLIENT_ADMIN");
  });

  it("the admin page and API return 404 and the menu uses the same predicate", () => {
    const menu = readFileSync(new URL("../../ui/app/sidebar.tsx", import.meta.url), "utf8");
    const image = readFileSync(new URL("../../app/api/app/image/route.ts", import.meta.url), "utf8");
    assert.match(menu, /adminRoute/);
    assert.match(image, /userIsAdmin/);
    assert.match(image, /status: 404/);
  });

  it("the screens inherited from the fork left the menu, the registry and the disk", () => {
    const menu = readFileSync(new URL("../../ui/app/sidebar.tsx", import.meta.url), "utf8");
    assert.equal(existsSync(new URL("../../app/app/(admin)", import.meta.url)), false);
    for (const screen of ["updates", "skills", "runs", "proposals", "networks", "operations", "strategy", "presence", "timeline", "decisions", "sales", "card", "deliveries", "editor", "toll"]) {
      assert.equal(adminRoute(`/app/${screen}`), false, screen);
      assert.doesNotMatch(menu, new RegExp(`"/app/${screen}"`), screen);
      assert.equal(existsSync(new URL(`../../app/app/(admin)/${screen}`, import.meta.url)), false, screen);
    }
    assert.equal(existsSync(new URL("../../app/api/app/proposals", import.meta.url)), false);
  });

  it("home does not show the old team and the normal menu stays short", () => {
    const home = ["app/app/page.tsx", "features/home/get-started.tsx", "features/home/health-card.tsx", "features/home/profile-card.tsx", "features/home/waits.tsx"]
      .map((path) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8"))
      .join("\n");
    const menu = readFileSync(new URL("../../ui/app/sidebar.tsx", import.meta.url), "utf8");
    assert.doesNotMatch(home, /Mascote|equipe está chegando|GBP Audit|GBP Calendar|OpenRouter|Buffer|Departments|Agency/);
    assert.match(home, /app\.home/);
    assert.match(menu, /href: "\/app\/profile"/);
    assert.match(menu, /href: "\/app\/account"/);
    assert.doesNotMatch(menu, /rotulo: "Departments"|rotulo: "Agency"/);
  });
});

const source = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");

function bodyOf(file: string, name: string): string {
  const text = source(file);
  const start = text.indexOf(`export async function ${name}(`);
  assert.ok(start >= 0, `${file}: ${name}`);
  const end = text.indexOf("\nexport ", start + 1);
  return text.slice(start, end < 0 ? undefined : end);
}

describe("system settings are admin only", () => {
  function world(admin: boolean) {
    const stored = { conta: "Empresa antiga", appUrl: "https://certo.example" };
    const deps = {
      isAdmin: async () => admin,
      renameAccount: async (name: string) => {
        stored.conta = name;
      },
      saveGeneralConfig: async (c: { appUrl: string }) => {
        stored.appUrl = c.appUrl;
      },
    };
    return { stored, deps };
  }

  it("a regular client is rejected and the global settings do not change", async () => {
    const m = world(false);
    const r = await saveSystem({ company: "Do cliente", appUrl: "https://do-atacante.example" }, m.deps);
    assert.deepEqual(r, { ok: false, message: "Only the system administrator can change this." });
    assert.deepEqual(m.stored, { conta: "Empresa antiga", appUrl: "https://certo.example" });
  });

  it("an admin succeeds, and invalid input is not stored", async () => {
    const m = world(true);
    assert.deepEqual(await saveSystem({ company: "x", appUrl: "" }, m.deps), { ok: false, message: "Enter the company name." });
    assert.equal((await saveSystem({ company: "Empresa", appUrl: "nao-e-url" }, m.deps)).ok, false);
    assert.deepEqual(m.stored, { conta: "Empresa antiga", appUrl: "https://certo.example" });
    const r = await saveSystem({ company: " Empresa nova ", appUrl: "https://novo.example//" }, m.deps);
    assert.deepEqual(r, { ok: true, message: "Saved." });
    assert.deepEqual(m.stored, { conta: "Empresa nova", appUrl: "https://novo.example" });
  });

  it("the form action goes through the rule, with the admin read from the server session", () => {
    const action = bodyOf("features/settings/actions.ts", "saveSystemAction");
    assert.match(action, /saveSystem\(/);
    assert.match(action, /isAdmin: userIsAdmin/);
    assert.doesNotMatch(action, /await saveGeneralConfig\(/);
  });

  it("every action that stores global settings checks admin before storing", () => {
    const actions: Array<[string, string, RegExp]> = [
      ["features/settings/integration-actions.ts", "saveIntegrationAction", /saveIntegration\(/],
      ["features/settings/integration-actions.ts", "removeIntegrationAction", /removeIntegration\(/],
    ];
    for (const [file, name, stores] of actions) {
      const body = bodyOf(file, name);
      const lock = body.search(/requireAdmin\(\)|userIsAdmin\(\)/);
      const written = body.search(stores);
      assert.ok(lock >= 0, `${name} sem trava de admin`);
      assert.ok(written > lock, `${name} grava antes da trava`);
    }
  });

  it("the settings pages return 404 for non-admins", () => {
    for (const page of ["app/app/settings/page.tsx", "app/app/account/configuracoes/page.tsx"]) {
      const text = source(page);
      const lock = text.indexOf("await blockUnlessAdmin()");
      assert.ok(lock >= 0, page);
      for (const after of ["generalConfig()", 'redirect("/app/settings")', "issueForAccount("]) {
        const i = text.indexOf(after, text.indexOf("export default"));
        if (i >= 0) assert.ok(i > lock, `${page}: ${after}`);
      }
    }
    assert.match(source("features/admin/admin-access.ts"), /notFound\(\)/);
  });

  it("what belongs to the person stays open: the name does not need admin", () => {
    assert.doesNotMatch(bodyOf("features/settings/actions.ts", "saveProfileAction"), /Admin/);
  });

  it("the extension serves accounts that paid or have an admin, and checks before issuing anything", () => {
    const previous = process.env.OPENMAPSEO_ADMINS;
    process.env.OPENMAPSEO_ADMINS = "ada@example.com";
    try {
      assert.equal(accountWithAdmin(["visita@example.com", "Ada@Example.com"]), true);
      assert.equal(accountWithAdmin(["visita@example.com"]), false);
      assert.equal(accountWithAdmin([]), false);
    } finally {
      if (previous === undefined) delete process.env.OPENMAPSEO_ADMINS;
      else process.env.OPENMAPSEO_ADMINS = previous;
    }
    const enable = source("features/extension/connect.ts");
    assert.match(enable, /allowedToken\(token, key\.publicKey\)\)\) return \{ status: 404/);
    assert.ok(enable.indexOf("allowedToken(token, key.publicKey)") < enable.indexOf("return execute("));
    assert.match(enable, /extensionOpen\(\{ admin: accountWithAdmin\(/);
    const page = source("app/app/extension/page.tsx");
    assert.ok(page.indexOf("extensionOpen({ admin, paid })") < page.indexOf("/api/extension-download"));
    const download = source("app/api/extension-download/route.ts");
    assert.ok(download.indexOf("extensionOpen({ admin, paid })") < download.indexOf("zipStore("));
  });
});


describe("a client sees no link or form for system settings", () => {
  const read = (path: string) => readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");
  const MENU = [{ href: "/app/account" }, { href: "/app/settings" }];

  it("the avatar menu loses Preferences for clients and stays whole for admins", () => {
    assert.deepEqual(roleLinks(MENU, false), [{ href: "/app/account" }]);
    assert.deepEqual(roleLinks(MENU, true), MENU);
    assert.deepEqual(roleLinks([{ href: "/app/extension" }, { href: "/app/account/configuracoes" }, { href: "/app/connections" }], false), [{ href: "/app/extension" }, { href: "/app/connections" }]);
    const menu = read("src/ui/app/account-menu.tsx");
    assert.match(menu, /\{ href: "\/app\/settings", labelKey: "preferences"/);
    assert.match(menu, /roleLinks\(MENU_ITEMS, admin\)\.map/);
    assert.doesNotMatch(menu, /\{MENU_ITEMS\.map/);
    assert.match(read("src/ui/app/sidebar.tsx"), /<AccountMenu user=\{user\} admin=\{admin\} \/>/);
  });

  it("the Settings tab disappears for clients and the Extension tab stays", () => {
    const tabs = (admin: boolean) =>
      renderToStaticMarkup(createElement(AccountTabs, { atual: "/app/account", conta: "Account", ajustes: "Ajustes", extensao: "Extensão", aria: "Abas", admin }));
    assert.match(tabs(false), /href="\/app\/account"/);
    assert.match(tabs(false), /href="\/app\/extension"/);
    assert.doesNotMatch(tabs(false), /href="\/app\/settings"/);
    assert.match(tabs(true), /href="\/app\/account"/);
    assert.match(tabs(true), /href="\/app\/settings"/);
    assert.match(tabs(true), /href="\/app\/extension"/);
    assert.match(read("src/app/app/account/page.tsx"), /<AccountTabs [^>]*admin=\{session\.user\.role === "SUPER_ADMIN"\}/);
  });

  it("Connections no longer builds the Buffer block", () => {
    const sourceText = read("src/features/connections/content.tsx");
    assert.doesNotMatch(sourceText, /buffer|integrationSummary/i);
  });
});
