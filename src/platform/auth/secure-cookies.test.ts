import assert from "node:assert/strict";
import { afterEach, describe, it } from "node:test";

import { localeCookie } from "@/platform/i18n/locale";

import { laxCookie, secureCookies } from "./secure-cookies";

const saved = { node: process.env.NODE_ENV, app: process.env.APP_URL };

function environment(node: string, app: string | undefined) {
  Object.assign(process.env, { NODE_ENV: node });
  if (app === undefined) delete process.env.APP_URL;
  else process.env.APP_URL = app;
}

afterEach(() => environment(saved.node ?? "test", saved.app));

describe("cookie flags", () => {
  it("marks cookies Secure in production unless the app runs on plain http", () => {
    environment("production", "https://openmapseo.example");
    assert.equal(secureCookies(), true);
    assert.deepEqual(laxCookie(60), { path: "/", maxAge: 60, sameSite: "lax", secure: true });
    assert.deepEqual(laxCookie(60, { httpOnly: true }), { path: "/", maxAge: 60, sameSite: "lax", secure: true, httpOnly: true });
    environment("production", undefined);
    assert.equal(secureCookies(), true);
    environment("production", "http://localhost:3000");
    assert.equal(laxCookie(60).secure, false);
    environment("development", "https://openmapseo.example");
    assert.equal(laxCookie(60).secure, false);
  });

  it("writes the language cookie from the browser with Secure only on https", () => {
    assert.equal(localeCookie("es", true), "openmapseo-locale=es; Path=/; Max-Age=31536000; SameSite=Lax; Secure");
    assert.equal(localeCookie("pt-BR", false), "openmapseo-locale=pt-BR; Path=/; Max-Age=31536000; SameSite=Lax");
  });
});
