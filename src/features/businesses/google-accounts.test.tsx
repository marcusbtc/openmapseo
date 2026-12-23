import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { NextIntlClientProvider, type Messages } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";

import { GOOGLE_INVITATIONS_URL, GoogleAccountsCard, type AccountsCardData } from "./google-accounts";

const read = (loc: string) => JSON.parse(readFileSync(new URL(`../../../messages/${loc}.json`, import.meta.url), "utf8")) as Messages;
const MSG = { "pt-BR": read("pt-BR"), en: read("en"), es: read("es") };
type Loc = keyof typeof MSG;

const action = async () => ({ ok: true as const });
const account = (id: string, name: string, type: string, extra: Partial<AccountsCardData["accounts"][number]> = {}) => ({ id, name, type, count: 0, shared: 0, inUse: 0, readAt: "22 Dec, 10:00", error: null, ...extra });

const FULL: AccountsCardData = {
  email: "ana@example.com",
  listedAt: "23 Dec, 09:00",
  listError: null,
  accounts: [
    account("accounts/1", "Ana Personal", "PERSONAL"),
    account("accounts/2", "Shops Group", "LOCATION_GROUP", { count: 7, inUse: 6 }),
    account("accounts/3", "Team", "USER_GROUP", { count: 3, shared: 2 }),
    account("accounts/4", "Holding", "ORGANIZATION", { error: { code: "forbidden", status: 403 }, readAt: null }),
  ],
  invitations: [{ name: "accounts/1/invitations/a", targetName: "Lakeside Dental", address: "1 Lake Rd" }],
};

function html(data: AccountsCardData, extra: { canEdit?: boolean; expired?: boolean; loc?: Loc } = {}) {
  const loc = extra.loc ?? "en";
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={loc} messages={MSG[loc]} timeZone="America/Sao_Paulo">
      <GoogleAccountsCard data={data} canEdit={extra.canEdit ?? true} expired={extra.expired ?? false} reconnectHref="/api/app/connect/google-empresa" stale={false} refresh={action} refreshStale={action} />
    </NextIntlClientProvider>,
  );
}

describe("Google accounts on the businesses page", () => {
  it("shows the login email, every account with its count or error, and the read date", () => {
    const h = html(FULL);
    assert.match(h, /Connected as ana@example\.com/);
    assert.match(h, /List read on 23 Dec, 09:00/);
    assert.equal((h.match(/data-google-account="/g) ?? []).length, 4);
    assert.match(h, /Ana Personal<\/strong><small class="oml-s">Personal account<\/small><\/span><span class="oml-tag biz-acc-state">No businesses</);
    assert.match(h, /6 of 7 in the app/);
    assert.match(h, /User group · 2 already listed in another account/);
    assert.match(h, /Google refused access to this account \(code 403\) · never read/);
  });

  it("names the accounts that did not answer", () => {
    assert.match(html(FULL), /Google did not answer for Holding: Google refused access to this account \(code 403\)\. Their businesses were left as they were\./);
  });

  it("says Google did not answer when every account failed, never that there are no businesses", () => {
    const data = { ...FULL, accounts: [account("accounts/4", "Holding", "ORGANIZATION", { error: { code: "unavailable", status: 500 } }), account("accounts/5", "Busy", "LOCATION_GROUP", { error: { code: "rateLimited", status: 429 } })] };
    const h = html(data);
    assert.match(h, /Google did not answer for any account: Holding: Google did not answer \(code 500\); Busy: Google asked to wait after too many reads \(code 429\)/);
    assert.doesNotMatch(h, /no businesses/i);
  });

  it("lists a pending invitation with a link to accept it on Google", () => {
    const h = html(FULL);
    assert.match(h, /Lakeside Dental<\/strong><small class="oml-s">Invitation received · 1 Lake Rd/);
    assert.match(h, new RegExp(`href="${GOOGLE_INVITATIONS_URL}" target="_blank" rel="noopener noreferrer">Accept on Google`));
  });

  it("offers Refresh list and the common reasons even when the list is empty", () => {
    const h = html({ email: null, listedAt: null, listError: null, accounts: [], invitations: [] });
    assert.match(h, />Refresh list</);
    assert.match(h, /Email not known\. Reconnect to see it\./);
    assert.match(h, /The list was not read yet\./);
    assert.match(h, /A business is missing\?/);
    assert.match(h, /another Google login or in a Brand Account/);
    assert.match(h, /invitation is still pending/);
    assert.match(h, /Access to Google expired/);
  });

  it("shows the last list error in plain words and code", () => {
    assert.match(html({ ...FULL, listError: { code: "unavailable", status: 503 } }), /The last read failed: Google did not answer \(code 503\)\./);
  });

  it("hides Refresh list from people who cannot change the connection and when access expired", () => {
    assert.doesNotMatch(html(FULL, { canEdit: false }), />Refresh list</);
    assert.doesNotMatch(html(FULL, { expired: true }), />Refresh list</);
  });

  it("speaks Portuguese and Spanish", () => {
    assert.match(html(FULL, { loc: "pt-BR" }), /Conectado como ana@example\.com.*Contas do Google neste login.*Convite recebido.*Falta uma empresa\?/s);
    assert.match(html(FULL, { loc: "es" }), /Conectado como ana@example\.com.*Cuentas de Google en este login.*Invitación recibida.*¿Falta un negocio\?/s);
  });
});
