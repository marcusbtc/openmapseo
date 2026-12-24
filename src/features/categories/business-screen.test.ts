import "@/features/businesses/page-test/setup";

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";
import type { TwoBusinesses } from "@/features/businesses/action-test/fixtures";
import type { PageModule } from "@/features/businesses/page-test/render";

process.env.APP_SECRET = "s".repeat(40);
const GOOGLE = "http://127.0.0.1:3997/v1";
process.env.GOOGLE_BUSINESS_INFO_API_URL = GOOGLE;

const { db } = await import("@/platform/db/db");
const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { openPage } = await import("@/features/businesses/page-test/render");
const { linkToGoogle } = await import("@/features/reviews/business-world");
const { targetKey } = await import("@/features/engines/prices");
const { readTarget } = await import("@/features/extension/target");
const { latestGridByKeyword } = await import("./readings");
const page = (await import("@/app/app/profile/page")) as unknown as PageModule;

const offline = globalThis.fetch;
after(() => {
  globalThis.fetch = offline;
  removeTestDatabase();
});

const CENTER = { latitude: -25.2867125, longitude: -57.3333205 };
const NAMES: Record<string, string> = { bakery: "Bakery", cake_shop: "Cake shop" };

function googleAnswers(primary: string, additional: string[] = []): void {
  const category = (id: string) => ({ name: `categories/gcid:${id}`, displayName: NAMES[id] });
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    if (!url.href.startsWith(GOOGLE)) throw new Error("The network is off in tests.");
    if (url.pathname.endsWith("/categories:batchGet")) return Response.json({ categories: url.searchParams.getAll("names").map((name) => category(name.replace("categories/gcid:", ""))) });
    return Response.json({ categories: { primaryCategory: category(primary), additionalCategories: additional.map(category) } });
  }) as typeof fetch;
}

type Rival = { name: string; category: string | null; ranks: Array<number | null> };

function addGrid(accountId: string, profileId: string, keyword: string, readAt: string, rivals: Rival[], own = 9, source = "real") {
  const points = Array.from({ length: 9 }, (_, i) => ({ row: Math.floor(i / 3), column: i % 3, ...CENTER, rank: own }));
  return db.gridReading.create({
    data: {
      accountId,
      profileId,
      reference: `${keyword}-${readAt}-${profileId}`,
      keyword,
      size: 3,
      source,
      ...CENTER,
      pointsJson: JSON.stringify(points),
      competitorsJson: JSON.stringify(rivals.map((r) => ({ key: r.name, rating: null, reviews: null, ...r }))),
      average: 9,
      nearAverage: 9,
      inTop3: 0,
      inTop20: 9,
      total: 9,
      readAt: new Date(readAt),
    },
    select: { id: true },
  });
}

const LEADER: Rival = { name: "Corner cakes", category: "Cake shop", ranks: Array(9).fill(1) };

async function opened({ main, second }: TwoBusinesses, business = main): Promise<string> {
  const html = await openPage(page, `/app/profile?business=${business}`, [
    { id: main, name: "Main bakery", city: null, primary: true },
    { id: second, name: "Second bakery", city: null, primary: false },
  ]);
  return html.replace(/<!-- -->/g, "");
}

const suggestion = (html: string) => /data-categories-add=""/.test(html);

