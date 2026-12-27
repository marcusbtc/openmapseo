import "@/features/businesses/page-test/setup";

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";
import type { TwoBusinesses } from "@/features/businesses/action-test/fixtures";
import type { PageModule } from "@/features/businesses/page-test/render";

const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { openedOrSent } = await import("@/features/businesses/page-test/render");
const { gridsOfBoth } = await import("./business-world");
const { readGridState } = await import("./store");
const page = (await import("@/app/app/grid/page")) as unknown as PageModule;

after(removeTestDatabase);

const opened = ({ main, second }: TwoBusinesses, address: string) =>
  openedOrSent(page, address, [
    { id: main, name: "Main bakery", city: null, primary: true },
    { id: second, name: "Second bakery", city: null, primary: false },
  ]);

describe("a link to one scan", () => {
  it("opens the business of the scan, whatever business the link says", async () => {
    const world = await twoBusinesses();
    const grids = await gridsOfBoth(world);
    const right = `/app/grid?leitura=${grids.second.older}&business=${world.second}`;
    assert.equal(await opened(world, `/app/grid?leitura=${grids.second.older}`), `sent to ${right}`);
    assert.equal(await opened(world, `/app/grid?leitura=${grids.second.older}&business=${world.main}`), `sent to ${right}`);
    assert.match(await opened(world, right), new RegExp(`older scan of ${world.second}`));
  });

  it("says the scan was not found instead of opening another one", async () => {
    const other = await gridsOfBoth(await twoBusinesses());
    const world = await twoBusinesses("leitor", "second");
    const grids = await gridsOfBoth(world);
    for (const id of ["a-scan-that-does-not-exist", other.second.latest, grids.main.latest]) {
      const html = await opened(world, `/app/grid?leitura=${id}&business=${world.second}`);
      assert.match(html, /data-business="missing"/);
      assert.doesNotMatch(html, /scan of/);
    }
  });
});

describe("the grid state", () => {
  it("is empty without a business, even when the account has one", async () => {
    const world = await twoBusinesses();
    await gridsOfBoth(world);
    const state = await readGridState(world.accountId, null, null);
    assert.equal(state.profile, null);
    assert.equal(state.reading, null);
    assert.deepEqual(state.previous, []);
  });
});
