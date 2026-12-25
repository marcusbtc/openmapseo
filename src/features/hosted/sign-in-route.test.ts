import { allowOnly, callsTo, hosted, resetHosted, startHostedServer } from "@/platform/hosted/test-server";
import "@/features/businesses/action-test/setup";

import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { after, before, beforeEach, describe, it } from "node:test";

import { NextRequest } from "next/server";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";
import { hostedState } from "@/platform/hosted/state";

const { signInAs } = await import("@/features/businesses/action-test/session-stub");
const { readNotice } = await import("@/features/connections/connect-route");
const { db } = await import("@/platform/db/db");
const { loadHostedState } = await import("@/platform/hosted/account");
const { GET: connect } = await import("@/app/api/app/hosted/connect/route");
const { GET: callback } = await import("@/app/api/app/hosted/callback/route");

const ADMIN = { id: "owner", nome: "Ada", email: "owner@example.com", accountId: "account" };
const INSTALL = "http://localhost:3000";
const COOKIE = "app_hosted_sign_in";
const server = await startHostedServer();

type Asked = { base?: string; kept?: string; answer?: Record<string, string> };

function requestTo(route: "connect" | "callback", { base = INSTALL, kept, answer = {} }: Asked = {}): NextRequest {
  const address = new URL(`${base}/api/app/hosted/${route}`);
  address.search = new URLSearchParams(answer).toString();
  return new NextRequest(address, { headers: { host: address.host, ...(kept ? { cookie: `${COOKIE}=${kept}` } : {}) } });
}

async function started() {
  const response = await connect(requestTo("connect"));
  const asked = new URL(response.headers.get("location")!);
  return { asked, cookie: response.cookies.get(COOKIE)!, answer: { code: "code-1", state: asked.searchParams.get("state")!, iss: `${server.base}/api/auth` } };
}

function noticeOf(response: Response) {
  const address = new URL(response.headers.get("location")!);
  return { to: `${address.origin}${address.pathname}`, ...readNotice(address.searchParams.get("r") ?? undefined) };
}

before(() => {
  process.env.OPENMAPSEO_ADMINS = ADMIN.email;
});

beforeEach(async () => {
  process.env.BILLING = "off";
  process.env.APP_URL = INSTALL;
  allowOnly(server.base);
  resetHosted();
  signInAs(ADMIN);
  await db.config.deleteMany();
  await loadHostedState();
});

after(async () => {
  await server.stop();
  removeTestDatabase();
});

describe("the way to openmapseo.com and back", () => {
  it("keeps the secret of the sign-in in this browser and comes back connected to Settings", async () => {
    const { asked, cookie, answer } = await started();
    assert.equal(`${asked.origin}${asked.pathname}`, `${server.base}/oauth/authorize`);
    assert.equal(asked.searchParams.get("redirect_uri"), `${INSTALL}/api/app/hosted/callback`);
    assert.deepEqual([cookie.httpOnly, cookie.sameSite, cookie.path], [true, "lax", "/api/app/hosted"]);
    assert.equal(cookie.value.includes(answer.state), false);
    const back = await callback(requestTo("callback", { kept: cookie.value, answer }));
    assert.deepEqual(noticeOf(back), { to: `${INSTALL}/app/settings`, ok: true, message: "openmapseo.com connected: Bakery agency." });
    assert.deepEqual([hostedState().link, back.cookies.get(COOKIE)?.value], ["on", ""]);
    const verifier = String(callsTo("/oauth/token")[0]!.body.code_verifier);
    assert.equal(createHash("sha256").update(verifier).digest("base64url"), asked.searchParams.get("code_challenge"));
  });

  it("connects nothing for an answer that this browser did not ask for", async () => {
    const [first, second] = [await started(), await started()];
    for (const kept of [undefined, second.cookie.value, "not-a-cookie-of-this-install"]) {
      const notice = noticeOf(await callback(requestTo("callback", { kept, answer: first.answer })));
      assert.deepEqual([notice.ok, notice.message], [false, "The sign-in expired or came from another browser. Connect again."]);
    }
    assert.deepEqual([hostedState().link, callsTo("/oauth/token").length], ["off", 0]);
  });

  it("says that nothing was connected when the person cancelled there", async () => {
    const { cookie, answer } = await started();
    const back = await callback(requestTo("callback", { kept: cookie.value, answer: { state: answer.state, iss: answer.iss, error: "access_denied" } }));
    assert.deepEqual([noticeOf(back).message, hostedState().link], ["You cancelled the sign-in. Nothing was connected.", "off"]);
  });

  it("belongs to the administrator of the install", async () => {
    const { cookie, answer } = await started();
    hosted.seen = [];
    signInAs({ ...ADMIN, id: "member", email: "bia@example.com" });
    for (const response of [await connect(requestTo("connect")), await callback(requestTo("callback", { kept: cookie.value, answer }))]) {
      assert.equal(noticeOf(response).message, "Only the administrator of this install can change this.");
    }
    assert.deepEqual([hostedState().link, hosted.seen], ["off", []]);
  });

  it("starts at the public address of the install, where the answer comes back", async () => {
    const response = await connect(requestTo("connect", { base: "http://127.0.0.1:3000" }));
    assert.deepEqual([response.status, response.headers.get("location")], [307, `${INSTALL}/api/app/hosted/connect?oauth_base=1`]);
    assert.deepEqual(hosted.seen, []);
  });

  it("offers the pasted key to an address that openmapseo.com cannot come back to", async () => {
    process.env.APP_URL = "http://192.168.1.20:3000";
    const notice = noticeOf(await connect(requestTo("connect", { base: process.env.APP_URL })));
    assert.match(notice.message!, /Connect with an API key instead\.$/);
    assert.deepEqual(hosted.seen, []);
  });

  it("starts nothing on a server that sells its own credits, or while openmapseo.com is down", async () => {
    process.env.BILLING = "";
    assert.match(noticeOf(await connect(requestTo("connect"))).message!, /sells its own credits/);
    assert.deepEqual(hosted.seen, []);
    process.env.BILLING = "off";
    hosted.before = () => ({ status: 503, body: "down" });
    assert.match(noticeOf(await connect(requestTo("connect"))).message!, /did not answer/);
  });
});