describe("the categories in the profile", () => {
  it("compares with the top 3 of the grid and offers the missing category", async () => {
    const world = await twoBusinesses();
    await linkToGoogle(world);
    googleAnswers("bakery");
    const { id } = await addGrid(world.accountId, world.main, "bread", "2026-12-20T12:00:00Z", [LEADER]);
    const html = await opened(world);
    assert.match(html, /id="categories"/);
    assert.match(html, /pc-chip--main">Bakery</);
    assert.match(html, /You are not in the top 3 at any of the 9 pins\./);
    assert.match(html, /Corner cakes is there at 9 and uses <b>Cake shop<\/b>, which your profile does not have\./);
    assert.match(html, /aria-label="Add Cake shop"/);
    assert.ok(html.includes(`leitura=${id}`));
    assert.match(html, /See their additional categories too · \d+ credits?/);
  });

  it("does not offer a category that the profile already has", async () => {
    const world = await twoBusinesses();
    await linkToGoogle(world);
    googleAnswers("bakery", ["cake_shop"]);
    await addGrid(world.accountId, world.main, "bread", "2026-12-20T12:00:00Z", [LEADER]);
    const html = await opened(world);
    assert.match(html, /which your profile already has/);
    assert.equal(suggestion(html), false);
  });

  it("shows the saved categories, and says so, when Google does not answer", async () => {
    const world = await twoBusinesses();
    await linkToGoogle(world);
    globalThis.fetch = offline;
    await db.googleProfile.update({ where: { id: world.main }, data: { category: "Bakery" } });
    await addGrid(world.accountId, world.main, "bread", "2026-12-20T12:00:00Z", [LEADER]);
    const html = await opened(world);
    assert.match(html, /Google did not return the categories just now/);
    assert.match(html, /pc-chip--main">Bakery</);
    assert.match(html, /Its category could not be compared with yours/);
    assert.equal(suggestion(html), false);
  });

  it("does not call a category missing when the connection is broken and the additional ones were never read", async () => {
    const world = await twoBusinesses();
    await linkToGoogle(world);
    await db.connectedAccount.updateMany({ where: { accountId: world.accountId }, data: { validatedAt: null } });
    await db.googleProfile.update({ where: { id: world.main }, data: { category: "Bakery" } });
    await addGrid(world.accountId, world.main, "bread", "2026-12-20T12:00:00Z", [LEADER, { name: "Old bakery", category: "Bakery", ranks: Array(9).fill(2) }]);
    const html = await opened(world);
    assert.match(html, /Not read from Google yet/);
    assert.match(html, /Google did not return the categories just now/);
    assert.match(html, /Its category could not be compared with yours/);
    assert.doesNotMatch(html, /which your profile does not have|data-categories-edit/);
  });

  it("only shows the comparison to a person who cannot edit", async () => {
    const world = await twoBusinesses("leitor", "second");
    await linkToGoogle(world);
    googleAnswers("bakery");
    await addGrid(world.accountId, world.second, "bread", "2026-12-20T12:00:00Z", [LEADER]);
    const html = await opened(world, world.second);
    assert.match(html, /which your profile does not have/);
    assert.equal(suggestion(html), false);
    assert.doesNotMatch(html, /data-categories-edit|See their additional categories/);
  });

  it("offers a first grid with its price, or names what is missing to a reader", async () => {
    const world = await twoBusinesses();
    assert.match(await opened(world), /Run the 9-pin grid · \d+ credits/);
    const reader = await twoBusinesses("leitor", "second");
    const html = await opened(reader, reader.second);
    assert.match(html, /after someone on the team runs one/);
    assert.doesNotMatch(html, /Run the 9-pin grid/);
  });

  it("does not mix two businesses", async () => {
    const world = await twoBusinesses();
    await linkToGoogle(world);
    googleAnswers("bakery");
    await addGrid(world.accountId, world.main, "bread of the main one", "2026-12-20T12:00:00Z", [LEADER]);
    const html = await opened(world, world.second);
    assert.doesNotMatch(html, /bread of the main one|Corner cakes/);
    assert.match(html, /This business has no grid yet/);
  });

  it("shows the paid analysis of the same keyword and place without asking for it again", async () => {
    const world = await twoBusinesses();
    await linkToGoogle(world);
    googleAnswers("bakery");
    await addGrid(world.accountId, world.main, "bread", "2026-12-20T12:00:00Z", [LEADER]);
    const target = readTarget({ mode: "keyword", q: "bread", lat: CENTER.latitude.toFixed(7), lng: CENTER.longitude.toFixed(7) });
    assert.ok(target);
    await db.engineAnalysis.create({
      data: {
        accountId: world.accountId,
        engine: "categorias-palavra",
        targetKey: targetKey("categorias-palavra", target),
        targetJson: "{}",
        key: "paid-1",
        credits: 1,
        status: "pronta",
        resultJson: JSON.stringify({ tipo: "categorias-palavra", total: 10, counts: [{ categoria: "Cake shop", principal: 3, adicional: 2, total: 5 }, { categoria: "Cafe", principal: 0, adicional: 1, total: 1 }] }),
      },
    });
    const html = await opened(world);
    const others = html.slice(html.indexOf('data-categories="others"'));
    assert.match(others, /The first 10 businesses on Maps for this keyword/);
    assert.match(others, /5 of 10/);
    assert.equal(others.match(/data-categories-add=""/g)?.length, 1);
    assert.doesNotMatch(html, /See their additional categories/);
  });
});

describe("the grids used in the comparison", () => {
  it("takes the latest real reading of each keyword", async () => {
    const { accountId, main, second } = await twoBusinesses();
    await addGrid(accountId, main, "Bread", "2026-12-01T12:00:00Z", []);
    const latest = await addGrid(accountId, main, "bread ", "2026-12-10T12:00:00Z", []);
    const cakes = await addGrid(accountId, main, "cakes", "2026-12-05T12:00:00Z", []);
    await addGrid(accountId, main, "example", "2026-12-20T12:00:00Z", [], 9, "demo");
    await addGrid(accountId, second, "other business", "2026-12-21T12:00:00Z", []);
    assert.deepEqual((await latestGridByKeyword(accountId, main)).map((r) => r.id), [latest.id, cakes.id]);
  });

  it("stops at six keywords", async () => {
    const { accountId, main } = await twoBusinesses();
    for (let i = 1; i <= 8; i += 1) await addGrid(accountId, main, `keyword ${i}`, `2026-12-0${i}T12:00:00Z`, []);
    assert.deepEqual((await latestGridByKeyword(accountId, main)).map((r) => r.palavra), [8, 7, 6, 5, 4, 3].map((i) => `keyword ${i}`));
  });
});
