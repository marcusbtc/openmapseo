import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { SIGN_IN_ERRORS } from "@/platform/auth/better-auth";

import { readCookie } from "@/platform/auth/cookies";
import { googleSignInError, isGoogleSignInEnabled } from "@/platform/auth/google-sign-in";
import { signInErrorPage, signInIntent } from "./intent";
import { admission, chosenInvite } from "@/platform/auth/provisioning";
import { escapeHtml, requestIp, signupOpen } from "@/platform/auth/signup";

const read = (path: string) => readFileSync(new URL(`../../${path}`, import.meta.url), "utf8");
const catalog = (name: string) => JSON.parse(readFileSync(new URL(`../../../messages/${name}.json`, import.meta.url), "utf8"));

describe("who may get an account", () => {
  it("OPEN_SIGNUP empty keeps new accounts closed; google, 1 or any other value opens them", () => {
    for (const closed of [undefined, "", " ", "0", "false", "não", "off"]) assert.equal(signupOpen(closed), false, String(closed));
    for (const open of ["1", " TRUE ", "google", "yes"]) assert.equal(signupOpen(open), true, open);
  });

  it("an invite always gets in, the first person of an install too, and anyone else only while sign-up is open", () => {
    assert.equal(admission({ installed: true, open: false, invited: true }), "invite");
    assert.equal(admission({ installed: false, open: false, invited: false }), "owner");
    assert.equal(admission({ installed: true, open: true, invited: false }), "owner");
    assert.equal(admission({ installed: true, open: false, invited: false }), "closed");
  });

  it("prefers the invite of the link that was opened, and skips accepted or expired ones", () => {
    const now = new Date("2026-12-16T12:00:00Z");
    const later = new Date(now.getTime() + 60_000);
    const base = { accountId: "a", email: "e@x.com", role: "gerente", profilesJson: "[]" };
    const invites = [
      { ...base, id: "old", hash: "h1", acceptedAt: null, expiresAt: new Date(now.getTime() - 1) },
      { ...base, id: "used", hash: "h2", acceptedAt: now, expiresAt: later },
      { ...base, id: "first", hash: "h3", acceptedAt: null, expiresAt: later },
      { ...base, id: "linked", hash: "h4", acceptedAt: null, expiresAt: new Date(now.getTime() + 30_000) },
    ];
    assert.equal(chosenInvite(invites, "h4", now)?.id, "linked");
    assert.equal(chosenInvite(invites, null, now)?.id, "first");
    assert.equal(chosenInvite(invites, "h2", now)?.id, "first");
    assert.equal(chosenInvite(invites.slice(0, 2), null, now), null);
  });
});

