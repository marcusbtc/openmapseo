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
const { queuedCount } = await import("./inbox-store");
const { reviewLocations, reviewVisible, visibleState } = await import("./review-scope");

const NORTH = "accounts/9/locations/north";
const SOUTH = "accounts/9/locations/south";

function review(location: string | null, id: string): Review {
  return { id: location ? `${location}/reviews/${id}` : id, autor: "Client", estrelas: 5, texto: "Good", criadaEm: "2026-12-01T10:00:00Z", respostaGoogle: null, sinal: "nova", fase: { tipo: "sem_rascunho" } };
}

describe("reviews a team member may see and act on", () => {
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

  it("lists only the locations of the member's businesses", async () => {
    assert.equal(await reviewLocations({ accountId: ids.account, perfis: null }), null);
    assert.deepEqual(await reviewLocations({ accountId: ids.account, perfis: [ids.south] }), [SOUTH]);
    assert.deepEqual(await reviewLocations({ accountId: ids.account, perfis: [] }), []);
  });

  it("hides reviews of other businesses and reviews without a business from a limited member", () => {
    const state = { avaliacoes: [review(NORTH, "a"), review(SOUTH, "b"), review(null, "sample")], creditos: 0 };
    assert.deepEqual(visibleState(state, [SOUTH]).avaliacoes.map((item) => item.id), [`${SOUTH}/reviews/b`]);
    assert.equal(visibleState(state, null).avaliacoes.length, 3);
    assert.equal(reviewVisible(`${NORTH}/reviews/a`, [SOUTH]), false);
    assert.equal(reviewVisible(`${SOUTH}/reviews/b`, [SOUTH]), true);
    assert.equal(reviewVisible("sample", [SOUTH]), false);
  });

  it("counts the approval queue only for the member's businesses", async () => {
    assert.equal(await queuedCount(ids.account), 3);
    assert.equal(await queuedCount(ids.account, [SOUTH]), 2);
    assert.equal(await queuedCount(ids.account, [NORTH]), 1);
    assert.equal(await queuedCount(ids.account, []), 0);
  });
});
