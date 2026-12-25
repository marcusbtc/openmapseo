import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import type { ReviewInput } from "@/platform/google-business/replies-api";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "stage-sync-"));
process.env.DATABASE_URL = `file:${path.join(directory, "reviews.db")}`;
delete process.env.ANTHROPIC_API_KEY;
delete process.env.BILLING;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { accountReviewsContext, applyAccount, readAccount } = await import("../account");
const { approveReply, draftReply, rejectReply } = await import("../replies");
const { discardDrafts, inboxProfiles, listInbox } = await import("../inbox/inbox-store");
const { draftMany } = await import("../bulk-drafts");
const { approveMany } = await import("../bulk-publish");
const { syncInbox } = await import("../inbox/inbox-sync");
const { EMPTY_FILTER, locationsOf } = await import("../inbox/inbox");
const { ingest } = await import("../machine");
const { accountReviewsRoot, readFrom, store } = await import("../store");

type LocationsGoogle = import("@/platform/google-business/replies").LocationsGoogle;

const LOCATION = "accounts/9/locations/centro";
const name = (id: string) => `${LOCATION}/reviews/${id}`;
const review = (id: string, stars: number, text: string): ReviewInput => ({ id: name(id), autor: `Client ${id}`, estrelas: stars, texto: text, criadaEm: "2027-01-05T10:00:00Z", respostaGoogle: null });
const REVIEWS = [review("r1", 5, "Great bread"), review("r2", 4, "Good coffee"), review("r3", 2, "Slow service")];

const clock = Date.parse("2027-01-10T12:00:00Z");
const now = () => new Date(clock);
const instantPace = { wait: async () => undefined };

function mockGoogle(list: ReviewInput[]) {
  const replies: string[] = [];
  const google: LocationsGoogle = {
    list: async () => list,
    read: async (_location, reviewName) => list.find((item) => item.id === reviewName)!,
    reply: async (_location, reviewName, text) => {
      replies.push(reviewName);
      return text;
    },
  };
  return { replies, open: async <T,>(_accountId: string, run: (g: LocationsGoogle) => Promise<T>) => run(google) };
}

let serial = 0;

async function account() {
  serial += 1;
  const created = await db.account.create({ data: { name: `Bakery ${serial}` } });
  await db.googleProfile.create({ data: { accountId: created.id, name: "Bakery Centro", source: "google_empresa", googleLocation: LOCATION, favorite: true } });
  await db.creditBalance.create({ data: { accountId: created.id, balance: 10 } });
  return created.id;
}

async function mainListAccount() {
  const accountId = await account();
  await applyAccount(accountId, (state) => ingest(state, REVIEWS).estado);
  const profiles = await inboxProfiles(accountId);
  await listInbox(accountId, profiles, EMPTY_FILTER, { offset: 0, limit: 50 });
  return { accountId, profiles };
}

async function allProfilesRows(accountId: string) {
  const page = await listInbox(accountId, await inboxProfiles(accountId), EMPTY_FILTER, { offset: 0, limit: 50 });
  return Object.fromEntries(page.rows.map((row) => [row.id.split("/").at(-1), { state: row.state, draft: row.draft }]));
}

async function mainPhases(accountId: string) {
  const state = await readAccount(accountId);
  return Object.fromEntries(state.avaliacoes.map((item) => [item.id.split("/").at(-1), item.fase.tipo === "sem_rascunho" ? { phase: item.fase.tipo } : { phase: item.fase.tipo, text: item.fase.texto }]));
}

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

