import "@/features/businesses/page-test/setup";

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

import { parseAdjustArgs } from "../../../scripts/adjust-credits.mjs";

const { db } = await import("@/platform/db/db");
const { openPage } = await import("@/features/businesses/page-test/render");
const { addCreditsCommand, OwnCredits } = await import("./own-credits");

const EMAIL = "ada@example.com";
const billing = process.env.BILLING;
let accountId = "";

before(async () => {
  process.env.BILLING = "";
  accountId = (await db.account.create({ data: { name: "Bakery" } })).id;
  await db.creditBalance.create({ data: { accountId, balance: 23 } });
});

after(() => {
  if (billing === undefined) delete process.env.BILLING;
  else process.env.BILLING = billing;
  removeTestDatabase();
});

const textOf = (html: string) => html.replace(/<!--.*?-->/g, "").replace(/<[^>]+>/g, " ").replace(/&quot;/g, '"').replace(/\s+/g, " ").trim();
const open = (who: { admin: boolean; history: boolean }) => openPage({ default: () => <OwnCredits accountId={accountId} email={EMAIL} {...who} /> }, "/app/purchase", []);

describe("the credits of an install", () => {
  it("shows an admin the balance, both forms of the command and how to stop counting", async () => {
    const html = await open({ admin: true, history: true });
    const text = textOf(html);
    assert.equal((html.match(/<h1[\s>]/g) ?? []).length, 1);
    assert.match(text, /23 credits/);
    assert.match(text, /Without Docker npm run credits:adjust -- --email "ada@example\.com" --credits 500 --reason top-up-/);
    assert.match(text, /With Docker docker compose exec sistema npm run credits:adjust -- --email "ada@example\.com"/);
    assert.match(text, /BILLING="off"/);
    assert.match(html, /href="\/app\/credits"/);
    assert.doesNotMatch(text, /the person who runs this install/);
  });

  it("tells everybody else who to ask, with no command and no history they cannot open", async () => {
    const html = await open({ admin: false, history: false });
    assert.match(textOf(html), /23 credits To get more credits, ask the person who runs this install\./);
    assert.doesNotMatch(html, /credits:adjust|BILLING|\/app\/credits/);
  });

  it("writes a command that the script accepts, with a new reason each day", () => {
    const command = addCreditsCommand(EMAIL, new Date("2027-01-05T12:00:00Z"));
    const [, args] = command.split(" -- ");
    assert.deepEqual(parseAdjustArgs(args!.replaceAll('"', "").split(" ")), { email: EMAIL, credits: 500, reason: "top-up-2027-01-05" });
    assert.notEqual(command, addCreditsCommand(EMAIL, new Date("2027-01-06T12:00:00Z")));
  });
});
