import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { NextIntlClientProvider, type Messages } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";

import { translator } from "@/platform/i18n/translator";

import { GOOGLE_INVITATIONS_URL, GoogleAccountsCard, type AccountsCardData } from "./google-accounts";
import { refreshNotice } from "./use-list-refresh";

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

function html(data: AccountsCardData, extra: { canEdit?: boolean; expired?: boolean; loc?: Loc } = {}) {
  const loc = extra.loc ?? "en";
  return renderToStaticMarkup(
    <NextIntlClientProvider locale={loc} messages={MSG[loc]} timeZone="America/Sao_Paulo">
      <GoogleAccountsCard data={data} canEdit={extra.canEdit ?? true} expired={extra.expired ?? false} reconnectHref="/api/app/connect/google-empresa" listHref="#biz-list" stale={false} refresh={action} refreshStale={action} />
    </NextIntlClientProvider>,
  );
}

describe("Google accounts on the businesses page", () => {
  it("shows the login email, every account with its count or error, and the read date", () => {
    const h = html(FULL);
    assert.match(h, /Connected as ana@example\.com/);
    assert.match(h, /List read on 23 Dec, 09:00/);
    assert.equal((h.match(/data-google-account="/g) ?? []).length, 4);
    assert.match(h, /Ana Personal<\/strong><small class="oml-s">Personal account<\/small><\/span><span class="oml-s">No businesses</);
    assert.match(h, /6 in use, 16 not in use/);
    assert.match(h, /Team<\/strong><small class="oml-s">User group · 2 already listed in another account<\/small><\/span><span class="oml-s">1 in use, 0 not in use</);
    assert.match(h, /User group · 2 already listed in another account/);
    assert.match(h, /Google refused access to this account \(code 403\) · never read/);
  });

  it("starts the reason of a failed account with a capital letter in every language", () => {
    for (const loc of ["pt-BR", "en", "es"] as const) assert.match(html(FULL, { loc }), /<span class="oml-s oml-bad">\p{Lu}/u);
  });

  it("explains a missing business with the ones not in use first, and keeps the account list with the reasons", () => {
    const h = html(FULL);
    const reasons = h.slice(h.indexOf('data-businesses="reasons"'));
    assert.match(reasons, /<li data-businesses="reason-not-in-use">Google returned it, but it is not in use\. 16 businesses are not in use\. <a href="#biz-list">Choose which ones to use<\/a><\/li><li>It is in another Google login/);
    assert.equal((reasons.match(/data-google-account="/g) ?? []).length, 4);
    assert.doesNotMatch(html({ ...FULL, totals: { listed: 7, inUse: 7 } }), /reason-not-in-use/);
  });

  it("shows outside the folded reasons only what needs attention: refused accounts and invitations", () => {
    const h = html(FULL);
    const open = h.slice(0, h.indexOf('data-businesses="reasons"'));
    assert.match(open, /Could not read Holding<\/strong><small class="oml-s">Google refused access to this account \(code 403\) · never read\. Its businesses were left as they were\./);
    assert.match(open, /Invitation to Lakeside Dental/);
    assert.doesNotMatch(open, /Shops Group/);
    assert.doesNotMatch(html({ ...FULL, accounts: FULL.accounts.slice(0, 3), invitations: [] }), /data-businesses="issues"/);
  });

  it("names every account that failed, never says that there are no businesses", () => {
    const data = { ...FULL, accounts: [account("accounts/4", "Holding", "ORGANIZATION", { error: { code: "unavailable", status: 500 } }), account("accounts/5", "Busy", "LOCATION_GROUP", { error: { code: "rateLimited", status: 429 } })] };
    const h = html(data);
    assert.match(h, /Could not read Holding.*Google did not answer \(code 500\).*Could not read Busy.*Google asked to wait after too many reads \(code 429\)/s);
    assert.doesNotMatch(h, /no businesses/i);
  });

  it("lists a pending invitation with a link to accept it on Google", () => {
    const h = html(FULL);
    assert.match(h, /Invitation to Lakeside Dental<\/strong><small class="oml-s">1 Lake Rd · /);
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
    assert.match(html({ ...FULL, listError: { code: "unavailable", status: 503 } }), /The last read of the list failed<\/strong><small class="oml-s">Google did not answer \(code 503\)/);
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
    assert.match(html(FULL, { loc: "pt-BR" }), /Conectado como ana@example\.com.*Não foi possível ler Holding.*Convite para Lakeside Dental.*Falta uma empresa\?.*Contas do Google neste login.*6 em uso, 16 sem uso/s);
    assert.match(html(FULL, { loc: "es" }), /Conectado como ana@example\.com.*No se pudo leer Holding.*Invitación para Lakeside Dental.*¿Falta un negocio\?.*Cuentas de Google en este login.*6 en uso, 16 sin usar/s);
  });
});
