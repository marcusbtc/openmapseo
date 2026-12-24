import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "waiting-reviews-"));
process.env.DATABASE_URL = `file:${path.join(directory, "home.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
globalThis.fetch = () => Promise.reject(new Error("The network is off in tests."));

const { db } = await import("@/platform/db/db");
const { waitingReviewsByProfile } = await import("./dashboard-data");

after(async () => {
  await db.$disconnect();
  rmSync(directory, { recursive: true, force: true });
});

async function account(name: string) {
  const { id: accountId } = await db.account.create({ data: { name } });
  const profile = async (location: string | null) => (await db.googleProfile.create({ data: { accountId, name: "Bakery", source: "manual", googleLocation: location } })).id;
  const review = (location: string, key: string, day: string, more: { googleReply?: string; state?: string } = {}) =>
    db.profileReview.create({ data: { accountId, location, reviewName: `${location}/reviews/${key}`, author: "Customer", stars: 5, text: "Good bread", state: "none", reviewedAt: new Date(day), syncedAt: new Date(), ...more } });
  return { accountId, profile, review };
}

describe("reviews that wait for a reply, by profile", () => {
  it("counts only the unanswered reviews of the place each profile is linked to", async () => {
    const mine = await account("Mine");
    const other = await account("Other");
    const [linked, answered, unlinked] = [await mine.profile("accounts/1/locations/1"), await mine.profile("accounts/1/locations/2"), await mine.profile(null)];
    await other.profile("accounts/1/locations/2");
    await mine.review("accounts/1/locations/1", "a", "2026-12-10");
    await mine.review("accounts/1/locations/1", "b", "2026-12-05");
    await mine.review("accounts/1/locations/1", "c", "2026-12-01", { googleReply: "Thank you" });
    await mine.review("accounts/1/locations/2", "d", "2026-12-01", { state: "published" });
    await other.review("accounts/1/locations/2", "e", "2026-12-01");
    const waiting = await waitingReviewsByProfile(mine.accountId);
    assert.deepEqual([...waiting], [[linked, { count: 2, oldest: new Date("2026-12-05") }]]);
    assert.equal(waiting.has(answered) || waiting.has(unlinked), false);
  });
});
