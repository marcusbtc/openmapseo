import "@/features/businesses/page-test/setup";

import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";
import type { PageModule } from "@/features/businesses/page-test/render";

const { db } = await import("@/platform/db/db");
const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { givenIn } = await import("@/features/businesses/page-test/given");
const { openPage } = await import("@/features/businesses/page-test/render");
const { linkToGoogle } = await import("@/features/reviews/business-world");
const { changeAccountSchedule } = await import("./scheduling/schedule");

const root = process.cwd();
const files = mkdtempSync(path.join(tmpdir(), "posts-screen-"));
process.chdir(files);
process.env.APP_SECRET = "s".repeat(40);
process.env.GEMINI_API_KEY = "key-of-this-test";
after(async () => {
  process.chdir(root);
  rmSync(files, { recursive: true, force: true });
  await removeTestDatabase();
});

async function calendarOf(business: "main" | "second") {
  const world = await twoBusinesses();
  await linkToGoogle(world);
  for (const id of [world.main, world.second]) {
    await db.googleProfile.update({ where: { id }, data: { city: `City of ${id}` } });
    const made = await changeAccountSchedule(world.accountId, { tipo: "criar", id: `post-${id}`, postType: "novidade", titulo: `Post of ${id}`, texto: "Fresh bread every Saturday at 7.", dia: "2027-03-10", cta: { tipo: "nenhum" }, profileId: id });
    assert.ok(made.ok);
    await db.postImage.create({ data: { accountId: world.accountId, profileId: id, url: `https://app.example.test/image-of-${id}.jpg`, recipe: "auto" } });
  }
  const page = (await import("@/app/app/posts/page")) as unknown as PageModule;
  const { given } = await givenIn(() => openPage(page, `/app/posts?business=${world[business]}&mes=2027-03`, []));
  const calendar = Object.fromEntries(given.filter((item) => item.to === "PostCalendar").map((item) => [item.prop, item.value])) as {
    businessId: string;
    initialSchedule: { posts: { titulo: string }[] };
    profiles: { id: string }[];
    imageAi: unknown;
  };
  return { world, calendar };
}

for (const business of ["main", "second"] as const) {
  describe(`the post calendar of the ${business} business`, () => {
    it("holds the posts, the first target and the pictures of that business", async () => {
      const { world, calendar } = await calendarOf(business);
      const id = world[business];
      const other = business === "main" ? world.second : world.main;
      assert.equal(calendar.businessId, id);
      assert.deepEqual(calendar.initialSchedule.posts.map((post) => post.titulo), [`Post of ${id}`]);
      assert.deepEqual(calendar.profiles.map((profile) => profile.id), [id, other]);
      const facts = JSON.stringify(calendar.imageAi);
      assert.ok(facts.includes(`image-of-${id}`), facts);
      assert.ok(!facts.includes(other), facts);
    });
  });
}
