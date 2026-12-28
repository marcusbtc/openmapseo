import "@/features/businesses/page-test/setup";

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";
import type { PageModule } from "@/features/businesses/page-test/render";
import type { TeamRole } from "@/platform/auth/roles";

const { db } = await import("@/platform/db/db");
const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { openPage } = await import("@/features/businesses/page-test/render");
const { linkToGoogle, reviewId, savedReview, saveReviews } = await import("./business-world");
const { errorBesideGap, googleGap } = await import("./connect-google");
const page = (await import("@/app/app/reviews/page")) as unknown as PageModule;

after(removeTestDatabase);

type State = "connected" | "dropped" | "disconnected" | "notLinked";

async function reviewsScreen(state: State, { reviews = false, error = "", role = "dono" as TeamRole } = {}): Promise<string> {
  const world = await twoBusinesses(role, "second");
  const business = role === "dono" ? world.main : world.second;
  if (state !== "disconnected") await linkToGoogle(world);
  if (state === "dropped") await db.connectedAccount.updateMany({ where: { accountId: world.accountId }, data: { validatedAt: null } });
  if (state === "notLinked") await db.googleProfile.update({ where: { id: business }, data: { googleLocation: null } });
  if (reviews) saveReviews(world.accountId, [savedReview(state === "dropped" ? reviewId(business, "one") : "kept-review", "Carla")]);
  return openPage(page, `/app/reviews?business=${business}${error ? `&erro=${error}` : ""}`, [], {}, role);
}

const count = (html: string, pattern: RegExp) => [...html.matchAll(new RegExp(pattern, "g"))].length;

describe("Reviews without a working Google connection", () => {
  for (const state of ["dropped", "disconnected", "notLinked"] as const) {
    for (const reviews of [false, true]) {
      it(`says it once, with one button: ${state}, ${reviews ? "with" : "without"} reviews`, async () => {
        const html = await reviewsScreen(state, { reviews, error: state === "dropped" ? "g_token" : "sem_google" });
        assert.equal(count(html, /data-google-gap="/), 1);
        assert.match(html, new RegExp(`data-google-gap="${state}"`));
        assert.equal(count(html, />(?:Connect Google|Open connections)</), 1);
        assert.doesNotMatch(html, /role="alert"|Fetch your reviews from Google/);
        assert.equal(/Carla liked the bread/.test(html), reviews);
      });
    }
  }

  it("tells an analyst whom to ask, with no link to Connections", async () => {
    const html = await reviewsScreen("dropped", { role: "analista" });
    assert.equal(count(html, /data-ask-manager=""/), 1);
    assert.doesNotMatch(html, /href="\/(?:api\/app\/connect|app\/connections)/);
  });

  it("says nothing about the connection when it works", async () => {
    const html = await reviewsScreen("connected");
    assert.doesNotMatch(html, /data-google-gap/);
    assert.match(html, /Fetch your reviews from Google/);
  });

  it("keeps an error that the notice does not say", () => {
    assert.equal(errorBesideGap("errors.g_token", "notLinked"), "errors.g_token");
    assert.equal(errorBesideGap("errors.g_token", "disconnected"), null);
    assert.equal(googleGap({ type: "conectado", local: "x" }, "locations/1"), null);
    assert.equal(errorBesideGap("errors.g_token", "dropped"), null);
    assert.equal(errorBesideGap("errors.g_token", null), "errors.g_token");
    assert.equal(errorBesideGap("errors.g_indisponivel", "dropped"), "errors.g_indisponivel");
  });
});
