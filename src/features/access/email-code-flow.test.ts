import assert from "node:assert/strict";
import { createHash } from "node:crypto";
import { readdirSync, readFileSync, rmSync } from "node:fs";
import path from "node:path";
import { after, beforeEach, describe, it, type TestContext } from "node:test";

import { cookieHeader, prepareDatabase, sessionCookieOf, setTestEnvironment, stubNextRequest, TEST_BASE } from "@/platform/auth/test-support";
import { INVITE_COOKIE } from "@/platform/auth/cookies";
import { RESEND_ENDPOINT } from "@/platform/email-transport";

import { EMAIL_CODE_CHECK_ENDPOINT, EMAIL_CODE_SECONDS, EMAIL_CODE_SEND_ENDPOINT } from "@/platform/auth/email-sign-in";

stubNextRequest();
setTestEnvironment();
const { directory, root } = prepareDatabase("email-code-flow-");
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { authHandler } = await import("@/features/mcp-auth/endpoints");

type Mail = { to: string; subject: string; text: string; html: string };
type Answer = { status: number; code: string | null; session: string };

const outbox = path.join(directory, "dados", "outbox");

function mailsTo(email: string): Mail[] {
  try {
    return readdirSync(outbox)
      .sort()
      .map((file) => JSON.parse(readFileSync(path.join(outbox, file), "utf8")) as Mail)
      .filter((mail) => mail.to === email);
  } catch {
    return [];
  }
}

let counter = 0;
const address = () => `email-code-${++counter}-${Date.now()}@example.com`;
const freshIp = () => `10.9.${Math.floor(++counter / 250)}.${counter % 250}`;

async function member(email = address()) {
  const account = await db.account.create({ data: { name: "Bakery" } });
  return db.user.create({ data: { accountId: account.id, name: "Ada", email, role: "dono" } });
}

async function post(endpoint: string, body: unknown, ip: string, headers: Record<string, string> = {}): Promise<Answer> {
  const response = await authHandler(
    new Request(`${TEST_BASE}${endpoint}`, {
      method: "POST",
      headers: { "content-type": "application/json", origin: TEST_BASE, "x-real-ip": ip, ...headers },
      body: typeof body === "string" ? body : JSON.stringify(body),
    }),
  );
  const answer = (await response.json().catch(() => null)) as { code?: string } | null;
  return { status: response.status, code: answer?.code ?? null, session: sessionCookieOf(cookieHeader(response)) };
}

const askForCode = (email: string, ip = freshIp(), locale = "en") => post(EMAIL_CODE_SEND_ENDPOINT, { email, locale }, ip);
const check = (email: string, otp: string, ip = freshIp(), headers: Record<string, string> = {}) => post(EMAIL_CODE_CHECK_ENDPOINT, { email, otp }, ip, headers);

function codeIn(mail: Mail | undefined): string {
  const code = /^\d{6}$/m.exec(mail?.text ?? "")?.[0];
  assert.ok(code, `no code in: ${mail?.text}`);
  return code;
}

const latestCode = (email: string) => codeIn(mailsTo(email).at(-1));

async function waitForMail(email: string): Promise<void> {
  while (mailsTo(email).length === 0) await new Promise((resolve) => setTimeout(resolve, 5));
}

function wrongCodes(right: string, amount: number): string[] {
  return Array.from({ length: amount }, (_, index) => String((Number(right) + index + 1) % 1_000_000).padStart(6, "0"));
}

const sessionsOf = (email: string) => db.authSession.count({ where: { user: { email } } });

function fakeResend(context: TestContext, answer: () => Promise<Response>): string[] {
  const asked: string[] = [];
  process.env.RESEND_API_KEY = "re_test";
  context.after(() => delete process.env.RESEND_API_KEY);
  context.mock.method(globalThis, "fetch", async (input: string | URL | Request, init?: RequestInit) => {
    assert.equal(String(input), RESEND_ENDPOINT);
    asked.push((JSON.parse(String(init?.body)) as { to: string[] }).to[0]!);
    return answer();
  });
  return asked;
}

beforeEach(() => {
  process.env.OPEN_SIGNUP = "1";
});

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

