import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { NextIntlClientProvider, type Messages } from "next-intl";
import type { ReactNode } from "react";
import { renderToStaticMarkup } from "react-dom/server";

import type { ConnectionSummary } from "@/features/connections/accounts";
import { ConnectionsPanel } from "@/features/connections/panel";

import { GoogleAccountsCard } from "./google-accounts";
import { BUSINESS_LIST_HREF, NotInUseNotice } from "./not-in-use";

const read = (loc: string) => JSON.parse(readFileSync(new URL(`../../../messages/${loc}.json`, import.meta.url), "utf8")) as Messages;
const MSG = { "pt-BR": read("pt-BR"), en: read("en"), es: read("es") };
type Loc = keyof typeof MSG;

const NOW = Date.UTC(2026, 11, 23, 12);

const render = (node: ReactNode, loc: Loc = "en") =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale={loc} messages={MSG[loc]} timeZone="America/Sao_Paulo">
      {node}
    </NextIntlClientProvider>,
  );

function connection(extra: Partial<ConnectionSummary> = {}): ConnectionSummary {
  return {
    network: "GOOGLE_BUSINESS",
    accountName: "Lakeside Dental",
    externalAccountId: "accounts/2/locations/1",
    expiresAt: null,
    verifiedAt: new Date(NOW - 2 * 60 * 60_000).toISOString(),
    viaOAuth: true,
    renewsItself: false,
    businesses: { total: 23, usedItems: 7 },
    googleEmail: "ana@example.com",
    ...extra,
  };
}

const noop = async () => ({ ok: true, message: "" });
const refresh = async () => ({ ok: true as const });
const panel = (c: ConnectionSummary) =>
  render(<ConnectionsPanel connections={[c]} canEdit now={NOW} oauth={{ networks: ["GOOGLE_BUSINESS"] }} notice={null} actions={{ connectNetwork: noop, disconnectNetwork: noop, testNetwork: noop }} />);

describe("businesses that Google returned but are not in use", () => {
  it("says how many Google returned and how many are not in use, with a link to the list", () => {
    const h = render(<NotInUseNotice use={{ listed: 23, inUse: 7 }} />);
    assert.match(h, /Google returned 23 businesses\. 16 businesses are not in use\. <a href="\/app\/connections\/businesses">Choose which ones to use<\/a>/);
  });

  it("uses the singular and the three languages", () => {
    assert.match(render(<NotInUseNotice use={{ listed: 1, inUse: 0 }} />), /Google returned 1 business\. 1 business is not in use\./);
    assert.match(render(<NotInUseNotice use={{ listed: 23, inUse: 7 }} />, "pt-BR"), /O Google devolveu 23 empresas\. 16 empresas não estão em uso\. <a [^>]+>Escolha quais usar/);
    assert.match(render(<NotInUseNotice use={{ listed: 23, inUse: 7 }} />, "es"), /Google devolvió 23 negocios\. 16 negocios no están en uso\. <a [^>]+>Elige cuáles usar/);
  });

  it("says nothing when every business is in use or the list is empty", () => {
    assert.equal(render(<NotInUseNotice use={{ listed: 7, inUse: 7 }} />), "");
    assert.equal(render(<NotInUseNotice use={{ listed: 0, inUse: 0 }} />), "");
  });

  it("the Connections card shows the login email and the businesses not in use", () => {
    const h = panel(connection());
    assert.match(h, /Google login: ana@example\.com/);
    assert.match(h, /Google returned 23 businesses\. 16 businesses are not in use\. <a href="\/app\/connections\/businesses">Choose which ones to use/);
    assert.doesNotMatch(h, /7 of 23 businesses in use/);
  });

  it("the Connections card keeps the business name for an old connection and the short line when all are in use", () => {
    const h = panel(connection({ googleEmail: null, businesses: { total: 7, usedItems: 7 } }));
    assert.match(h, /class="cx-network-account" data-businesses="login-email">Lakeside Dental</);
    assert.match(h, /7 of 7 businesses in use/);
    assert.doesNotMatch(h, /data-businesses="not-in-use"/);
  });

  it("the Connections page shows the login email once", () => {
    const data = { email: "ana@example.com", listedAt: null, listError: null, totals: { listed: 23, inUse: 7 }, accounts: [], invitations: [] };
    const h = render(
      <>
        <ConnectionsPanel connections={[connection()]} canEdit now={NOW} oauth={{ networks: ["GOOGLE_BUSINESS"] }} notice={null} actions={{ connectNetwork: noop, disconnectNetwork: noop, testNetwork: noop }} />
        <GoogleAccountsCard data={data} canEdit expired={false} reconnectHref="/api/app/connect/google-empresa" listHref={BUSINESS_LIST_HREF} showNotInUse={false} stale={false} refresh={refresh} refreshStale={refresh} />
      </>,
    );
    assert.equal(h.split("ana@example.com").length - 1, 1);
  });
});
