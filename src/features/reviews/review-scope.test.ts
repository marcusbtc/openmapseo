import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import type { Review } from "./machine";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "review-scope-"));
process.env.DATABASE_URL = `file:${path.join(directory, "reviews.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });

const { db } = await import("@/platform/db/db");
const { queuedCount } = await import("./inbox/inbox-store");
const { reviewOwner, reviewsOf, stateOf } = await import("./review-scope");

const NORTH = "accounts/9/locations/north";
const SOUTH = "accounts/9/locations/south";
const CLOSED = "accounts/9/locations/closed";

function review(location: string | null, id: string): Review {
  return { id: location ? `${location}/reviews/${id}` : id, autor: "Client", estrelas: 5, texto: "Good", criadaEm: "2026-12-01T10:00:00Z", respostaGoogle: null, sinal: "nova", fase: { tipo: "sem_rascunho" } };
}

describe("reviews of the business on the screen", () => {
  const ids = { account: "", north: "", south: "" };

  before(async () => {
    const account = await db.account.create({ data: { name: "Agency" } });
    ids.account = account.id;
    const add = (name: string, googleLocation: string, favorite = false) => db.googleProfile.create({ data: { accountId: account.id, name, source: "google_empresa", googleLocation, favorite } });
    ids.north = (await add("North bakery", NORTH, true)).id;
    ids.south = (await add("South bakery", SOUTH)).id;
    const row = (location: string, name: string, state: string) =>
      db.profileReview.create({ data: { accountId: account.id, location, reviewName: `${location}/reviews/${name}`, author: "Client", stars: 5, text: "Good", reviewedAt: new Date(), state, syncedAt: new Date() } });
    await row(NORTH, "a", "awaiting");
    await row(SOUTH, "b", "awaiting");
    await row(SOUTH, "c", "approved");
  });

  after(async () => {
    await db.$disconnect();
    rmSync(directory, { recursive: true, force: true });
  });

  const business = (name: "north" | "south", googleLocation: string | null) => ({ id: ids[name], googleLocation });
  const shown = async (name: "north" | "south", googleLocation: string | null, limited = false) =>
    stateOf({ avaliacoes: [review(NORTH, "a"), review(SOUTH, "b"), review(CLOSED, "c"), review(null, "sample")], creditos: 9 }, await reviewsOf(ids.account, business(name, googleLocation), limited)).avaliacoes.map((item) => item.id);

  it("shows only the reviews of the business the person picked", async () => {
    assert.deepEqual(await shown("south", SOUTH), [`${SOUTH}/reviews/b`]);
    assert.deepEqual(await shown("south", null), []);
  });

  it("shows reviews of no business in use on the main one, and never to a limited member", async () => {
    assert.deepEqual(await shown("north", NORTH), [`${NORTH}/reviews/a`, `${CLOSED}/reviews/c`, "sample"]);
    assert.deepEqual(await shown("north", NORTH, true), [`${NORTH}/reviews/a`]);
  });

  it("adds up the credits of the reviews on the screen, or gives the account total when it shows them all", () => {
    const drafted = (id: string): Review => ({ ...review(SOUTH, id), fase: { tipo: "aguardando", texto: "Thanks", creditos: 1, origem: "nossa" } });
    const state = { avaliacoes: [review(NORTH, "a"), drafted("b"), drafted("c")], creditos: 9 };
    assert.equal(stateOf(state, (id) => id.startsWith(SOUTH)).creditos, 2);
    assert.equal(stateOf(state, () => true).creditos, 9);
  });

  it("names the business a review belongs to, and the main one when it belongs to none", async () => {
    assert.deepEqual(await reviewOwner(ids.account, `${SOUTH}/reviews/b`), { name: "South bakery" });
    assert.deepEqual(await reviewOwner(ids.account, `${CLOSED}/reviews/c`), { name: "North bakery" });
    assert.deepEqual(await reviewOwner(ids.account, "sample"), { name: "North bakery" });
  });

  it("counts the approval queue only for the member's businesses", async () => {
    assert.equal(await queuedCount(ids.account), 3);
    assert.equal(await queuedCount(ids.account, [SOUTH]), 2);
    assert.equal(await queuedCount(ids.account, [NORTH]), 1);
    assert.equal(await queuedCount(ids.account, []), 0);
  });
});
