import assert from "node:assert/strict";
import { readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { after, describe, it } from "node:test";

import { cookieHeader, prepareDatabase, sessionCookieOf, setTestEnvironment, stubNextRequest, TEST_BASE } from "@/platform/auth/test-support";

stubNextRequest();
setTestEnvironment();
const { directory, root } = prepareDatabase("email-link-flow-");
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { authHandler } = await import("@/features/mcp-auth/endpoints");

const outbox = path.join(directory, "dados", "outbox");
const mails = () => {
  try {
    return readdirSync(outbox).sort().map((file) => JSON.parse(readFileSync(path.join(outbox, file), "utf8")) as { to: string; subject: string; text: string });
  } catch {
    return [];
  }
};

let counter = 0;
const address = () => `email-link-${++counter}-${Date.now()}@example.com`;

async function member(email: string) {
  const account = await db.account.create({ data: { name: "Bakery" } });
  return db.user.create({ data: { accountId: account.id, name: "Ada", email, role: "dono" } });
}

function askForLink(email: string, ip: string, locale = "en") {
  return authHandler(
    new Request(`${TEST_BASE}/api/auth/sign-in/magic-link`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: TEST_BASE, "x-real-ip": ip },
      body: JSON.stringify({ email, callbackURL: "/signed-in", errorCallbackURL: "/login?via=email", metadata: { locale } }),
    }),
  );
}

function tokenIn(text: string): string {
  const link = /https?:\/\/\S+\/login\/link\?token=(\S+)/.exec(text);
  assert.ok(link, `no sign-in link in: ${text}`);
  return link[1]!;
}

const verify = (token: string) => authHandler(new Request(`${TEST_BASE}/api/auth/magic-link/verify?token=${token}&callbackURL=%2Fsigned-in&errorCallbackURL=%2Flogin%3Fvia%3Demail`));

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

describe("Continue with email", () => {
  it("emails an existing person a link to the confirm page in their language, and the link signs them in once", async () => {
    const email = address();
    const person = await member(email);
    const asked = await askForLink(email.toUpperCase(), "10.0.0.1", "es");
    assert.equal(asked.status, 200);
    const mail = mails().find((m) => m.to === email);
    assert.ok(mail);
    assert.equal(mail.subject, "Tu enlace de acceso a Open Map SEO");
    const token = tokenIn(mail.text);
    const first = await verify(token);
    assert.equal(first.status, 302);
    assert.equal(new URL(first.headers.get("location") ?? "", TEST_BASE).pathname, "/signed-in");
    assert.ok(sessionCookieOf(cookieHeader(first)));
    assert.equal(await db.authSession.count({ where: { userId: person.id } }), 1);
    const again = await verify(token);
    const landing = new URL(again.headers.get("location") ?? "", TEST_BASE);
    assert.equal(landing.pathname, "/login");
    assert.equal(landing.searchParams.get("via"), "email");
    assert.equal(landing.searchParams.get("error"), "INVALID_TOKEN");
    assert.equal(sessionCookieOf(cookieHeader(again)), "");
  });

  it("answers the same for an unknown address but sends nothing and creates no user", async () => {
    const email = address();
    const before = mails().length;
    const asked = await askForLink(email, "10.0.0.2");
    assert.equal(asked.status, 200);
    assert.equal(mails().length, before);
    assert.equal(await db.user.count({ where: { email } }), 0);
  });

  it("stores only a hash of the token, so a database read cannot sign anyone in", async () => {
    const email = address();
    await member(email);
    await askForLink(email, "10.0.0.3");
    const token = tokenIn(mails().find((m) => m.to === email)!.text);
    const rows = await db.authVerification.findMany({ select: { identifier: true, value: true } });
    assert.ok(rows.length > 0);
    assert.ok(rows.every((row) => !row.identifier.includes(token) && !row.value.includes(token)));
  });

  it("stops after three links per address in fifteen minutes", async () => {
    const email = address();
    await member(email);
    for (const ip of ["10.0.1.1", "10.0.1.2", "10.0.1.3"]) assert.equal((await askForLink(email, ip)).status, 200);
    const fourth = await askForLink(email, "10.0.1.4");
    assert.equal(fourth.status, 429);
    assert.equal(((await fourth.json()) as { code?: string }).code, "email_link_busy");
    assert.equal(mails().filter((m) => m.to === email).length, 3);
  });

  it("stops after ten links from one network in fifteen minutes", async () => {
    const statuses: number[] = [];
    for (let i = 0; i < 11; i += 1) statuses.push((await askForLink(address(), "10.0.2.1")).status);
    assert.deepEqual(statuses.slice(0, 10), Array(10).fill(200));
    assert.equal(statuses[10], 429);
  });
});
