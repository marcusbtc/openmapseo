import assert from "node:assert/strict";
import { createHmac } from "node:crypto";
import { registerHooks } from "node:module";
import { describe, it } from "node:test";

import { hashPasswordSync, verifyPasswordSync } from "@/platform/auth/password-hash.mjs";

import en from "../../../../messages/en.json";
import es from "../../../../messages/es.json";
import ptBR from "../../../../messages/pt-BR.json";

import { LOCK_COOKIE, PASSWORD_MAX, PASSWORD_MIN, UNLOCK_TRIES, UNLOCK_WINDOW_MS, attemptUnlock, isUnlocked, readPassword, reportPath, unlockCookie, unlockValue } from "./lock";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { limitExceeded } = await import("@/platform/rate-limit");
const { reportSummary } = await import("../monthly/monthly-store");

const sign = (data: string) => createHmac("sha256", "test-secret").update(data).digest("base64url");
const otherSign = (data: string) => createHmac("sha256", "another-secret").update(data).digest("base64url");

describe("report password", () => {
  it("accepts 6 to 100 characters and nothing else", () => {
    assert.equal(readPassword("abcdef"), "abcdef");
    assert.equal(readPassword("a".repeat(PASSWORD_MAX)), "a".repeat(PASSWORD_MAX));
    assert.equal(readPassword("abcde"), null);
    assert.equal(readPassword("a".repeat(PASSWORD_MAX + 1)), null);
    assert.equal(readPassword(""), null);
    assert.equal(readPassword(null), null);
    assert.equal(readPassword(123456), null);
    assert.equal(PASSWORD_MIN, 6);
  });

  it("is stored as a salted scrypt hash that verifies only the same password", () => {
    const stored = hashPasswordSync("padaria-2026");
    assert.match(stored, /^scrypt\.[\w-]+\.[\w-]+$/);
    assert.ok(!stored.includes("padaria-2026"));
    assert.notEqual(stored, hashPasswordSync("padaria-2026"));
    assert.equal(verifyPasswordSync("padaria-2026", stored), true);
    assert.equal(verifyPasswordSync("padaria-2027", stored), false);
  });

  it("the report summary says whether a password is set and never carries the hash", () => {
    const locked = reportSummary({ id: "r1", passwordHash: hashPasswordSync("padaria-2026") });
    assert.deepEqual(locked, { id: "r1", passwordProtected: true });
    assert.deepEqual(reportSummary({ id: "r1", passwordHash: null }), { id: "r1", passwordProtected: false });
  });
});

describe("report unlock", () => {
  const hash = hashPasswordSync("padaria-2026");
  const never = () => false;

  it("opens with the right password and refuses a wrong or empty one", async () => {
    assert.equal(await attemptUnlock({ passwordHash: hash, password: "padaria-2026", throttled: never, verify: verifyPasswordSync }), "open");
    assert.equal(await attemptUnlock({ passwordHash: hash, password: "padaria-2027", throttled: never, verify: verifyPasswordSync }), "wrong");
    assert.equal(await attemptUnlock({ passwordHash: hash, password: "", throttled: never, verify: verifyPasswordSync }), "wrong");
    assert.equal(await attemptUnlock({ passwordHash: hash, password: null, throttled: never, verify: verifyPasswordSync }), "wrong");
  });

  it("stops checking after too many tries, even with the right password, and only for that visitor", async () => {
    const report = `report-${Date.now()}`;
    const throttled = (visitor: string) => () => limitExceeded("report-password-test", `${report}:${visitor}`, UNLOCK_TRIES, UNLOCK_WINDOW_MS);
    let checks = 0;
    const verify = (password: string, stored: string) => ((checks += 1), verifyPasswordSync(password, stored));
    for (let i = 0; i < UNLOCK_TRIES; i += 1) assert.equal(await attemptUnlock({ passwordHash: hash, password: "guess-" + i, throttled: throttled("1.1.1.1"), verify }), "wrong");
    assert.equal(checks, UNLOCK_TRIES);
    assert.equal(await attemptUnlock({ passwordHash: hash, password: "padaria-2026", throttled: throttled("1.1.1.1"), verify }), "throttled");
    assert.equal(checks, UNLOCK_TRIES);
    assert.equal(await attemptUnlock({ passwordHash: hash, password: "padaria-2026", throttled: throttled("2.2.2.2"), verify }), "open");
    assert.equal(UNLOCK_WINDOW_MS, 15 * 60 * 1000);
  });
});

describe("report unlock cookie", () => {
  const hash = hashPasswordSync("padaria-2026");
  const report = { id: "r1", passwordHash: hash };

  it("a report without a password is open to anyone", async () => {
    assert.equal(await isUnlocked(sign, { id: "r1", passwordHash: null }, undefined), true);
  });

  it("a locked report opens only with the signed value for that report and that password", async () => {
    const value = await unlockValue(sign, report);
    assert.equal(await isUnlocked(sign, report, value), true);
    assert.equal(await isUnlocked(sign, report, undefined), false);
    assert.equal(await isUnlocked(sign, report, ""), false);
    assert.equal(await isUnlocked(sign, report, value.slice(0, -1) + (value.endsWith("A") ? "B" : "A")), false);
    assert.equal(await isUnlocked(sign, report, await unlockValue(otherSign, report)), false);
    assert.equal(await isUnlocked(sign, { id: "r2", passwordHash: hash }, value), false);
    assert.ok(!value.includes(hash) && !value.includes("padaria"));
  });

  it("changing the password signs every visitor out, and clearing it opens the report", async () => {
    const value = await unlockValue(sign, report);
    assert.equal(await isUnlocked(sign, { id: "r1", passwordHash: hashPasswordSync("padaria-2026") }, value), false);
    assert.equal(await isUnlocked(sign, { id: "r1", passwordHash: null }, value), true);
  });

  it("is httpOnly and scoped to the path of that report, which covers its PDF", () => {
    const cookie = unlockCookie("tok_en-123", true);
    assert.equal(cookie.httpOnly, true);
    assert.equal(cookie.secure, true);
    assert.equal(cookie.sameSite, "lax");
    assert.equal(cookie.path, "/report/tok_en-123");
    assert.equal(reportPath("tok_en-123"), "/report/tok_en-123");
    assert.ok("/report/tok_en-123/pdf".startsWith(`${cookie.path}/`));
    assert.ok(cookie.maxAge > 0);
    assert.equal(LOCK_COOKIE, "report_unlock");
  });

  it("every language has one wrong-password message and the form texts", () => {
    for (const messages of [en, ptBR, es]) {
      for (const key of ["title", "lede", "label", "submit", "checking", "wrong", "throttled"] as const) assert.ok(messages.clientReport.lock[key], key);
      for (const key of ["passwordTitle", "passwordLabel", "passwordSave", "passwordRemove"] as const) assert.ok(messages.app.clientReports[key], key);
      assert.ok(messages.app.clientReports.errors.password);
    }
  });
});
