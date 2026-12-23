import { removeTestDatabase } from "@/features/businesses/action-test/setup";

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

const { db } = await import("@/platform/db/db");
const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { businessScreen } = await import("./business-screen");
const { saveChoice } = await import("./scoped-business");

after(removeTestDatabase);

const sentTo = (address: string) => (error: unknown) => (error as { digest?: string }).digest?.split(";")[2] === address;
const kind = (notice: unknown) => (notice as { type: { name: string } } | null)?.type.name ?? null;

describe("opening a screen of one business", () => {
  it("shows the business in the address", async () => {
    const { second } = await twoBusinesses();
    const screen = await businessScreen("/app/health", { business: second });
    assert.equal(screen.business?.id, second);
  });

  it("puts the business in an address that has none and keeps the rest of it", async () => {
    const { main, second, userId } = await twoBusinesses();
    await assert.rejects(businessScreen("/app/insights", { p: "90", tag: ["x", "y"] }), sentTo(`/app/insights?p=90&tag=x&tag=y&business=${main}`));
    await saveChoice(userId, second);
    await assert.rejects(businessScreen("/app/insights", {}), sentTo(`/app/insights?business=${second}`));
  });

  it("refuses a business of another account, one that is not assigned and a repeated one, without opening another", async () => {
    const { main, second, foreign } = await twoBusinesses("analista", "second");
    for (const business of [main, foreign, "", [second, second]]) {
      const screen = await businessScreen("/app/health", { business });
      assert.equal(screen.business, null);
      assert.equal(kind(screen.notice), "RefusedBusiness");
    }
  });

  it("sends a person whose saved business was taken away to one they can still see", async () => {
    const { main, second, userId } = await twoBusinesses("leitor", "second");
    await saveChoice(userId, main);
    await assert.rejects(businessScreen("/app/health", {}), sentTo(`/app/health?business=${second}`));
  });

  it("tells a person without assigned businesses, and lets an account without any show its own start", async () => {
    const { accountId, userId } = await twoBusinesses("analista", "second");
    await db.profileAccess.deleteMany({ where: { userId } });
    assert.equal(kind((await businessScreen("/app/health", {})).notice), "NoBusinessYet");
    await db.googleProfile.deleteMany({ where: { accountId } });
    assert.deepEqual(await businessScreen("/app/health", {}), { notice: null, business: null });
  });
});
