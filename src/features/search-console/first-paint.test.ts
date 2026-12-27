import "@/features/businesses/page-test/setup";

import assert from "node:assert/strict";
import { after, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { giveSites } = await import("@/features/businesses/page-test/sites");
const { linkToGoogle } = await import("@/features/reviews/business-world");
const { default: SearchConsolePage } = await import("@/app/app/search-console/page");

after(() => removeTestDatabase());

it("the Search Console screen opens while Google has not answered", { timeout: 20_000 }, async () => {
  const world = await twoBusinesses();
  await linkToGoogle(world);
  await giveSites(world);
  globalThis.fetch = () => new Promise(() => undefined);
  const opened = await Promise.race([SearchConsolePage({ searchParams: Promise.resolve({ business: world.main }) }).then(() => "opened"), new Promise((resolve) => setTimeout(resolve, 5_000, "waiting for Google"))]);
  assert.equal(opened, "opened");
});
