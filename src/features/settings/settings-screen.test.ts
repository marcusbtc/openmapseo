import "@/features/businesses/page-test/setup";

import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";
import type { PageModule } from "@/features/businesses/page-test/render";

const { db } = await import("@/platform/db/db");
const { signInAs } = await import("@/features/businesses/action-test/session-stub");
const { openPage } = await import("@/features/businesses/page-test/render");

const ADMIN = "owner@example.com";

before(async () => {
  process.env.OPENMAPSEO_ADMINS = ADMIN;
  const account = await db.account.create({ data: { name: "Bakery" } });
  signInAs({ id: "owner", name: "Ada", email: ADMIN, accountId: account.id });
});
after(() => removeTestDatabase());

async function warningsWith(appSecret: string): Promise<string[]> {
  process.env.APP_SECRET = appSecret;
  const page = (await import("@/app/app/settings/page")) as unknown as PageModule;
  const html = await openPage(page, "/app/settings", []);
  return [...html.matchAll(/<p class="oml-notice" data-tone="warn" role="status">([^<]*)<\/p>/g)].map((match) => match[1]!);
}

describe("the settings screen", () => {
  it("tells the admin that APP_SECRET is too short to be used, and how to set it right", async () => {
    const warnings = await warningsWith("fifteen-letters");
    assert.equal(warnings.length, 1);
    assert.match(warnings[0]!, /APP_SECRET .*dados\/\.segredo/);
  });

  it("warns about nothing when APP_SECRET is empty or long enough", async () => {
    assert.deepEqual(await warningsWith(""), []);
    assert.deepEqual(await warningsWith("s".repeat(40)), []);
  });
});
