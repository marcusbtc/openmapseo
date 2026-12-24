import assert from "node:assert/strict";
import { after, describe, it } from "node:test";
import { renderToStaticMarkup } from "react-dom/server";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

const { db } = await import("@/platform/db/db");
const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const save = await import("./save-research");
const { SaveToList } = save;

const TEXTS = { label: "List", newList: "New list: {name}", save: "Save {n}", saving: "Saving", saved: "Saved {n} to {name}", open: "Open", errors: { failed: "Failed" } };
const ITEMS = [{ keyword: "bakery near me", volume: 90, cpc: 1.4 }];

function options(html: string): Array<[string, boolean]> {
  return [...html.matchAll(/<option([^>]*)value="([^"]+)"([^>]*)>/g)].map((m) => [m[2]!, `${m[1]}${m[3]}`.includes("selected")]);
}

describe("saving researched keywords to a list", () => {
  after(async () => {
    await db.$disconnect();
    removeTestDatabase();
  });

  it("lists the open business first and marks its newest list", () => {
    const lists = [
      { id: "other-newest", name: "Dentist", profileId: "dentist" },
      { id: "loose", name: "Loose", profileId: null },
      { id: "own", name: "Bakery", profileId: "bakery" },
      { id: "own-older", name: "Bakery old", profileId: "bakery" },
    ];
    const html = renderToStaticMarkup(<SaveToList config={{ lists, profileId: "bakery", country: null, newName: "bakery · Asunción", texts: TEXTS }} items={ITEMS} />);
    assert.deepEqual(options(html), [
      ["own", true],
      ["own-older", false],
      ["other-newest", false],
      ["loose", false],
      ["new", false],
    ]);
  });

  it("marks a new list when the open business has none", () => {
    const lists = [{ id: "other-newest", name: "Dentist", profileId: "dentist" }];
    const html = renderToStaticMarkup(<SaveToList config={{ lists, profileId: "bakery", country: null, newName: "bakery · Asunción", texts: TEXTS }} items={ITEMS} />);
    assert.deepEqual(options(html), [
      ["other-newest", false],
      ["new", true],
    ]);
  });

  it("creates the new list linked to the open business", async () => {
    const ids = await twoBusinesses();
    const config = { lists: [], profileId: ids.second, country: null, newName: "bakery · Asunción", texts: TEXTS };
    const answer = await save.saveResearch("new", config, ITEMS);
    assert.equal(answer.ok, true);
    const rows = await db.keywordList.findMany({ where: { accountId: ids.accountId }, select: { name: true, profileId: true } });
    assert.deepEqual(rows, [{ name: "bakery · Asunción", profileId: ids.second }]);
  });
});
