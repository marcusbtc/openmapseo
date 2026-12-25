import assert from "node:assert/strict";
import { existsSync, readdirSync, readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { APP_ROUTES, routeFor } from "@/ui/app/routes";

const root = new URL("../../../", import.meta.url);
const screens = readdirSync(new URL("src/app/app/", root), { withFileTypes: true })
  .filter((entry) => entry.isDirectory() && !entry.name.startsWith("[") && existsSync(new URL(`src/app/app/${entry.name}/page.tsx`, root)))
  .map((entry) => `/app/${entry.name}`);

function textAt(messages: unknown, key: string): unknown {
  return key.split(".").reduce<unknown>((node, part) => (node as Record<string, unknown> | undefined)?.[part], messages);
}

describe("top bar routes", () => {
  it("names every screen of the app instead of calling it Home", () => {
    assert.ok(screens.length > 30);
    for (const screen of screens) assert.equal(routeFor(screen).prefix, screen);
  });

  it("shows each screen under the same group as the menu", () => {
    const menu = readFileSync(new URL("src/features/shell/sidebar.tsx", root), "utf8");
    const groups = [...menu.matchAll(/label: (?:null|t\("(group\w+)"\)),\s*items: \[([\s\S]*?)\],\n/g)];
    const items = groups.flatMap(([, group, block]) => [...block.matchAll(/href: "([^"]+)"/g)].map(([, href]) => ({ href, group: group ? `nav.${group}` : undefined })));
    assert.equal(items.length, [...menu.matchAll(/\{ href: "/g)].length);
    for (const { href, group } of items) assert.equal(routeFor(href).groupKey, group, href);
  });

  it("keeps the name of the section on inner screens", () => {
    assert.equal(routeFor("/app/profile-protection/history").labelKey, "nav.protection");
    assert.equal(routeFor("/app/posts/analyze").labelKey, "nav.posts");
    assert.equal(routeFor("/app/grid/scheduled/new").labelKey, "nav.grid");
    assert.equal(routeFor("/app").labelKey, "nav.home");
  });

  it("sends the addresses of the removed screens to the ones that took their place", async () => {
    const { default: config } = await import("../../../next.config");
    assert.deepEqual(await config.redirects?.(), [
      { source: "/app/campaigns/:path*", destination: "/app/grid/scheduled/:path*", permanent: true },
      { source: "/app/citations/build/:path*", destination: "/app/citations", permanent: false },
      { source: "/app/prospect-proposals/:path*", destination: "/app/pre-analysis", permanent: true },
    ]);
  });

  it("has a text for every name and group in the three languages", () => {
    for (const locale of ["en", "pt-BR", "es"]) {
      const { app } = JSON.parse(readFileSync(new URL(`messages/${locale}.json`, root), "utf8")) as { app: unknown };
      for (const route of [...APP_ROUTES, routeFor("/app")]) {
        for (const key of [route.labelKey, route.groupKey]) if (key) assert.equal(typeof textAt(app, key), "string", `${locale} ${key}`);
      }
    }
  });
});
