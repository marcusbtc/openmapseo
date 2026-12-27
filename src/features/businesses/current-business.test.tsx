import { removeTestDatabase } from "@/features/businesses/action-test/setup";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import type { ReactNode } from "react";
import { NextIntlClientProvider, type Messages } from "next-intl";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { renderToStaticMarkup } from "react-dom/server";

const { BusinessProvider } = await import("./current-business");
const { BusinessSelect } = await import("./business-select");
const { default: Link } = await import("@/ui/app/link");
const { Topbar } = await import("@/features/shell/topbar");
const { Sidebar } = await import("@/features/shell/sidebar");
const { MobileTabs } = await import("@/ui/app/mobile-tabs");

const messages = JSON.parse(readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8")) as Messages;
const BOTH = [
  { id: "a", name: "Alpha Bakery", city: "Asunción", primary: true },
  { id: "b", name: "Beta Dental", city: null, primary: false },
];
const router = {} as AppRouterInstance;

after(removeTestDatabase);

function render(address: string, children: ReactNode, { businesses = BOTH, saved = "a" as string | null } = {}) {
  const url = new URL(address, "https://example.com");
  return renderToStaticMarkup(
    <AppRouterContext value={router}>
      <PathnameContext value={url.pathname}>
        <SearchParamsContext value={url.searchParams}>
          <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
            <BusinessProvider businesses={businesses} saved={saved}>
              {children}
            </BusinessProvider>
          </NextIntlClientProvider>
        </SearchParamsContext>
      </PathnameContext>
    </AppRouterContext>,
  );
}

const menu = <Sidebar plan="Plan" user={{ name: "Ada", email: "ada@example.com", photo: null }} role="leitor" />;
const nameInMenu = (html: string) => /class="cx-business-name">([^<]*)</.exec(html)?.[1];

describe("the business the menu shows", () => {
  it("is the one in the address, whatever the saved choice is", () => {
    const html = render("/app/reviews?business=b", <>{menu}<Topbar creditsLabel="1" /></>);
    assert.equal(nameInMenu(html), "Beta Dental");
    assert.match(html, /cx-topbar-biz-name">Beta Dental</);
    assert.doesNotMatch(html, /Alpha Bakery/);
  });

  it("is the saved choice on a screen of the whole account", () => {
    assert.equal(nameInMenu(render("/app/team", menu, { saved: "b" })), "Beta Dental");
  });

  it("is nobody when the address names a business this person may not see", () => {
    const html = render("/app/reviews?business=x", <>{menu}<Topbar creditsLabel="1" /></>);
    assert.equal(nameInMenu(html), "Pick a business");
    assert.doesNotMatch(html, /cx-topbar-biz-name/);
  });

  it("goes along in the links of the menu, the top bar and the tabs", () => {
    const html = render("/app/reviews?business=b", <>{menu}<Topbar creditsLabel="1" /><MobileTabs /></>);
    const links = [...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]!);
    assert.ok(links.includes("/app/health?business=b"));
    assert.ok(links.includes("/app/grid?business=b"));
    assert.ok(links.includes("/app/profile?business=b"));
    assert.ok(links.includes("/app/locations"));
    assert.deepEqual(links.filter((link) => /^\/app\/(health|grid|reviews|posts|profile)$/.test(link)), []);
  });
});

describe("the business picker of a screen", () => {
  it("offers every business by name and marks the one in the address", () => {
    const html = render("/app/reviews?business=b", <BusinessSelect />);
    assert.match(html, /<select aria-label="Business on this screen"/);
    assert.match(html, /<option value="a">Alpha Bakery · Asunción<\/option><option value="b" selected="">Beta Dental<\/option>/);
  });

  it("shows only the name when there is nothing to pick, and nothing without businesses", () => {
    const alone = render("/app/reviews?business=a", <BusinessSelect />, { businesses: BOTH.slice(0, 1) });
    assert.match(alone, /Alpha Bakery/);
    assert.doesNotMatch(alone, /<select/);
    assert.equal(render("/app/reviews", <BusinessSelect />, { businesses: [], saved: null }), "");
  });

  it("asks for a pick instead of naming another business when the address is refused", () => {
    assert.match(render("/app/reviews?business=x", <BusinessSelect />), /<option value="" disabled="" selected="">Pick a business<\/option>/);
  });
});

describe("a link inside a screen", () => {
  it("carries the business of the screen and leaves the others alone", () => {
    const html = render(
      "/app/health?business=b",
      <>
        <Link href="/app/grid?r=1#map">Grid</Link>
        <Link href="/app/profile?business=a">Alpha</Link>
        <Link href="/app?perfil=a">Overview of Alpha</Link>
        <Link href="/app/team">Team</Link>
        <Link href="https://example.com/x">Out</Link>
      </>,
    );
    assert.deepEqual([...html.matchAll(/href="([^"]+)"/g)].map((match) => match[1]), [
      "/app/grid?r=1&amp;business=b#map",
      "/app/profile?business=a",
      "/app?perfil=a&amp;business=a",
      "/app/team",
      "https://example.com/x",
    ]);
  });
});
