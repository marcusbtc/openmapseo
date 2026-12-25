import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { NextIntlClientProvider, type Messages } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";

import type { AccountsCardData } from "@/features/businesses/google-accounts";

import type { ConnectionSummary } from "./accounts";
import { hubAccounts } from "./hub";
import { ConnectionsPanel } from "./panel";

const LOCALES = ["en", "pt-BR", "es"] as const;
type Loc = (typeof LOCALES)[number];
const messages = (locale: Loc) => JSON.parse(readFileSync(new URL(`../../../messages/${locale}.json`, import.meta.url), "utf8")) as Messages;

const NOW = Date.UTC(2026, 11, 23, 12);
const CONNECTION: ConnectionSummary = {
  network: "GOOGLE_BUSINESS",
  accountName: "Lakeside Dental",
  externalAccountId: "accounts/2/locations/1",
  expiresAt: null,
  verifiedAt: new Date(NOW - 7_200_000).toISOString(),
  viaOAuth: true,
  renewsItself: false,
};
const GOOGLE: AccountsCardData = {
  email: "ana@example.com",
  listedAt: "23 Dec, 09:00",
  listError: null,
  totals: { listed: 3, inUse: 1 },
  accounts: [{ id: "a", name: "Shops", type: "LOCATION_GROUP", count: 3, shared: 0, listed: 3, inUse: 1, readAt: "23 Dec, 09:00", error: null }],
  invitations: [],
};
const LOCATIONS = ["Ash Cafe", "Birch Gym", "Cedar Books"].map((title, index) => ({ googleAccount: "a", accountName: "Shops", accountType: "LOCATION_GROUP", title, selected: index === 0 }));

const done = async () => ({ ok: true, message: "" });
const refreshed = async () => ({ ok: true as const });

type Setup = { connection?: ConnectionSummary | null; google?: AccountsCardData | null; oauth?: boolean; canEdit?: boolean; locale?: Loc };

function html({ connection = CONNECTION, google = GOOGLE, oauth = true, canEdit = true, locale = "en" }: Setup = {}) {
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={locale} messages={messages(locale)} timeZone="UTC">
      <ConnectionsPanel
        connection={connection}
        google={google}
        accounts={google ? hubAccounts(google.accounts, LOCATIONS) : { shown: [], hidden: 0 }}
        list={{ stale: false, refresh: refreshed, refreshStale: refreshed }}
        canEdit={canEdit}
        now={NOW}
        oauth={oauth}
        notice={null}
        actions={{ connectNetwork: done, disconnectNetwork: done, testNetwork: done }}
      />
    </NextIntlClientProvider>,
  );
}

const CONNECT = 'href="/api/app/connect/google-empresa"';

describe("Connections screen", () => {
  it("shows how many businesses are in use, their names and the way to choose others", () => {
    const h = html();
    assert.match(h, /<strong>1<\/strong> of 3 businesses in use/);
    assert.match(h, /1 of 3 in use.*Ash Cafe<\/p>/s);
    assert.match(h, /<a class="oml-btn" href="\/app\/connections\/businesses">Choose businesses<\/a>/);
    assert.equal(h.split("ana@example.com").length - 1, 1);
  });

  it("before Google is connected, shows what the connection opens and one main button", () => {
    const h = html({ connection: null, google: null });
    assert.match(h, /data-state="off"/);
    assert.match(h, new RegExp(`<a class="oml-btn" ${CONNECT}>Connect Google</a>`));
    for (const name of ["Reviews", "Posts", "Profile insights", "Business profile"]) assert.match(h, new RegExp(`<strong>${name}</strong>`));
    assert.equal((h.match(/class="oml-btn"/g) ?? []).length, 1);
  });

  it("without the Google app of the install, the main button opens the token guide", () => {
    const h = html({ connection: null, google: null, oauth: false });
    assert.match(h, /<button type="button" class="oml-btn" aria-expanded="false">Connect Google<\/button>/);
    assert.ok(!h.includes(CONNECT));
  });

  it("asks to reconnect when access expired and keeps the businesses in view", () => {
    const h = html({ connection: { ...CONNECTION, verifiedAt: null } });
    assert.match(h, /Access to Google expired/);
    assert.match(h, new RegExp(`<a class="oml-btn" ${CONNECT}>Reconnect Google</a>`));
    assert.match(h, /Ash Cafe/);
    assert.doesNotMatch(h, />Refresh list</);
  });

  it("says when the login has no businesses", () => {
    const h = html({ google: { ...GOOGLE, totals: { listed: 0, inUse: 0 }, accounts: [] } });
    assert.match(h, /data-state="empty"/);
    assert.match(h, /This Google login has no businesses/);
    assert.match(h, />Refresh list</);
  });

  it("offers no change to a person who does not manage the account", () => {
    const h = html({ canEdit: false });
    assert.doesNotMatch(h, /Disconnect|Refresh list|Switch account/);
    assert.match(h, />See businesses</);
    assert.match(html({ canEdit: false, connection: null, google: null }), /Only the account owner connects or switches the Google account/);
  });

  it("speaks the three languages", () => {
    const titles = LOCALES.map((locale) => /<strong>1<\/strong> ([^<]+)</.exec(html({ locale }))?.[1]);
    assert.deepEqual(titles, ["of 3 businesses in use", "de 3 empresas em uso", "de 3 negocios en uso"]);
  });
});
