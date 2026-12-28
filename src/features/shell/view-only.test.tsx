import { removeTestDatabase } from "@/features/businesses/action-test/setup";

import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { after, describe, it } from "node:test";
import type { ReactNode } from "react";
import { NextIntlClientProvider, type Messages } from "next-intl";
import { AppRouterContext, type AppRouterInstance } from "next/dist/shared/lib/app-router-context.shared-runtime";
import { PathnameContext, SearchParamsContext } from "next/dist/shared/lib/hooks-client-context.shared-runtime";
import { renderToStaticMarkup } from "react-dom/server";

import type { Post } from "@/features/posts/model";
import { RoleProvider } from "@/ui/app/opens";
import { WriterProvider } from "@/ui/app/writer";

const { BusinessProvider } = await import("@/features/businesses/current-business");
const { Topbar } = await import("@/features/shell/topbar");
const { SAMPLE_OFFERS } = await import("@/features/offers/model");
const { ServicesScreen } = await import("@/features/offers/services/services-screen");
const { ProductsScreen } = await import("@/features/offers/products/products-screen");
const { dayOf } = await import("@/features/posts/model");
const { PostCalendar } = await import("@/features/posts/calendar/calendar");
const { GridSharePanel } = await import("@/features/grid/share/share-panel");
const { PromptsPanel } = await import("@/features/ai-prompts/prompts-panel");
const { ReportRows } = await import("@/features/reports/list/report-rows");
const { ReportHero } = await import("@/features/reports/list/report-hero");

const messages = JSON.parse(readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8")) as Messages;

after(removeTestDatabase);

function render(canWrite: boolean, children: ReactNode) {
  return renderToStaticMarkup(
    <AppRouterContext value={{} as AppRouterInstance}>
      <PathnameContext value="/app/posts">
        <SearchParamsContext value={new URLSearchParams()}>
          <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
            <BusinessProvider businesses={[{ id: "a", name: "Alpha Bakery", city: null, primary: true }]} saved="a">
              <WriterProvider canWrite={canWrite}>{children}</WriterProvider>
            </BusinessProvider>
          </NextIntlClientProvider>
        </SearchParamsContext>
      </PathnameContext>
    </AppRouterContext>,
  );
}

const draft: Post = { id: "post-1", tipo: "novidade", titulo: "Fresh bread", texto: "Every morning at seven", dia: dayOf("2026-12-30")!, cta: { tipo: "nenhum" }, fase: "rascunho" };
const calendar = (view: "calendario" | "escrever", connected = true) => (
  <PostCalendar
    initialSchedule={{ posts: [draft] }}
    canStore
    month="2026-12"
    today="2026-12-28"
    businessId="a"
    business="Alpha Bakery"
    notice={null}
    initialView={view}
    initialId={view === "escrever" ? draft.id : null}
    schedules={{}}
    publications={{}}
    connected={connected}
    canSchedule
    aiOn
    aiPrice={2}
    defaultLanguage="en"
  />
);
const row = { id: "a", name: "Alpha Bakery", city: null, language: "en", state: "missing", stateNote: "Not built", report: null, schedule: null, hideNext: false, contacts: null, place: null, missing: [], months: [] } as const;

const SCREENS: Record<string, { screen: ReactNode; writes: RegExp; shows: RegExp }> = {
  services: { screen: <ServicesScreen items={SAMPLE_OFFERS.services} businessId="a" businessName="Alpha Bakery" sample={false} />, writes: /Edit |Add a service|sv-pencil/, shows: /Bath and grooming/ },
  products: { screen: <ProductsScreen products={SAMPLE_OFFERS.products} businessId="a" businessName="Alpha Bakery" sample={false} unreadable={false} />, writes: /Add a product|shelf-card-act|shelf-add/, shows: /Cat litter/ },
  "the posts calendar": { screen: calendar("calendario"), writes: />New post<|ap-day-add|pd-gap|pd-way|draggable="true"/, shows: /Fresh bread/ },
  "one post": { screen: calendar("escrever"), writes: />Approve<|>Save|>Schedule<|ap-delete/, shows: /Every morning at seven/ },
  "the link of a grid": { screen: <GridSharePanel gridId="g" initialUrl={null} pdfHref="/pdf" />, writes: /Create public link/, shows: /PDF/ },
  "questions for AI": { screen: <PromptsPanel profileId="a" initial={["best bakery near me"]} researchOn price={3} balance={9} language="en" />, writes: /<textarea|Save list/, shows: /best bakery near me/ },
  "client reports": {
    screen: (
      <ReportHero month="November" monthFull="November 2026" counts={{ opened: 0, sent: 0, ready: 0, empty: 0, missing: 1 }} next={{ kind: "build", count: 1 }} language="en">
        <ReportRows rows={[{ ...row, missing: [], months: [] }]} month="November" emailOn />
      </ReportHero>
    ),
    writes: /type="submit"|>Options</,
    shows: /Alpha Bakery/,
  },
};

describe("a person who can only look", () => {
  for (const [name, { screen, writes, shows }] of Object.entries(SCREENS)) {
    it(`sees ${name} without a button that would be refused`, () => {
      const writer = render(true, screen);
      assert.match(writer, writes);
      const reader = render(false, screen);
      assert.match(reader, shows);
      assert.doesNotMatch(reader, writes);
    });
  }

  it("opens a day of the month from anywhere in it, and hears how many posts it has", () => {
    const month = render(true, calendar("calendario"));
    assert.match(month, /<a class="ap-day-open" aria-label="Open Wed, Dec 30: 1 post" href="\/app\/posts\?mes=2026-12&amp;view=day&amp;day=2026-12-30[^"]*"/);
    assert.match(month, /aria-label="Open Thu, Dec 31: no posts"/);
  });

  it("is never sent to connect Google by the posts calendar when the role cannot", () => {
    const connect = /href="\/app\/connections/;
    assert.match(render(true, calendar("calendario", false)), connect);
    assert.doesNotMatch(render(true, <RoleProvider role="analista">{calendar("calendario", false)}</RoleProvider>), connect);
  });

  it("reads View only at the top of every screen", () => {
    assert.match(render(false, <Topbar creditsLabel="1" />), /View only/);
    assert.doesNotMatch(render(true, <Topbar creditsLabel="1" />), /View only/);
  });
});
