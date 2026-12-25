import "@/platform/hosted/test-role";
import "@/features/businesses/page-test/setup";

import assert from "node:assert/strict";
import { after, before, beforeEach, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";
import type { PageModule } from "@/features/businesses/page-test/render";
import type { HostedConnection } from "@/platform/hosted/connection";
import { NO_READING, type HostedReading, type HostedService } from "@/platform/hosted/state";

const { db } = await import("@/platform/db/db");
const { signInAs } = await import("@/features/businesses/action-test/session-stub");
const { openPage } = await import("@/features/businesses/page-test/render");
const { ACCOUNT, forgetConnection, saveConnection, saveServices, writeRow } = await import("@/platform/hosted/connection");
const { loadHostedState } = await import("@/platform/hosted/account");
const { readHostedView } = await import("./view");
const { HostedNotice } = await import("./shell-notice");

const ADMIN = "owner@example.com";
const HOSTED = "https://openmapseo.com";
const TOKEN = "omsat_secret-of-this-install";
const ALL: readonly HostedService[] = ["data", "text", "image"];
const READING: HostedReading = { ...NO_READING, account: { name: "Bakery agency", email: "ada@example.com", active: true, buyUrl: `${HOSTED}/app/purchase` }, balance: 120, rates: { saude: { credits: 3, units: 1 } } };

let account = "";

before(async () => {
  process.env.OPENMAPSEO_ADMINS = ADMIN;
  account = (await db.account.create({ data: { name: "Bakery" } })).id;
  await db.user.create({ data: { id: "owner", accountId: account, name: "Ada", email: ADMIN, passwordHash: "x", role: "dono" } });
});

beforeEach(async () => {
  process.env.BILLING = "off";
  process.env.APP_URL = "http://localhost:3000";
  signInAs({ id: "owner", nome: "Ada", email: ADMIN, accountId: account });
  await forgetConnection();
  await loadHostedState();
});

after(() => removeTestDatabase());

type Connected = { services?: readonly HostedService[]; reading?: Partial<HostedReading>; stored?: Partial<HostedConnection> };

async function connected({ services = ALL, reading = {}, stored = {} }: Connected = {}): Promise<void> {
  await saveConnection({ base: HOSTED, kind: "oauth", token: TOKEN, refreshToken: "omsrt_secret-of-this-install", clientId: "client-1", expiresAt: Date.now() + 3_600_000, ended: false, renewingAt: null, ...stored });
  await saveServices(services);
  await writeRow(ACCOUNT, { ...READING, readAt: Date.now(), ...reading });
  await loadHostedState();
}

async function open(address: string): Promise<string> {
  const screen = new URL(address, "https://example.com").pathname.slice("/app/".length);
  return openPage((await import(`@/app/app/${screen}/page`)) as unknown as PageModule, address, []);
}

const textOf = (html: string) => html.replace(/<!--.*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/&#x27;/g, "'").replace(/\s+/g, " ").trim();
const partOf = (html: string, start: string, end: string) => html.slice(html.indexOf(start)).split(end)[0]!;
const cardOf = (html: string) => partOf(html, '<section class="oml-card" aria-labelledby="hs-title"', "<dialog");
const choicesOf = (html: string) => Object.fromEntries([...html.matchAll(/<input[^>]*name="service"[^>]*>/g)].map(([tag]) => [/value="(\w+)"/.exec(tag)![1], tag.includes('checked=""')]));
const dialogOf = (html: string, id = "set-hosted") => partOf(html, `<dialog id="${id}"`, "</dialog>");

describe("the openmapseo.com account in Settings", () => {
  it("offers to connect, and says that the own keys stay in use", async () => {
    const html = await open("/app/settings");
    assert.match(textOf(cardOf(html)), /^openmapseo\.com account Connect Use the map data and the AI of openmapseo\.com .* Your own keys stay in use/);
    assert.match(dialogOf(html), /<a class="oml-btn" href="\/api\/app\/hosted\/connect">Sign in to openmapseo\.com<\/a>/);
    assert.match(dialogOf(html), new RegExp(`href="${HOSTED}/app/connections\\?tab=api"`));
  });

  it("offers only the pasted key to an install that openmapseo.com cannot send anybody back to", async () => {
    process.env.APP_URL = "http://192.168.1.20:3000";
    const dialog = dialogOf(await open("/app/settings"));
    assert.equal(dialog.includes("/api/app/hosted/connect"), false);
    assert.match(textOf(dialog), /connect it with an API key\. .* only the permission “Own install”/);
  });

  it("is a choice beside the own keys where data and AI are turned on", async () => {
    const html = await open("/app/settings");
    for (const [id, own] of [["set-service-data", "With your own DataForSEO account"], ["set-service-ai", "With your own AI key"]] as const) {
      const dialog = textOf(dialogOf(html, id));
      assert.ok(dialog.indexOf("With your openmapseo.com account") < dialog.indexOf(own), dialog);
      assert.match(dialog, /Connect account/);
    }
  });

  it("shows the account, its credits, where to buy and what runs on it", async () => {
    await connected({ services: ["data", "image"] });
    const html = await open("/app/settings");
    assert.match(textOf(cardOf(html)), /Change Account Bakery agency ada@example\.com Credits 120 credits Buy credits Runs on it Map and search data, AI images/);
    assert.match(cardOf(html), new RegExp(`href="${HOSTED}/app/purchase" target="_blank" rel="noreferrer"`));
    assert.deepEqual(choicesOf(dialogOf(html)), { data: true, text: false, image: true });
    assert.equal(html.includes(TOKEN) || html.includes("omsrt_"), false);
  });

  it("says when the account has no credits, and when it never bought any", async () => {
    await connected({ reading: { balance: 0 } });
    assert.match(textOf(cardOf(await open("/app/settings"))), /no credits left/);
    await connected({ reading: { balance: 0, account: { ...READING.account!, active: false } } });
    assert.match(textOf(cardOf(await open("/app/settings"))), /has not bought credits yet/);
  });

  it("asks to connect again after the access was ended there", async () => {
    await connected({ stored: { ended: true } });
    const html = await open("/app/settings");
    assert.match(textOf(cardOf(html)), /Connect again openmapseo\.com ended this connection\. What runs on it is stopped/);
    assert.match(dialogOf(html), /href="\/api\/app\/hosted\/connect"/);
    assert.match(textOf(dialogOf(html)), /Disconnect$/);
  });

  it("shows the last numbers with their time while openmapseo.com refuses to answer, or keeps the page waiting", async () => {
    const offline = globalThis.fetch;
    for (const answer of [offline, () => new Promise<Response>(() => undefined)]) {
      globalThis.fetch = answer;
      await connected({ reading: { readAt: Date.UTC(2026, 0, 2, 10, 0) } });
      assert.match(textOf(cardOf(await open("/app/settings"))), /120 credits .* did not answer just now\. These numbers are from Jan 2, 2026, 10:00/);
    }
    globalThis.fetch = offline;
  });

  it("says nothing about the time of numbers that it just read", async () => {
    await connected();
    assert.equal(textOf(cardOf(await open("/app/settings"))).includes("did not answer"), false);
  });

  it("says why it is not there on a server that sells its own credits, and is absent on openmapseo.com", async () => {
    process.env.BILLING = "";
    const html = await open("/app/settings");
    assert.match(textOf(cardOf(html)), /^openmapseo\.com account This install charges credits of its own/);
    assert.equal(html.includes('<dialog id="set-hosted"') || html.includes("With your openmapseo.com account"), false);
    assert.equal(await readHostedView(true), null);
  });
});

describe("the credits of an install", () => {
  it("are the credits of the connected account, bought on openmapseo.com", async () => {
    await connected();
    const html = await open("/app/purchase");
    assert.match(textOf(html), /Credits This install spends the credits of an openmapseo\.com account 120 credits Bakery agency · ada@example\.com Buy credits on openmapseo\.com/);
    assert.match(html, new RegExp(`<a class="oml-btn" href="${HOSTED}/app/purchase" target="_blank"`));
  });

  it("are bought by the administrator, so another person is sent to them", async () => {
    await connected();
    signInAs({ id: "member", nome: "Bia", email: "bia@example.com", accountId: account });
    const html = await open("/app/purchase");
    assert.match(textOf(html), /120 credits Ask the administrator of this install to buy credits/);
    assert.equal(html.includes("ada@example.com"), false);
  });

  it("move on openmapseo.com, so the list of movements links to the one there", async () => {
    await connected();
    const html = await open("/app/credits");
    assert.match(textOf(html), /spends the credits of an account there\. This list has only the credits of this install\. See each movement there/);
    assert.match(html, new RegExp(`href="${HOSTED}/app/credits" target="_blank"`));
  });

  it("do not exist while every service has its own key", async () => {
    await connected({ services: [] });
    for (const address of ["/app/purchase", "/app/credits"]) {
      const html = await open(address);
      assert.match(textOf(html), /does not charge for reads/);
      assert.equal(html.includes(HOSTED), false);
    }
  });
});

describe("the bar at the top of the app", () => {
  const bar = async () => {
    const { default: Layout } = await import("@/app/app/layout");
    return partOf(await openPage({ default: () => Layout({ children: null }) }, "/app", []), '<div class="cx-topbar-right">', "</header>");
  };

  it("shows the credits of the connected account, and opens where to buy them", async () => {
    await connected({ services: ["text"] });
    const html = await bar();
    assert.match(textOf(html), /120 credits$/);
    assert.match(html, /href="\/app\/purchase"/);
  });

  it("shows no balance while nothing runs on it", async () => {
    await connected({ services: [] });
    const html = await bar();
    assert.match(textOf(html), /unlimited reads$/);
    assert.equal(html.includes("/app/purchase"), false);
  });
});

describe("the notice of the app about openmapseo.com", () => {
  const notice = async (admin: boolean) => textOf(await openPage({ default: async () => HostedNotice({ state: await loadHostedState(), admin }) }, "/app", []));

  it("tells everybody that the connection ended, and who can connect it again", async () => {
    await connected({ stored: { ended: true } });
    assert.match(await notice(true), /ended the connection of this install\. .* Connect again$/);
    assert.match(await notice(false), /Ask the administrator of this install to connect it again\.$/);
  });

  it("explains the last read that did not run, or that ran without being used", async () => {
    await connected({ reading: { problem: { kind: "price", at: Date.now() } } });
    assert.match(await notice(true), /changed a price, so the last read did not run and cost nothing/);
    await connected({ reading: { problem: { kind: "kept", at: Date.now(), credits: 1 } } });
    assert.match(await notice(true), /could not use it\. 1 credit was spent\.$/);
  });

  it("goes away with time, and never shows for a service that is not in use", async () => {
    await connected({ reading: { problem: { kind: "down", at: Date.now() - 3_600_000 } } });
    assert.equal(await notice(true), "");
    await connected({ services: [], reading: { problem: { kind: "down", at: Date.now() } } });
    assert.equal(await notice(true), "");
    await connected({ services: [], stored: { ended: true } });
    assert.equal(await notice(true), "");
  });
});
