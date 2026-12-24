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
const { openedOrSent, openPage } = await import("@/features/businesses/page-test/render");
const { addBusinessRows } = await import("@/features/businesses/page-test/rows");
const { linkToGoogle } = await import("@/features/reviews/business-world");
const { saveChoice } = await import("./scoped-business");

const root = process.cwd();
const files = mkdtempSync(path.join(tmpdir(), "account-screens-"));
process.chdir(files);
process.env.APP_SECRET = "s".repeat(40);
after(async () => {
  process.chdir(root);
  rmSync(files, { recursive: true, force: true });
  await removeTestDatabase();
});

async function menuOf(accountId: string, visible: string[] | null = null) {
  const businesses = await db.googleProfile.findMany({ where: { accountId, ...(visible ? { id: { in: visible } } : {}) }, select: { id: true, name: true, city: true, favorite: true } });
  return businesses.map((b) => ({ id: b.id, name: b.name, city: b.city, primary: b.favorite }));
}

const open = async (load: Promise<unknown>, address: string, menu: Awaited<ReturnType<typeof menuOf>>, params?: Record<string, string>) => openPage((await load) as PageModule, address, menu, params);

describe("the protection of one business", () => {
  const PROTECTION = () => import("@/app/app/profile-protection/[profileId]/page");

  it("shows the picker with the business in the address and only its data", async () => {
    const world = await twoBusinesses();
    await linkToGoogle(world);
    await addBusinessRows(world.accountId, [world.main, world.second], world.userId);
    const html = await open(PROTECTION(), `/app/profile-protection/${world.second}`, await menuOf(world.accountId), { profileId: world.second });
    assert.match(html, new RegExp(`data-business-picker=""[\\s\\S]*<option value="${world.second}" selected="">`));
    assert.equal(html.replace(/<select[\s\S]*?<\/select>/g, "").includes(world.main), false);
  });

  it("keeps the picker when the business has no Google location, so another one can be opened", async () => {
    const world = await twoBusinesses();
    const html = await open(PROTECTION(), `/app/profile-protection/${world.second}`, await menuOf(world.accountId), { profileId: world.second });
    assert.match(html, /data-business-picker=""/);
  });
});

describe("a screen of the account that starts from a business", () => {
  const LEADS = () => import("@/app/app/leads/page");
  const PRE_ANALYSIS = () => import("@/app/app/pre-analysis/page");
  const PROPOSALS = () => import("@/app/app/prospect-proposals/page");
  const SCREENS = [
    ["/app/leads", LEADS],
    ["/app/pre-analysis", PRE_ANALYSIS],
    ["/app/prospect-proposals", PROPOSALS],
  ] as const;

  async function twoCities(...given: Parameters<typeof twoBusinesses>) {
    const world = await twoBusinesses(...given);
    await db.googleProfile.update({ where: { id: world.main }, data: { city: "Main city", placeId: "place-main" } });
    await db.googleProfile.update({ where: { id: world.second }, data: { city: "Second city", placeId: "place-second" } });
    return world;
  }

  const sent = async (load: Promise<unknown>, address: string, menu: Awaited<ReturnType<typeof menuOf>>) => openedOrSent((await load) as PageModule, address, menu);

  it("puts the chosen business in the address, so the menu and the screen name the same one", async () => {
    const world = await twoCities();
    const menu = await menuOf(world.accountId);
    for (const [address, page] of SCREENS) assert.equal(await sent(page(), address, menu), `sent to ${address}?business=${world.main}`);
    await saveChoice(world.userId, world.second);
    for (const [address, page] of SCREENS) assert.equal(await sent(page(), address, menu), `sent to ${address}?business=${world.second}`);
    assert.equal(await sent(LEADS(), "/app/leads?list=9&term=dentist", menu), `sent to /app/leads?list=9&term=dentist&business=${world.second}`);
  });

  it("follows the address and not the saved choice", async () => {
    const world = await twoCities();
    const menu = await menuOf(world.accountId);
    const leads = await open(LEADS(), `/app/leads?business=${world.second}`, menu);
    assert.match(leads, /value="Second city"/);
    assert.doesNotMatch(leads, /Main city/);
    const preAnalysis = await open(PRE_ANALYSIS(), `/app/pre-analysis?business=${world.second}`, menu);
    assert.match(preAnalysis, /value="place-second"/);
    assert.doesNotMatch(preAnalysis, /place-main|Main city/);
    const proposals = await open(PROPOSALS(), `/app/prospect-proposals?business=${world.second}`, menu);
    assert.equal([...proposals.matchAll(new RegExp(`<option value="profile:${world.second}" selected="">`, "g"))].length, 2);
    assert.doesNotMatch(proposals, new RegExp(`<option value="profile:${world.main}" selected`));
  });

  it("refuses a business the person may not see", async () => {
    const world = await twoCities("analista", "second");
    const menu = await menuOf(world.accountId, [world.second]);
    for (const [address, page] of SCREENS) assert.match(await open(page(), `${address}?business=${world.main}`, menu), /data-business="refused"/, address);
  });

  it("still opens for a person without any business", async () => {
    const world = await twoCities("leitor");
    for (const [address, page] of SCREENS) {
      const html = await open(page(), address, await menuOf(world.accountId, []));
      assert.match(html, /oml-page/, address);
      assert.doesNotMatch(html, /data-business=|Main city|place-main/, address);
    }
  });

  it("returns from a presentation to the business that was presented", async () => {
    const world = await twoCities();
    await addBusinessRows(world.accountId, [world.main, world.second], world.userId);
    const { loadDeck } = await import("@/features/present/store");
    const deck = await loadDeck(world.accountId, null, { kind: "profile", id: world.second }, "en");
    assert.equal(deck?.backHref, `/app/prospect-proposals?business=${world.second}`);
  });
});

describe("a person whose businesses do not include the main one", () => {
  it("can research categories", async () => {
    const world = await twoBusinesses("analista", "second");
    const html = await open(import("@/app/app/categories/page"), "/app/categories", await menuOf(world.accountId, [world.second]));
    assert.match(html, /cx-category/);
    assert.doesNotMatch(html, /client-out-of-scope/);
  });
});

describe("the report list", () => {
  it("opens each part missing from a report on the business of that report", async () => {
    const world = await twoBusinesses();
    const { buildReport } = await import("@/features/reports/monthly-store");
    const { previousPeriod } = await import("@/features/reports/report-period");
    await buildReport({ accountId: world.accountId, perfilId: world.second, periodo: previousPeriod(new Date()), language: "en" });
    const html = await open(import("@/app/app/reports/page"), `/app/reports?business=${world.main}`, await menuOf(world.accountId));
    for (const part of ["health", "grid", "insights", "reviews", "posts", "ai-overview"]) assert.ok(html.includes(`href="/app/${part}?business=${world.second}"`), part);
  });
});
