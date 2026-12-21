import assert from "node:assert/strict";
import { readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { after, beforeEach, describe, it } from "node:test";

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

const errorOf = (response: Response) => new URL(response.headers.get("location") ?? "", TEST_BASE).searchParams.get("error");

beforeEach(() => {
  process.env.OPEN_SIGNUP = "1";
});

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

  it("emails a new person a confirmation, and creates the account only when they confirm it", async () => {
    const email = address();
    const asked = await askForLink(email, "10.0.0.2");
    assert.equal(asked.status, 200);
    const mail = mails().find((m) => m.to === email);
    assert.ok(mail);
    assert.equal(mail.subject, "Confirm your email to create your Open Map SEO account");
    assert.equal(await db.user.count({ where: { email } }), 0);
    assert.equal(await db.account.count({ where: { email } }), 0);
    const token = tokenIn(mail.text);
    const confirmed = await verify(token);
    assert.equal(new URL(confirmed.headers.get("location") ?? "", TEST_BASE).pathname, "/signed-in");
    assert.ok(sessionCookieOf(cookieHeader(confirmed)));
    const created = await db.user.findUniqueOrThrow({ where: { email } });
    assert.equal(created.name, email.split("@")[0]);
    assert.equal(created.role, "dono");
    assert.equal(created.emailConfirmed, true);
    assert.equal(await db.account.count({ where: { email } }), 1);
    assert.equal(errorOf(await verify(token)), "INVALID_TOKEN");
    assert.equal(await db.account.count({ where: { email } }), 1);
  });

  it("with sign-up closed, answers the same for an unknown address but sends nothing", async () => {
    process.env.OPEN_SIGNUP = "";
    const email = address();
    assert.equal((await askForLink(email, "10.0.0.4")).status, 200);
    assert.equal(mails().some((m) => m.to === email), false);
    assert.equal(await db.user.count({ where: { email } }), 0);
  });

  it("refuses the confirmation when sign-up closed after the link was sent", async () => {
    const email = address();
    await askForLink(email, "10.0.0.5");
    process.env.OPEN_SIGNUP = "";
    const refused = await verify(tokenIn(mails().find((m) => m.to === email)!.text));
    assert.equal(errorOf(refused), "signup_closed");
    assert.equal(sessionCookieOf(cookieHeader(refused)), "");
    assert.equal(await db.user.count({ where: { email } }), 0);
    assert.equal(await db.account.count({ where: { email } }), 0);
  });

  it("puts an invited person in the team that invited them, even with sign-up closed", async () => {
    process.env.OPEN_SIGNUP = "";
    const email = address();
    const host = await member(address());
    await db.teamInvite.create({ data: { accountId: host.accountId, email, role: "gerente", hash: `hash-${email}`, expiresAt: new Date(Date.now() + 60_000) } });
    await askForLink(email, "10.0.0.6");
    await verify(tokenIn(mails().find((m) => m.to === email)!.text));
    const joined = await db.user.findUniqueOrThrow({ where: { email } });
    assert.equal(joined.accountId, host.accountId);
    assert.equal(joined.role, "gerente");
    assert.equal(await db.account.count({ where: { email } }), 0);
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

  it("counts every alias of one mailbox together", async () => {
    const name = `ada${Date.now()}`;
    const aliases = [`${name}@gmail.com`, `${name}+1@gmail.com`, `a.${name.slice(1)}@gmail.com`, `${name}+2@googlemail.com`];
    const statuses: number[] = [];
    for (const [index, alias] of aliases.entries()) statuses.push((await askForLink(alias, `10.0.3.${index}`)).status);
    assert.deepEqual(statuses, [200, 200, 200, 429]);
  });

  it("stops one network after forty links in a day and one mailbox after ten", async (context) => {
    context.mock.timers.enable({ apis: ["Date"], now: Date.now() });
    const quarters = async (times: number, ask: (index: number) => Promise<Response>) => {
      const statuses: number[] = [];
      for (let index = 0; index < times; index += 1) {
        statuses.push((await ask(index)).status);
        context.mock.timers.tick(6 * 60_000);
      }
      return statuses;
    };
    const network = await quarters(41, () => askForLink(address(), "10.0.4.1"));
    assert.deepEqual([network.filter((status) => status === 200).length, network.at(-1)], [40, 429]);
    const email = address();
    const mailbox = await quarters(11, (index) => askForLink(email, `10.0.5.${index}`));
    assert.deepEqual([mailbox.filter((status) => status === 200).length, mailbox.at(-1)], [10, 429]);
  });

  it("stops confirmations to new people after one hundred in an hour, while existing people still get their link", async (context) => {
    context.mock.timers.enable({ apis: ["Date"], now: Date.now() + 2 * 24 * 60 * 60_000 });
    const statuses: number[] = [];
    for (let index = 0; index < 101; index += 1) statuses.push((await askForLink(address(), `10.1.0.${index}`)).status);
    assert.deepEqual([statuses.filter((status) => status === 200).length, statuses.at(-1)], [100, 429]);
    const email = address();
    await member(email);
    assert.equal((await askForLink(email, "10.1.1.1")).status, 200);
    assert.ok(mails().some((m) => m.to === email));
  });
});
