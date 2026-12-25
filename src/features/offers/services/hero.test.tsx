import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { NextIntlClientProvider, type Messages } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";

import type { OfferItem } from "@/features/offers/model";

import type { GoogleServices } from "../use-google-services";

import { ServicesHero } from "./hero";
import { nextServiceStep, type GoogleStatus } from "./model";

const messages = JSON.parse(readFileSync(new URL("../../../../messages/en.json", import.meta.url), "utf8")) as Messages;
const services = { googleBusy: false, readFromGoogle: () => {}, prepareSubmit: () => {} } as unknown as GoogleServices;
const item = (name: string, onGoogle: boolean): OfferItem => ({ id: name, name, description: "Text", price: "", photos: 0, onGoogle });
const ITEMS = [item("Brunch", true), item("Events", false)];

const render = (items: OfferItem[], status: GoogleStatus) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      <ServicesHero businessName="Sample Cafe" rating={{ value: 4.7, total: 318 }} items={items} status={status} step={nextServiceStep(items, status)} open={() => {}} services={services} />
    </NextIntlClientProvider>,
  );
const pears = (html: string) => html.match(/class="oml-btn"/g)?.length ?? 0;
const listing = (html: string) => html.slice(html.indexOf('class="sv-listing"'), html.indexOf('class="sv-listing-foot"'));

describe("services hero", () => {
  it("shows on the profile only what Google has, and the rest as missing", () => {
    const html = render(ITEMS, "connected");
    assert.match(listing(html), /Brunch/);
    assert.doesNotMatch(listing(html), /Events/);
    assert.match(html, /1 service is only here/);
    assert.match(html, /Send 1 to Google/);
    assert.equal(pears(html), 1);
  });

  it("never says that a service is missing on Google without a connection", () => {
    const html = render(ITEMS, "disconnected");
    assert.match(listing(html), /Brunch[\s\S]*Events/);
    assert.doesNotMatch(html, /only here|on your Google profile/);
    assert.match(html, /Connect Google</);
    assert.equal(pears(html), 1);
  });

  it("keeps one main button in the empty list", () => {
    const html = render([], "connected");
    assert.match(html, /Read from Google/);
    assert.match(html, /Add a service/);
    assert.equal(pears(html), 1);
  });
});
