import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "limited-member-"));
process.env.DATABASE_URL = `file:${path.join(directory, "member.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });

const { db } = await import("@/platform/db/db");
const { crawlStatus } = await import("@/features/site-crawl/store");
const { primaryPlaceId } = await import("@/features/pre-analysis/store");

describe("a member limited to one business that is not the main one", () => {
  const ids = { account: "", main: "", own: "", crawlMain: "", crawlOwn: "" };

  before(async () => {
    const account = await db.account.create({ data: { name: "Agency" } });
    ids.account = account.id;
    const add = (name: string, placeId: string, favorite = false) => db.googleProfile.create({ data: { accountId: account.id, name, source: "busca", placeId, favorite } });
    ids.main = (await add("Main bakery", "place-main", true)).id;
    ids.own = (await add("Own bakery", "place-own")).id;
    const crawl = (profileId: string) => db.siteCrawl.create({ data: { accountId: account.id, profileId, site: "https://bakery.example", maxPages: 10, pages: 4 } });
    ids.crawlMain = (await crawl(ids.main)).id;
    ids.crawlOwn = (await crawl(ids.own)).id;
  });

  after(async () => {
    await db.$disconnect();
    rmSync(directory, { recursive: true, force: true });
  });

  it("cannot read the site crawl of another business", async () => {
    assert.equal(await crawlStatus(ids.account, ids.crawlMain, [ids.own]), null);
    assert.equal((await crawlStatus(ids.account, ids.crawlOwn, [ids.own]))?.pages, 4);
    assert.equal((await crawlStatus(ids.account, ids.crawlMain, null))?.pages, 4);
  });

  it("starts the pre-analysis from their own business, not the main one", async () => {
    assert.equal(await primaryPlaceId(ids.account), "place-main");
    assert.equal(await primaryPlaceId(ids.account, [ids.own]), "place-own");
    assert.equal(await primaryPlaceId(ids.account, []), null);
  });
});
