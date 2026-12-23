import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { NextIntlClientProvider, type Messages } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";

import { translator } from "@/platform/i18n/translator";

import { GOOGLE_INVITATIONS_URL, GoogleAccountsCard, refreshNotice, type AccountsCardData } from "./google-accounts";

const read = (loc: string) => JSON.parse(readFileSync(new URL(`../../../messages/${loc}.json`, import.meta.url), "utf8")) as Messages;
const MSG = { "pt-BR": read("pt-BR"), en: read("en"), es: read("es") };
type Loc = keyof typeof MSG;

const action = async () => ({ ok: true as const });
const account = (id: string, name: string, type: string, extra: Partial<AccountsCardData["accounts"][number]> = {}) => ({ id, name, type, count: 0, shared: 0, listed: 0, inUse: 0, readAt: "22 Dec, 10:00", error: null, ...extra });

const FULL: AccountsCardData = {
  email: "ana@example.com",
  listedAt: "23 Dec, 09:00",
  listError: null,
  totals: { listed: 23, inUse: 7 },
  accounts: [
    account("accounts/1", "Ana Personal", "PERSONAL"),
    account("accounts/2", "Shops Group", "LOCATION_GROUP", { count: 22, listed: 22, inUse: 6 }),
    account("accounts/3", "Team", "USER_GROUP", { count: 3, shared: 2, listed: 1, inUse: 1 }),
    account("accounts/4", "Holding", "ORGANIZATION", { error: { code: "forbidden", status: 403 }, readAt: null }),
  ],
  invitations: [{ name: "accounts/1/invitations/a", targetName: "Lakeside Dental", address: "1 Lake Rd" }],
};

function html(data: AccountsCardData, extra: { canEdit?: boolean; expired?: boolean; showNotInUse?: boolean; loc?: Loc } = {}) {
  const loc = extra.loc ?? "en";
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={loc} messages={MSG[loc]} timeZone="America/Sao_Paulo">
      <GoogleAccountsCard data={data} canEdit={extra.canEdit ?? true} expired={extra.expired ?? false} reconnectHref="/api/app/connect/google-empresa" listHref="#biz-list" showNotInUse={extra.showNotInUse ?? true} stale={false} refresh={action} refreshStale={action} />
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
    assert.match(h, /6 in use, 16 not in use/);
    assert.match(h, /Team<\/strong><small class="oml-s">User group · 2 already listed in another account<\/small><\/span><span class="oml-tag biz-acc-state">1 in use, 0 not in use</);
    assert.match(h, /User group · 2 already listed in another account/);
    assert.match(h, /Google refused access to this account \(code 403\) · never read/);
  });

  it("starts the reason of a failed account with a capital letter in every language", () => {
    for (const loc of ["pt-BR", "en", "es"] as const) assert.match(html(FULL, { loc }), /<span class="oml-tag biz-acc-state oml-bad">\p{Lu}/u);
  });

  it("first says how many businesses Google returned and how many are not in use, with a link to the list", () => {
    const h = html(FULL);
    assert.match(h, /Google returned 23 businesses\. 16 businesses are not in use\. <a href="#biz-list">Choose which ones to use<\/a>/);
    const notice = h.indexOf('data-businesses="not-in-use"');
    assert.ok(notice > 0 && notice < h.indexOf('data-businesses="accounts-summary"') && notice < h.indexOf("data-google-account="));
    const reasons = h.slice(h.indexOf('data-businesses="reasons"'));
    assert.match(reasons, /<ul><li data-businesses="reason-not-in-use">Google returned it, but it is not in use\. 16 businesses are not in use\. <a href="#biz-list">Choose which ones to use<\/a><\/li><li>It is in another Google login/);
  });

  it("says nothing about unused businesses when every business is in use", () => {
    const h = html({ ...FULL, totals: { listed: 7, inUse: 7 } });
    assert.doesNotMatch(h, /not-in-use|not in use\. /);
    assert.doesNotMatch(html(FULL, { showNotInUse: false }), /data-businesses="not-in-use"/);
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
    const h = html({ email: null, listedAt: null, listError: null, totals: { listed: 0, inUse: 0 }, accounts: [], invitations: [] });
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

  it("after Refresh list, expired access says so and offers to reconnect instead of trying again", () => {
    const t = translator("en", "app.empresas");
    assert.deepEqual(refreshNotice({ ok: false, codigo: "expirado" }, t), { tone: "bad", text: "Access to Google expired. Reconnect Google to read the list.", reconnect: true });
    assert.deepEqual(refreshNotice({ ok: false, codigo: "espere" }, t).reconnect, undefined);
  });

  it("after Refresh list on a login without businesses, says so in the three languages", () => {
    const text = (loc: Loc) => refreshNotice({ ok: true, total: 0 }, translator(loc, "app.empresas")).text;
    assert.equal(text("pt-BR"), "Lista atualizada: nenhuma empresa.");
    assert.equal(text("en"), "List refreshed: no businesses.");
    assert.equal(text("es"), "Lista actualizada: ningún negocio.");
  });

  it("speaks Portuguese and Spanish", () => {
    assert.match(html(FULL, { loc: "pt-BR" }), /Conectado como ana@example\.com.*O Google devolveu 23 empresas\. 16 empresas não estão em uso\. <a href="#biz-list">Escolha quais usar.*Contas do Google neste login.*6 em uso, 16 sem uso.*Convite recebido.*Falta uma empresa\?/s);
    assert.match(html(FULL, { loc: "es" }), /Conectado como ana@example\.com.*Google devolvió 23 negocios\. 16 negocios no están en uso\. <a href="#biz-list">Elige cuáles usar.*Cuentas de Google en este login.*6 en uso, 16 sin usar.*Invitación recibida.*¿Falta un negocio\?/s);
  });
});