describe("review stages between the main list and the all-profiles list", () => {
  it("a draft, an approval and a rejection in the main list show in the all-profiles list after the first copy", async () => {
    const { accountId } = await mainListAccount();
    assert.deepEqual(await allProfilesRows(accountId), { r1: { state: "none", draft: null }, r2: { state: "none", draft: null }, r3: { state: "none", draft: null } });
    const context = await accountReviewsContext(accountId, "en");
    const first = await draftReply(context, name("r1"));
    const second = await draftReply(context, name("r2"));
    assert.ok(first.ok && second.ok);
    assert.deepEqual((await approveReply(accountId, name("r1"))).ok, true);
    assert.deepEqual((await rejectReply(accountId, name("r2"))).ok, true);
    const rows = await allProfilesRows(accountId);
    assert.deepEqual(rows.r1, { state: "approved", draft: first.text });
    assert.deepEqual(rows.r2, { state: "none", draft: null });
    assert.deepEqual(rows.r3, { state: "none", draft: null });
  });

  it("drafting, publishing and discarding in the all-profiles list show in the main list", async () => {
    const { accountId, profiles } = await mainListAccount();
    const drafted = await draftMany(accountId, profiles, { names: [name("r2"), name("r3")], language: "en" }, "stage-key", { config: null, ask: async () => ({ ok: false, failure: "unavailable", detail: "off" }), now });
    assert.ok(drafted.ok && drafted.drafted === 2);
    const textOf = (id: string) => (drafted.ok ? drafted.results.find((item) => item.id === name(id))?.text : null);
    assert.deepEqual((await mainPhases(accountId)).r2, { phase: "aguardando", text: textOf("r2") });
    const google = mockGoogle(REVIEWS);
    const published = await approveMany(accountId, profiles, [{ id: name("r2"), text: "Edited: thanks for the visit." }], { open: google.open, pace: instantPace, now, perRun: 20 });
    assert.ok(published.ok && published.published === 1);
    assert.deepEqual(await discardDrafts(accountId, [name("r3")], locationsOf(profiles, { profileId: null })), 1);
    const phases = await mainPhases(accountId);
    assert.deepEqual(phases.r2, { phase: "publicada", text: "Edited: thanks for the visit." });
    assert.deepEqual(phases.r3, { phase: "sem_rascunho" });
    assert.equal((await readAccount(accountId)).avaliacoes.find((item) => item.id === name("r2"))?.respostaGoogle, "Edited: thanks for the visit.");
    const onDisk = await readFrom(accountReviewsRoot(), accountId);
    assert.equal(onDisk.avaliacoes.find((item) => item.id === name("r3"))?.fase.tipo, "sem_rascunho");
  });

  it("a main-list approval after a queue edit keeps the edited text", async () => {
    const { accountId, profiles } = await mainListAccount();
    await draftMany(accountId, profiles, { names: [name("r1")], language: "en" }, "edit-key", { config: null, ask: async () => ({ ok: false, failure: "unavailable", detail: "off" }), now });
    await db.profileReview.updateMany({ where: { accountId, reviewName: name("r1") }, data: { draft: "Edited in the queue." } });
    assert.equal((await approveReply(accountId, name("r1"))).ok, true);
    assert.deepEqual((await mainPhases(accountId)).r1, { phase: "aprovada", text: "Edited in the queue." });
    assert.deepEqual((await allProfilesRows(accountId)).r1, { state: "approved", draft: "Edited in the queue." });
  });

  it("a main-list draft on a review the all-profiles sync stored first reaches the all-profiles list", async () => {
    const accountId = await account();
    const synced = await syncInbox(accountId, {}, { open: mockGoogle(REVIEWS).open, pace: instantPace, now });
    assert.ok(synced.ok);
    const state = ingest({ avaliacoes: [], creditos: 0 }, REVIEWS).estado;
    const drafted = { ...state, avaliacoes: state.avaliacoes.map((item) => (item.id === name("r1") ? { ...item, fase: { tipo: "aguardando" as const, texto: "Draft written before the fix.", creditos: 0 as const, origem: "nossa" as const } } : item)) };
    await store(accountReviewsRoot(), accountId, drafted);
    assert.deepEqual((await allProfilesRows(accountId)).r1, { state: "awaiting", draft: "Draft written before the fix." });
  });
});
