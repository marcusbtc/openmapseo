import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "calendar-change-"));
process.env.DATABASE_URL = `file:${path.join(directory, "calendar.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { changeCalendar, calendarChangeOf } = await import("./calendar-change");
const { changeAccountSchedule, readAccountSchedule } = await import("../scheduling/schedule");
const { schedulePost, scheduleOf } = await import("../scheduling/scheduler");

const NOW = new Date("2027-03-01T12:00:00Z");
const EVERYONE = { now: NOW, allowed: null, main: null };
const connected = async () => true;
let serial = 0;

const create = (id: string, day = "2027-03-10") => ({ tipo: "criar", id, postType: "novidade", titulo: `Post ${id}`, texto: "Fresh bread every morning.", dia: day, cta: { tipo: "nenhum" } });

async function account() {
  serial += 1;
  const created = await db.account.create({ data: { name: `Calendar ${serial}` } });
  const business = await db.googleProfile.create({ data: { accountId: created.id, name: "Bakery", source: "google_empresa", googleLocation: `accounts/${serial}/locations/1` } });
  return { accountId: created.id, profileId: business.id };
}

async function ids(accountId: string): Promise<string[]> {
  const reading = await readAccountSchedule(accountId);
  assert.ok(reading.ok);
  return reading.schedule.posts.map((post) => post.id);
}

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

describe("the calendar sends one change at a time", () => {
  it("an old tab edits and deletes its own post without erasing a post and a schedule made after it opened", async () => {
    const { accountId, profileId } = await account();
    assert.ok((await changeCalendar(accountId, create("tab-post"), EVERYONE)).ok);
    assert.ok((await changeAccountSchedule(accountId, { tipo: "criar", id: "api-post", postType: "oferta", titulo: "From the API", texto: "Made by a tool after the tab opened.", dia: "2027-03-11", cta: { tipo: "nenhum" } })).ok);
    assert.ok((await schedulePost(accountId, { id: "api-post", time: "09:00", timeZone: "UTC", language: "en", profileId }, NOW, connected)).ok);
    assert.ok((await changeCalendar(accountId, { tipo: "editar", id: "tab-post", titulo: "Edited in the old tab" }, EVERYONE)).ok);
    assert.ok((await changeCalendar(accountId, { tipo: "mover", id: "tab-post", dia: "2027-03-12" }, EVERYONE)).ok);
    assert.deepEqual(await ids(accountId), ["tab-post", "api-post"]);
    assert.ok((await changeCalendar(accountId, { tipo: "apagar", id: "tab-post" }, EVERYONE)).ok);
    assert.deepEqual(await ids(accountId), ["api-post"]);
    assert.equal((await scheduleOf(accountId, "api-post"))?.state, "scheduled");
  });

  it("two tabs adding posts at the same time keep both", async () => {
    const { accountId } = await account();
    const results = await Promise.all([changeCalendar(accountId, create("left-tab"), EVERYONE), changeCalendar(accountId, create("right-tab"), EVERYONE)]);
    assert.ok(results.every((result) => result.ok));
    assert.deepEqual((await ids(accountId)).sort(), ["left-tab", "right-tab"]);
  });

  it("refuses a whole calendar, an unknown change and a change to a post another writer approved", async () => {
    const { accountId } = await account();
    assert.ok((await changeCalendar(accountId, create("kept"), EVERYONE)).ok);
    assert.deepEqual(await changeCalendar(accountId, { posts: [] }, EVERYONE), { ok: false, error: "shape" });
    assert.deepEqual(await changeCalendar(accountId, { tipo: "replace", posts: [] }, EVERYONE), { ok: false, error: "shape" });
    assert.ok((await changeAccountSchedule(accountId, { tipo: "aprovar", id: "kept", now: NOW.toISOString() })).ok);
    assert.deepEqual(await changeCalendar(accountId, { tipo: "editar", id: "kept", titulo: "Stale edit" }, EVERYONE), { ok: false, error: "reabrirAntes" });
    assert.deepEqual(await changeCalendar(accountId, { tipo: "editar", id: "missing", titulo: "Ghost" }, EVERYONE), { ok: false, error: "fora" });
    assert.deepEqual(await ids(accountId), ["kept"]);
  });

  it("refuses a limited member's change to a post of another business and keeps that post", async () => {
    const { accountId, profileId } = await account();
    const member = { now: NOW, allowed: ["south"], main: profileId };
    assert.ok((await changeCalendar(accountId, { ...create("north-post"), profileId }, EVERYONE)).ok);
    for (const change of [{ tipo: "editar", id: "north-post", titulo: "Taken" }, { tipo: "mover", id: "north-post", dia: "2027-03-15" }, { tipo: "aprovar", id: "north-post" }, { tipo: "apagar", id: "north-post" }, { ...create("new-north"), profileId }]) {
      assert.deepEqual(await changeCalendar(accountId, change, member), { ok: false, error: "fora" });
    }
    assert.deepEqual(await changeCalendar(accountId, create("for-the-main-one"), member), { ok: false, error: "fora" });
    assert.ok((await changeCalendar(accountId, { ...create("south-post"), profileId: "south" }, member)).ok);
    assert.ok((await changeCalendar(accountId, { tipo: "editar", id: "south-post", titulo: "Own post" }, member)).ok);
    const reading = await readAccountSchedule(accountId);
    assert.ok(reading.ok);
    assert.deepEqual(reading.schedule.posts.map((post) => [post.id, post.titulo, post.dia]), [["north-post", "Post north-post", "2027-03-10"], ["south-post", "Own post", "2027-03-10"]]);
  });

  it("approves with the server clock and reads only the fields of each change", () => {
    assert.deepEqual(calendarChangeOf({ tipo: "aprovar", id: "a1", agora: "1999-01-01T00:00:00.000Z" }, NOW), { tipo: "aprovar", id: "a1", now: NOW.toISOString() });
    assert.deepEqual(calendarChangeOf({ tipo: "mover", id: "a1", dia: "2027-03-02", extra: true }, NOW), { tipo: "mover", id: "a1", dia: "2027-03-02" });
    assert.deepEqual(calendarChangeOf({ tipo: "editar", id: "a1", imageUrl: null, profileId: "other" }, NOW), { tipo: "editar", id: "a1", imageUrl: null });
    assert.deepEqual(calendarChangeOf({ ...create("a2"), profileId: "biz_1" }, NOW), { ...create("a2"), profileId: "biz_1" });
    for (const bad of [null, "apagar", { tipo: "apagar" }, { tipo: "mover", id: "a1" }, { tipo: "criar", id: "a1" }, { tipo: "fuso", timeZone: 3 }]) assert.equal(calendarChangeOf(bad, NOW), null);
  });
});