describe("Google sign-in screens", () => {
  it("is on only with the OAuth app id and secret", () => {
    assert.equal(isGoogleSignInEnabled({}), false);
    assert.equal(isGoogleSignInEnabled({ GOOGLE_OAUTH_CLIENT_ID: "id" }), false);
    assert.equal(isGoogleSignInEnabled({ GOOGLE_OAUTH_CLIENT_ID: "id", GOOGLE_OAUTH_CLIENT_SECRET: "secret" }), true);
  });

  it("maps Better Auth error codes to the messages the screens show", () => {
    assert.equal(googleSignInError(SIGN_IN_ERRORS.unverified), "unverified");
    assert.equal(googleSignInError(SIGN_IN_ERRORS.closed), "noAccount");
    assert.equal(googleSignInError(SIGN_IN_ERRORS.inviteMismatch), "inviteMismatch");
    assert.equal(googleSignInError("access_denied"), "cancelled");
    assert.equal(googleSignInError("state_mismatch"), "expired");
    assert.equal(googleSignInError("anything_else"), "failed");
    assert.equal(googleSignInError(undefined), null);
    assert.equal(googleSignInError(["access_denied", "x"]), "cancelled");
  });

  it("starts from the right screen and comes back to it on an error", () => {
    assert.deepEqual(signInIntent("signup", null), { kind: "signup" });
    assert.deepEqual(signInIntent("nonsense", null), { kind: "login" });
    assert.deepEqual(signInIntent("invite", "short"), { kind: "login" });
    const token = "t".repeat(40);
    assert.deepEqual(signInIntent("invite", token), { kind: "invite", token });
    assert.equal(signInErrorPage({ kind: "invite", token }), `/invite/${token}`);
    assert.equal(signInErrorPage({ kind: "setup" }), "/setup");
    assert.equal(signInErrorPage({ kind: "login" }), "/login");
  });

  it("every error the screens can show has a message in the three languages", () => {
    const codes = ["cancelled", "expired", "failed", "unverified", "noAccount", "inviteMismatch"];
    for (const name of ["en", "pt-BR", "es"]) assert.deepEqual(Object.keys(catalog(name).acesso.googleError).sort(), [...codes].sort(), name);
  });

  it("the access pages offer Continue with Google and no password, and login, sign-up and an invitation offer email", () => {
    for (const page of ["app/login/page.tsx", "app/signup/page.tsx", "app/setup/page.tsx", "app/invite/[token]/page.tsx"]) {
      const source = read(page);
      assert.match(source, /<GoogleSignIn intent=/, page);
      assert.doesNotMatch(source, /type="password"|name="senha"|name="email"/, page);
    }
    assert.match(read("app/invite/[token]/page.tsx"), /<EmailSection locale=\{[^}]+\} invite=\{\{ email: invite\.email, token \}\}/);
    assert.doesNotMatch(read("app/setup/page.tsx"), /<EmailSection/);
    const signup = read("app/signup/page.tsx");
    assert.match(signup, /if \(!signupOpen\(\)\) redirect\(localizedPath\("\/login", locale\)\)/);
    for (const page of ["app/login/page.tsx", "app/signup/page.tsx"]) {
      assert.match(read(page), /<EmailSection locale=/, page);
      assert.match(read(page), /legal=\{<TermsLine locale=/, page);
      assert.doesNotMatch(read(page), /\bsub=|signupPaywall|entryPrice/, page);
    }
    const terms = read("features/access/terms-line.tsx");
    for (const name of ["en", "pt-BR", "es"]) {
      const sentence: string = catalog(name).acesso.loginTerms;
      const tags = [...sentence.matchAll(/<(\w+)>/g)].map((m) => m[1]);
      assert.deepEqual(tags, ["terms", "privacy"], name);
      for (const tag of tags) assert.match(terms, new RegExp(`\\b${tag}: \\(text\\) =>`), name);
    }
  });

  it("a new Google account lands on the screen of a locked account or on the saved return", () => {
    const landing = read("features/access/landing.ts");
    assert.match(landing, /accountLocked\(user\.accountId\)\) \? LOCKED_PATH/);
    assert.match(landing, /return returnAfterSignIn\(fallback\)/);
  });
});

describe("request helpers", () => {
  it("takes the IP the client cannot forge", () => {
    const h = (d: Record<string, string>) => ({ get: (n: string) => d[n] ?? null });
    assert.equal(requestIp(h({ "cf-connecting-ip": "203.0.113.9", "x-forwarded-for": "1.1.1.1" })), "203.0.113.9");
    assert.equal(requestIp(h({ "x-real-ip": "198.51.100.2", "x-forwarded-for": "1.1.1.1" })), "198.51.100.2");
    assert.equal(requestIp(h({ "x-forwarded-for": "1.1.1.1, 203.0.113.7" })), "203.0.113.7");
    assert.equal(requestIp(h({})), null);
  });

  it("reads one cookie from a Cookie header", () => {
    assert.equal(readCookie("a=1; oms_invite=abc%20d; b=2", "oms_invite"), "abc d");
    assert.equal(readCookie("a=1", "oms_invite"), null);
    assert.equal(readCookie(null, "oms_invite"), null);
  });

  it("escapes HTML", () => {
    assert.equal(escapeHtml(`<a href="x">Zé & 'cia'</a>`), "&lt;a href=&quot;x&quot;&gt;Zé &amp; &#39;cia&#39;&lt;/a&gt;");
  });
});
