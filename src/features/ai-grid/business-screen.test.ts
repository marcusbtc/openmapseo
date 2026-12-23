import "@/features/businesses/page-test/setup";

import assert from "node:assert/strict";
import { after, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";
import type { TwoBusinesses } from "@/features/businesses/action-test/fixtures";
import type { PageModule } from "@/features/businesses/page-test/render";

const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { openedOrSent } = await import("@/features/businesses/page-test/render");
const { addAiGridRun } = await import("@/features/ai-overview/business-world");
const page = (await import("@/app/app/ai-overview/grid/page")) as unknown as PageModule;

after(removeTestDatabase);

const ADDRESS = "/app/ai-overview/grid";

const opened = ({ main, second }: TwoBusinesses, address: string) =>
  openedOrSent(page, address, [
    { id: main, name: "Main bakery", city: null, primary: true },
    { id: second, name: "Second bakery", city: null, primary: false },
  ]);

describe("a link to one AI grid", () => {
  it("opens the business of the grid, whatever business the link says", async () => {
    const world = await twoBusinesses();
    await addAiGridRun(world.accountId, world.main);
    const run = await addAiGridRun(world.accountId, world.second);
    const right = `${ADDRESS}?run=${run}&business=${world.second}`;
    assert.equal(await opened(world, `${ADDRESS}?run=${run}`), `sent to ${right}`);
    assert.equal(await opened(world, `${ADDRESS}?run=${run}&business=${world.main}`), `sent to ${right}`);
    const html = await opened(world, right);
    assert.match(html, new RegExp(`Grid prompt of ${world.second}`));
    assert.doesNotMatch(html, new RegExp(`Grid prompt of ${world.main}`));
  });

  it("says the grid was not found instead of opening another one", async () => {
    const other = await twoBusinesses();
    const foreignRun = await addAiGridRun(other.accountId, other.main);
    const member = await twoBusinesses("leitor", "second");
    const hidden = await addAiGridRun(member.accountId, member.main);
    await addAiGridRun(member.accountId, member.second);
    for (const run of [foreignRun, hidden, "a-grid-that-does-not-exist"]) {
      const html = await opened(member, `${ADDRESS}?run=${run}&business=${member.second}`);
      assert.match(html, /data-business="missing"/);
      assert.doesNotMatch(html, /Grid prompt of/);
    }
  });
});
