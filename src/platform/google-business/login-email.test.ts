import assert from "node:assert/strict";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { emailFromTokenBody } = await import("@/platform/google-connection/google");
const { googleScopes } = await import("@/platform/google-connection/oauth");
const { firstBusiness } = await import("./index");
const { translator } = await import("@/platform/i18n/translator");

import type { AccountRead, BusinessList } from "./locations-api";

const idToken = (claims: Record<string, unknown>) => `header.${Buffer.from(JSON.stringify(claims)).toString("base64url")}.signature`;

const list = (accounts: AccountRead[], invitations: BusinessList["invitations"] = []): BusinessList => ({ accounts, total: 0, calls: 1, invitations, invitationsReadFor: [] });
const account = (id: string, name: string, extra: Partial<AccountRead> = {}): AccountRead => ({ id, name, type: "LOCATION_GROUP", locations: [], error: null, count: 0, shared: 0, sharedLocations: [], ...extra });
const keyOf = (error: unknown) => (error as { chave?: string }).chave;
const valuesOf = (error: unknown) => (error as { valores?: Record<string, string> }).valores;

describe("the Google login email", () => {
  it("asks Google for the login email on new connections", () => {
    const scopes = googleScopes().split(" ");
    assert.ok(scopes.includes("openid"));
    assert.ok(scopes.includes("email"));
    assert.ok(scopes.includes("https://www.googleapis.com/auth/business.manage"));
  });

  it("reads the email from the token info or from the id token, and nothing for old connections", () => {
    assert.equal(emailFromTokenBody({ email: "Ana@Example.com", scope: "email" }), "ana@example.com");
    assert.equal(emailFromTokenBody({ access_token: "x", id_token: idToken({ email: "team@example.com" }) }), "team@example.com");
    assert.equal(emailFromTokenBody({ access_token: "x", scope: "https://www.googleapis.com/auth/business.manage" }), null);
    assert.equal(emailFromTokenBody({ id_token: "not-a-token" }), null);
  });
});

describe("what a connection says when no business was read", () => {
  const t = translator("en", "app.empresas");

  it("says Google did not answer and which account, never that there are no businesses", () => {
    const failed = list([account("accounts/4", "Holding", { error: { code: "forbidden", status: 403 } }), account("accounts/6", "Broken", { error: { code: "unavailable", status: 500 } })]);
    assert.throws(() => firstBusiness(failed, t), (e) => keyOf(e) === "gbpContasSemResposta" && /Holding: .*403.*Broken: .*500/.test(valuesOf(e)?.names ?? ""));
  });

  it("names a pending invitation when the login has no business yet", () => {
    const invited = list([account("accounts/1", "Ana")], [{ name: "accounts/1/invitations/a", googleAccount: "accounts/1", targetType: "LOCATION", targetName: "Lakeside Dental", address: null, role: null }]);
    assert.throws(() => firstBusiness(invited, t), (e) => keyOf(e) === "gbpConvitePendente" && valuesOf(e)?.names === "Lakeside Dental");
  });

  it("says the login has no business only when every account answered", () => {
    assert.throws(() => firstBusiness(list([account("accounts/1", "Ana")]), t), (e) => keyOf(e) === "gbpSemEmpresa");
  });
});
