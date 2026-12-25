import "@/features/businesses/action-test/setup";

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { db } = await import("@/platform/db/db");
const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { readDomainBoard, readDomainState } = await import("./store");

after(() => removeTestDatabase());

const HOUR_MS = 3_600_000;

async function analyses(site: string, domains: string[]) {
  const { accountId, main, second } = await twoBusinesses();
  await db.googleProfile.update({ where: { id: main }, data: { site } });
  for (const [hour, domain] of domains.entries()) await db.domainAnalysis.create({ data: { accountId, profileId: main, reference: `${main}-${hour}`, domain, country: "BR", doneAt: new Date(Date.UTC(2026, 11, 1) + hour * HOUR_MS) } });
  return { accountId, main, second };
}

describe("domain board", () => {
  it("opens on the site of the business, even when a competitor was analyzed later", async () => {
    const { accountId, main } = await analyses("https://www.bakery.example", ["bakery.example", "rival.example"]);
    const board = await readDomainBoard(accountId, null, main);
    assert.equal(board.state.current?.domain, "bakery.example");
    assert.equal(board.own, "bakery.example");
    assert.deepEqual(board.compared.map((site) => site.domain), ["bakery.example", "rival.example"]);
    assert.equal((await readDomainBoard(accountId, "rival.example", main)).state.current?.domain, "rival.example");
    assert.equal((await readDomainState(accountId, null, main)).current?.domain, "rival.example");
  });

  it("opens on the latest analysis when the site of the business has none", async () => {
    const { accountId, main } = await analyses("https://bakery.example", ["first.example", "rival.example"]);
    assert.equal((await readDomainBoard(accountId, null, main)).state.current?.domain, "rival.example");
  });

  it("does not take a social network page as the site of the business", async () => {
    const { accountId, main } = await analyses("https://instagram.com/bakery", ["instagram.com", "rival.example"]);
    const board = await readDomainBoard(accountId, null, main);
    assert.equal(board.own, null);
    assert.equal(board.state.current?.domain, "rival.example");
  });

  it("keeps your site and the open one among the six compared, and leaves out another business", async () => {
    const { accountId, main, second } = await analyses("https://bakery.example", ["bakery.example", "open.example", ...Array.from({ length: 8 }, (_, index) => `rival${index}.example`)]);
    const domains = (await readDomainBoard(accountId, "open.example", main)).compared.map((site) => site.domain);
    assert.equal(domains.length, 6);
    assert.ok(domains.includes("bakery.example") && domains.includes("open.example"));
    assert.deepEqual((await readDomainBoard(accountId, null, second)).compared, []);
  });
});