describe("signing in with an emailed code", () => {
  it("emails an existing person a six-digit code in their language, and the code signs them in once", async () => {
    const { email, id } = await member();
    assert.equal((await askForCode(` ${email.toUpperCase()} `, freshIp(), "es")).status, 200);
    const [mail] = mailsTo(email);
    assert.equal(mail?.subject, "Tu código de acceso a Open Map SEO");
    const code = codeIn(mail);
    assert.ok(mail?.html.includes(`>${code}</p>`));
    assert.ok(!/https?:\/\//.test(mail?.text ?? ""));
    const first = await check(email, code);
    assert.equal(first.status, 200);
    assert.ok(first.session);
    assert.equal(await db.authSession.count({ where: { userId: id } }), 1);
    const again = await check(email, code);
    assert.deepEqual(again, { status: 400, code: "INVALID_OTP", session: "" });
    assert.equal(await sessionsOf(email), 1);
  });

  it("creates the account of a new person only when they enter the code", async () => {
    const email = address();
    await askForCode(email);
    const [mail] = mailsTo(email);
    assert.equal(mail?.subject, "Confirm your email to create your Open Map SEO account");
    assert.equal(await db.user.count({ where: { email } }), 0);
    assert.equal(await db.account.count({ where: { email } }), 0);
    assert.ok((await check(email, codeIn(mail))).session);
    const created = await db.user.findUniqueOrThrow({ where: { email } });
    assert.deepEqual([created.name, created.role, created.emailConfirmed], [email.split("@")[0], "dono", true]);
    assert.equal(await db.account.count({ where: { email } }), 1);
  });

  it("puts an invited person in the team that invited them, even with sign-up closed", async () => {
    process.env.OPEN_SIGNUP = "";
    const email = address();
    const host = await member();
    await db.teamInvite.create({ data: { accountId: host.accountId, email, role: "gerente", hash: `hash-${email}`, expiresAt: new Date(Date.now() + 60_000) } });
    await askForCode(email);
    await waitForMail(email);
    await check(email, latestCode(email));
    const joined = await db.user.findUniqueOrThrow({ where: { email } });
    assert.deepEqual([joined.accountId, joined.role], [host.accountId, "gerente"]);
    assert.equal(await db.account.count({ where: { email } }), 0);
  });

  it("puts a person with two invitations in the team of the link they opened", async () => {
    const email = address();
    const [opened, other] = [await member(), await member()];
    const token = `token-of-${email}`;
    const invite = (accountId: string, hash: string, minutes: number) => db.teamInvite.create({ data: { accountId, email, role: "analista", hash, expiresAt: new Date(Date.now() + minutes * 60_000) } });
    await invite(opened.accountId, createHash("sha256").update(token).digest("hex"), 1);
    await invite(other.accountId, `hash-${email}`, 60);
    await askForCode(email);
    await check(email, latestCode(email), freshIp(), { cookie: `${INVITE_COOKIE}=${encodeURIComponent(token)}` });
    const joined = await db.user.findUniqueOrThrow({ where: { email } });
    assert.deepEqual([joined.accountId, joined.role], [opened.accountId, "analista"]);
    assert.equal(await db.teamInvite.count({ where: { email, acceptedAt: null } }), 1);
  });

  it("keeps the invitation closed to the code of another email", async () => {
    const [invited, stranger] = [address(), address()];
    const host = await member();
    const token = `token-of-${invited}`;
    await db.teamInvite.create({ data: { accountId: host.accountId, email: invited, role: "gerente", hash: createHash("sha256").update(token).digest("hex"), expiresAt: new Date(Date.now() + 60_000) } });
    await askForCode(stranger);
    await check(stranger, latestCode(stranger), freshIp(), { cookie: `${INVITE_COOKIE}=${encodeURIComponent(token)}` });
    assert.notEqual((await db.user.findUniqueOrThrow({ where: { email: stranger } })).accountId, host.accountId);
    assert.equal(await db.user.count({ where: { accountId: host.accountId } }), 1);
    assert.equal(await db.teamInvite.count({ where: { email: invited, acceptedAt: null } }), 1);
  });

  it("refuses the code of a new person when sign-up closed after it was sent", async () => {
    const email = address();
    await askForCode(email);
    process.env.OPEN_SIGNUP = "";
    assert.deepEqual(await check(email, latestCode(email)), { status: 403, code: "signup_closed", session: "" });
    assert.equal(await db.user.count({ where: { email } }), 0);
    assert.equal(await db.account.count({ where: { email } }), 0);
  });

  it("stops accepting a code after ten minutes", async (context) => {
    const { email } = await member();
    context.mock.timers.enable({ apis: ["Date"], now: Date.now() });
    await askForCode(email);
    const code = latestCode(email);
    context.mock.timers.tick(EMAIL_CODE_SECONDS * 1000 + 1000);
    assert.deepEqual(await check(email, code), { status: 400, code: "OTP_EXPIRED", session: "" });
  });

  it("accepts only the newest code", async () => {
    const { email } = await member();
    await askForCode(email);
    const older = latestCode(email);
    await askForCode(email);
    const newer = latestCode(email);
    if (older !== newer) assert.equal((await check(email, older)).code, "INVALID_OTP");
    assert.ok((await check(email, newer)).session);
  });

  it("stores neither the code nor a hash that anyone could reverse without the server secret", async () => {
    const { email } = await member();
    await askForCode(email);
    const code = latestCode(email);
    const row = await db.authVerification.findFirstOrThrow({ where: { identifier: { contains: email } } });
    const plainHash = createHash("sha256").update(code).digest();
    for (const readable of [code, plainHash.toString("hex"), plainHash.toString("base64url")]) assert.ok(!row.value.includes(readable));
  });

  it("tells the person when the provider refused the email, so they do not wait for it", async (context) => {
    const asked = fakeResend(context, async () => new Response("domain not verified", { status: 403 }));
    context.mock.method(console, "error", () => {});
    const { email } = await member();
    assert.equal((await askForCode(email)).status, 500);
    assert.deepEqual(asked, [email]);
  });

  it("creates no code on a production server that has no email provider", async (context) => {
    const mode = process.env.NODE_ENV;
    context.after(() => Object.assign(process.env, { NODE_ENV: mode }));
    const { email } = await member();
    const before = await db.authVerification.count();
    Object.assign(process.env, { NODE_ENV: "production" });
    const answer = await askForCode(email);
    assert.deepEqual({ status: answer.status, code: answer.code }, { status: 503, code: "email_unavailable" });
    assert.equal(await db.authVerification.count(), before);
    assert.deepEqual(mailsTo(email), []);
  });
});

describe("guessing a code", () => {
  it("allows three wrong tries, and then not even the right code works", async () => {
    const { email } = await member();
    await askForCode(email);
    const code = latestCode(email);
    for (const guess of wrongCodes(code, 3)) assert.equal((await check(email, guess)).code, "INVALID_OTP");
    assert.deepEqual(await check(email, code), { status: 403, code: "TOO_MANY_ATTEMPTS", session: "" });
    assert.equal(await sessionsOf(email), 0);
  });

  it("does not let parallel guesses beat the three tries", async () => {
    for (let round = 0; round < 5; round += 1) {
      const { email } = await member();
      await askForCode(email);
      const code = latestCode(email);
      const [first, second, ...parallel] = wrongCodes(code, 8);
      await check(email, first!);
      await check(email, second!);
      const guesses = await Promise.all([...parallel, code].map((guess) => check(email, guess)));
      assert.ok(guesses.every((guess) => guess.status !== 429));
      assert.deepEqual([guesses.filter((guess) => guess.session).length, await sessionsOf(email)], [0, 0], "one try was left and a later guess was still compared with the code");
      assert.equal((await check(email, code)).session, "");
    }
  });

  it("opens one session when the right code arrives several times at once", async () => {
    const { email } = await member();
    await askForCode(email);
    const code = latestCode(email);
    const answers = await Promise.all(Array.from({ length: 8 }, () => check(email, code)));
    assert.equal(answers.filter((answer) => answer.session).length, 1);
    assert.equal(await sessionsOf(email), 1);
  });

  it("keeps the code and its used tries when a new code is refused by the send limit", async () => {
    const { email } = await member();
    for (let sent = 0; sent < 3; sent += 1) await askForCode(email);
    const code = latestCode(email);
    const [first, second, third] = wrongCodes(code, 3);
    await check(email, first!);
    await check(email, second!);
    assert.equal((await askForCode(email)).status, 429);
    await check(email, third!);
    assert.equal((await check(email, code)).code, "TOO_MANY_ATTEMPTS");
  });

  it("stops one address after ten tries in fifteen minutes, across codes and networks", async () => {
    const { email } = await member();
    const answers: Answer[] = [];
    for (let sent = 0; sent < 3; sent += 1) {
      await askForCode(email);
      for (const guess of wrongCodes(latestCode(email), 3)) answers.push(await check(email, guess));
    }
    answers.push(await check(email, "000000"), await check(email, "000000"));
    assert.deepEqual([answers.findIndex((answer) => answer.status === 429), answers.at(-1)?.code], [10, "email_code_busy"]);
  });

  it("stops one network after twenty tries in fifteen minutes and sixty in a day, across addresses", async (context) => {
    context.mock.timers.enable({ apis: ["Date"], now: Date.now() });
    const tries = async (amount: number) => {
      const statuses: number[] = [];
      for (let index = 0; index < amount; index += 1) statuses.push((await check(address(), "123456", "10.0.6.1")).status);
      return statuses.filter((status) => status !== 429).length;
    };
    const allowed: number[] = [];
    for (let quarter = 0; quarter < 4; quarter += 1) {
      allowed.push(await tries(21));
      context.mock.timers.tick(16 * 60_000);
    }
    assert.deepEqual(allowed, [20, 20, 20, 0]);
  });

  it("counts a whole IPv6 network as one", async () => {
    const statuses: number[] = [];
    for (let host = 1; host <= 21; host += 1) statuses.push((await check(address(), "123456", `2001:db8:0:7::${host.toString(16)}`)).status);
    assert.equal(statuses.indexOf(429), 20);
    assert.equal((await check(address(), "123456", "2001:db8:0:8::1")).code, "INVALID_OTP");
  });

  it("refuses anything but an email and six digits, without using up a try", async () => {
    const { email } = await member();
    await askForCode(email);
    const code = latestCode(email);
    for (const body of [{ email, otp: "12345" }, { email, otp: "12345a" }, { email, otp: code, name: "Eve" }, { email, otp: code, image: "https://evil.example/x.png" }, { email }]) {
      assert.deepEqual(await post(EMAIL_CODE_CHECK_ENDPOINT, body, "10.0.7.1"), { status: 400, code: "VALIDATION_ERROR", session: "" });
    }
    assert.ok((await check(email, code)).session);
  });

  it("does not accept a form posted from another site", async () => {
    const { email } = await member();
    await askForCode(email);
    const form = new URLSearchParams({ email, otp: latestCode(email) }).toString();
    const forged = await post(EMAIL_CODE_CHECK_ENDPOINT, form, freshIp(), { "content-type": "application/x-www-form-urlencoded", origin: "https://evil.example", "sec-fetch-site": "cross-site", "sec-fetch-mode": "navigate" });
    assert.deepEqual([forged.status, forged.session], [415, ""]);
  });

  it("offers no other way to ask for, read or check a code", async () => {
    const { email } = await member();
    const closed = [
      "email-otp/send-verification-otp",
      "email-otp/create-verification-otp",
      "email-otp/get-verification-otp",
      "email-otp/check-verification-otp",
      "email-otp/verify-email",
      "email-otp/request-email-change",
      "email-otp/change-email",
      "email-otp/request-password-reset",
      "email-otp/reset-password",
      "forget-password/email-otp",
      "sign-in/magic-link",
    ];
    for (const endpoint of closed) assert.equal((await post(`/api/auth/${endpoint}`, { email, type: "sign-in", otp: "123456" }, freshIp())).status, 404, endpoint);
    assert.equal(await db.authVerification.count({ where: { identifier: { contains: email } } }), 0);
  });
});

describe("with sign-up closed", () => {
  it("answers an unknown address like a known one, from the send to the last try, and emails nothing", async () => {
    process.env.OPEN_SIGNUP = "";
    const known = (await member()).email;
    const unknown = address();
    const conversation = async (email: string) => {
      const answers = [await askForCode(email)];
      for (let index = 0; index < 5; index += 1) answers.push(await check(email, index % 2 ? "000001" : "000002"));
      return answers;
    };
    assert.deepEqual(await conversation(unknown), await conversation(known));
    await waitForMail(known);
    assert.deepEqual([mailsTo(unknown).length, mailsTo(known).length], [0, 1]);
    assert.equal(await db.user.count({ where: { email: unknown } }), 0);
  });

  it("answers before the provider does, and does not show that the email failed", async (context) => {
    process.env.OPEN_SIGNUP = "";
    let refuse: (reason: Error) => void = () => {};
    const asked = fakeResend(context, () => new Promise((_, reject) => (refuse = reject)));
    const logged = context.mock.method(console, "error", () => {});
    const { email } = await member();
    assert.equal((await askForCode(email)).status, 200);
    while (asked.length === 0) await new Promise((resolve) => setImmediate(resolve));
    refuse(new Error("provider down"));
    await new Promise((resolve) => setImmediate(resolve));
    assert.deepEqual(logged.mock.calls.at(-1)?.arguments, ["[access] a sign-in code email was not delivered:", "provider down"]);
  });
});

describe("limits on asking for codes", () => {
  it("stops after three codes per address in fifteen minutes", async () => {
    const { email } = await member();
    for (let sent = 0; sent < 3; sent += 1) assert.equal((await askForCode(email)).status, 200);
    assert.deepEqual(await askForCode(email), { status: 429, code: "email_code_busy", session: "" });
    assert.equal(mailsTo(email).length, 3);
  });

  it("stops after ten codes from one network in fifteen minutes", async () => {
    const statuses: number[] = [];
    for (let index = 0; index < 11; index += 1) statuses.push((await askForCode(address(), "10.0.2.1")).status);
    assert.equal(statuses.indexOf(429), 10);
  });

  it("counts every alias of one mailbox together", async () => {
    const name = `ada${Date.now()}`;
    const statuses: number[] = [];
    for (const alias of [`${name}@gmail.com`, `${name}+1@gmail.com`, `a.${name.slice(1)}@gmail.com`, `${name}+2@googlemail.com`]) statuses.push((await askForCode(alias)).status);
    assert.deepEqual(statuses, [200, 200, 200, 429]);
  });

  it("refuses an address that hides another one, so it cannot get past the limit of that mailbox", async () => {
    for (const hidden of ["x<victim@example.com>", '"x" <victim@example.com>', "victim@example.com,other@example.com", "victim@example.com\nbcc:other@example.com"]) {
      assert.deepEqual(await askForCode(hidden), { status: 400, code: "VALIDATION_ERROR", session: "" }, hidden);
    }
    assert.equal(mailsTo("victim@example.com").length, 0);
  });

  it("stops one network after forty codes in a day and one mailbox after ten", async (context) => {
    context.mock.timers.enable({ apis: ["Date"], now: Date.now() });
    const spread = async (times: number, ask: () => Promise<Answer>) => {
      const statuses: number[] = [];
      for (let index = 0; index < times; index += 1) {
        statuses.push((await ask()).status);
        context.mock.timers.tick(6 * 60_000);
      }
      return [statuses.filter((status) => status === 200).length, statuses.at(-1)];
    };
    assert.deepEqual(await spread(41, () => askForCode(address(), "10.0.4.1")), [40, 429]);
    const { email } = await member();
    assert.deepEqual(await spread(11, () => askForCode(email)), [10, 429]);
  });

  it("stops codes to new people after one hundred in an hour, while existing people still get theirs", async (context) => {
    context.mock.timers.enable({ apis: ["Date"], now: Date.now() + 2 * 24 * 60 * 60_000 });
    const statuses: number[] = [];
    for (let index = 0; index < 101; index += 1) statuses.push((await askForCode(address())).status);
    assert.equal(statuses.indexOf(429), 100);
    const { email } = await member();
    assert.equal((await askForCode(email)).status, 200);
    assert.equal(mailsTo(email).length, 1);
  });
});
