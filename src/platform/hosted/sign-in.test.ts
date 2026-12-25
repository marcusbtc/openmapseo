import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { beforeEach, describe, it } from "node:test";

import { connectedInstall, connection, HOSTED_BASE } from "./test-install";
import { callsTo, hosted } from "./test-server";

const { finishSignIn, isPendingSignIn, mayReturnTo, revokeAccess, SIGN_IN_MS, startSignIn } = await import("./sign-in");

const RETURN_TO = "https://seo.example.com/api/app/hosted/callback";

async function start() {
  const started = await startSignIn("Bakery SEO (seo.example.com)", RETURN_TO);
  assert.ok(started);
  return { pending: started.pending, asked: new URL(started.url).searchParams, url: started.url };
}

const answerOf = (state: string, change: Record<string, string> = {}) => new URLSearchParams({ code: "code-1", state, iss: `${HOSTED_BASE}/api/auth`, ...change });

beforeEach(() => connectedInstall());

describe("signing in with an account of openmapseo.com", () => {
  it("registers the install and asks only for the permission to use the providers", async () => {
    const { pending, asked, url } = await start();
    const [registered] = callsTo("/oauth/register");
    assert.deepEqual([registered!.body.client_name, registered!.body.redirect_uris, registered!.body.scope], ["Bakery SEO (seo.example.com)", [RETURN_TO], "install offline_access"]);
    assert.ok(url.startsWith(`${HOSTED_BASE}/oauth/authorize?`));
    assert.deepEqual([asked.get("scope"), asked.get("state"), asked.get("code_challenge_method"), asked.get("redirect_uri")], ["install offline_access", pending.state, "S256", RETURN_TO]);
    assert.equal(asked.get("code_challenge"), createHash("sha256").update(pending.verifier).digest("base64url"));
    assert.equal(url.includes(pending.verifier), false);
  });

  it("changes the code for tokens with the verifier that only this browser session has", async () => {
    const { pending } = await start();
    const signedIn = await finishSignIn(pending, answerOf(pending.state));
    assert.ok(signedIn.ok);
    assert.deepEqual([signedIn.connection.token, signedIn.connection.refreshToken, signedIn.connection.clientId], [hosted.token, hosted.refreshToken, "client-1"]);
    const { body } = callsTo("/oauth/token")[0]!;
    assert.deepEqual([body.code, body.code_verifier, body.redirect_uri, body.grant_type], ["code-1", pending.verifier, RETURN_TO, "authorization_code"]);
  });

  it("does not use an answer that belongs to another request, another service or another time", async () => {
    const { pending } = await start();
    const cases = [
      [null, answerOf(pending.state), "expired"],
      [pending, answerOf("another-state"), "expired"],
      [pending, answerOf(pending.state, { iss: "https://elsewhere.example" }), "refused"],
      [pending, answerOf(pending.state, { iss: `${HOSTED_BASE}.example` }), "refused"],
      [pending, answerOf(pending.state, { code: "" }), "expired"],
    ] as const;
    for (const [kept, query, failure] of cases) assert.deepEqual(await finishSignIn(kept, query), { ok: false, failure });
    assert.equal(callsTo("/oauth/token").length, 0);
    assert.deepEqual([isPendingSignIn(pending), isPendingSignIn(pending, pending.createdAt + SIGN_IN_MS + 1), isPendingSignIn({ ...pending, base: "https://elsewhere.example" }), isPendingSignIn({})], [true, false, false, false]);
  });

  it("tells a person who cancelled from a refusal", async () => {
    const { pending } = await start();
    assert.deepEqual(await finishSignIn(pending, answerOf(pending.state, { error: "access_denied" })), { ok: false, failure: "cancelled" });
    assert.deepEqual(await finishSignIn(pending, answerOf(pending.state, { error: "invalid_scope" })), { ok: false, failure: "refused" });
  });

  it("keeps no connection without the permission, and none when the service is down", async () => {
    const { pending } = await start();
    hosted.scope = "read offline_access";
    assert.deepEqual(await finishSignIn(pending, answerOf(pending.state)), { ok: false, failure: "refused" });
    hosted.before = () => ({ status: 503, body: "down" });
    assert.deepEqual(await finishSignIn(pending, answerOf(pending.state)), { ok: false, failure: "down" });
    assert.equal(await startSignIn("Bakery SEO", RETURN_TO), null);
  });

  it("returns only to an https address or to this machine", () => {
    assert.deepEqual([RETURN_TO, "http://localhost:3000/api/app/hosted/callback", "http://127.0.0.1:3000/x", "http://192.168.0.10:3000/x"].map(mayReturnTo), [true, true, true, false]);
  });
});

describe("ending the access", () => {
  it("revokes the refresh token of a sign-in, and has nothing to revoke for a pasted key", async () => {
    await revokeAccess(connection());
    const { body } = callsTo("/oauth/revoke")[0]!;
    assert.deepEqual([body.token, body.client_id], [hosted.refreshToken, "client-1"]);
    await revokeAccess(connection({ kind: "key", token: hosted.key, refreshToken: null, clientId: null }));
    assert.equal(callsTo("/oauth/revoke").length, 1);
  });
});
