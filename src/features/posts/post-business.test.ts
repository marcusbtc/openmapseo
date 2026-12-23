import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import type { PublishResult } from "@/platform/google-business/local-posts-api";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "post-business-"));
process.env.DATABASE_URL = `file:${path.join(directory, "business.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { runDuePosts, schedulePost, scheduleOf } = await import("./scheduler");
const { changeAccountSchedule, readAccountSchedule } = await import("./schedule");
const { settleLegacyBusinesses } = await import("./post-business");
type Post = import("./model").Post;

const NOW = new Date("2027-03-01T12:00:00Z");
const DUE = new Date("2027-03-10T12:00:00Z");
const connected = async () => true;
let serial = 0;

async function account(linked: number, extra: Array<{ active?: boolean; googleLocation?: string | null }> = []) {
  serial += 1;
  const created = await db.account.create({ data: { name: `Bakery group ${serial}` } });
  const businesses = [];
  for (let index = 0; index < linked; index += 1) {
    businesses.push(await db.googleProfile.create({ data: { accountId: created.id, name: `Bakery ${index + 1}`, source: "google_empresa", googleLocation: `accounts/${serial}/locations/${index + 1}`, favorite: index === 0 } }));
  }
  for (const item of extra) {
    businesses.push(await db.googleProfile.create({ data: { accountId: created.id, name: "Other bakery", source: "busca", active: item.active ?? true, googleLocation: item.googleLocation ?? null } }));
  }
  return { accountId: created.id, businesses };
}

async function draft(accountId: string, id: string, profileId?: string) {
  const made = await changeAccountSchedule(accountId, { tipo: "criar", id, postType: "novidade", titulo: "Sourdough on Saturday", texto: "Fresh sourdough every Saturday at 7.", dia: "2027-03-10", cta: { tipo: "nenhum" }, ...(profileId ? { profileId } : {}) });
  assert.ok(made.ok);
}

async function legacySchedule(accountId: string, id: string) {
  await draft(accountId, id);
  const approved = await changeAccountSchedule(accountId, { tipo: "aprovar", id, agora: NOW.toISOString() });
  assert.ok(approved.ok);
  const publishAt = new Date("2027-03-10T09:00:00Z");
  await db.scheduledPost.create({ data: { accountId, postId: id, publishAt, localDay: "2027-03-10", localTime: "09:00", timeZone: "UTC", language: "en", status: "scheduled", nextAttemptAt: publishAt } });
}

function google() {
  const calls: Array<{ post: Post; location: string }> = [];
  const alerts: string[] = [];
  return {
    calls,
    alerts,
    deps: {
      publish: async (_accountId: string, _language: string, post: Post, _target: string, location: string): Promise<PublishResult> => {
        calls.push({ post, location });
        return { ok: true, post: { name: `${location}/localPosts/${calls.length}`, tipo: "STANDARD", editavel: true, estado: "LIVE", criadaEm: null, link: null, texto: post.texto, cta: null, ctaUrl: null, imagem: null } };
      },
      notify: async (_accountId: string, failure: { code: string }) => {
        alerts.push(failure.code);
      },
    },
  };
}

async function postOf(accountId: string, id: string): Promise<Post | undefined> {
  const reading = await readAccountSchedule(accountId);
  assert.ok(reading.ok);
  return reading.agenda.posts.find((post) => post.id === id);
}

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

describe("a scheduled post keeps its business", () => {
  it("publishes to the business chosen when it was scheduled, after the main business changed", async () => {
    const { accountId, businesses } = await account(2);
    await draft(accountId, "for-first");
    const scheduled = await schedulePost(accountId, { id: "for-first", time: "09:00", timeZone: "UTC", language: "en", profileId: businesses[0]!.id }, NOW, connected);
    assert.ok(scheduled.ok);
    await db.googleProfile.update({ where: { id: businesses[0]!.id }, data: { favorite: false } });
    await db.googleProfile.update({ where: { id: businesses[1]!.id }, data: { favorite: true } });
    const fake = google();
    assert.equal((await runDuePosts(DUE, fake.deps)).published, 1);
    assert.deepEqual(fake.calls.map((call) => call.location), [businesses[0]!.googleLocation]);
    assert.equal((await db.scheduledPost.findFirst({ where: { accountId, postId: "for-first" } }))?.profileId, businesses[0]!.id);
    assert.equal((await postOf(accountId, "for-first"))?.profileId, businesses[0]!.id);
  });

  it("pauses an old post without a business when the account has several, and publishes nothing", async () => {
    const { accountId } = await account(2);
    await legacySchedule(accountId, "old-many");
    const fake = google();
    await runDuePosts(DUE, fake.deps);
    assert.equal(fake.calls.length, 0);
    const row = await scheduleOf(accountId, "old-many");
    assert.deepEqual([row?.state, row?.errorCode], ["paused", "business_choose"]);
    assert.equal((await postOf(accountId, "old-many"))?.fase, "aprovado");
  });

  it("gives an old post the only linked business of the account, once, and publishes it there", async () => {
    const { accountId, businesses } = await account(1, [{ googleLocation: null }, { active: false, googleLocation: "accounts/x/locations/9" }]);
    await legacySchedule(accountId, "old-one");
    const fake = google();
    assert.equal((await runDuePosts(DUE, fake.deps)).published, 1);
    assert.deepEqual(fake.calls.map((call) => call.location), [businesses[0]!.googleLocation]);
    assert.equal((await postOf(accountId, "old-one"))?.profileId, businesses[0]!.id);
    assert.equal((await db.scheduledPost.findFirst({ where: { accountId, postId: "old-one" } }))?.profileId, businesses[0]!.id);
  });

  it("pauses a post whose business was removed, closed or lost its Google link", async () => {
    const { accountId, businesses } = await account(3);
    for (const [index, business] of businesses.entries()) {
      await draft(accountId, `gone-${index}`);
      assert.ok((await schedulePost(accountId, { id: `gone-${index}`, time: "09:00", timeZone: "UTC", language: "en", profileId: business.id }, NOW, connected)).ok);
    }
    await db.googleProfile.delete({ where: { id: businesses[0]!.id } });
    await db.googleProfile.update({ where: { id: businesses[1]!.id }, data: { active: false } });
    await db.googleProfile.update({ where: { id: businesses[2]!.id }, data: { googleLocation: null } });
    const fake = google();
    await runDuePosts(DUE, fake.deps);
    assert.equal(fake.calls.length, 0);
    const codes = await Promise.all([0, 1, 2].map(async (index) => (await scheduleOf(accountId, `gone-${index}`))?.errorCode));
    assert.deepEqual(codes, ["business_missing", "business_inactive", "business_unlinked"]);
    assert.equal(fake.alerts.length, 3);
    const reading = await readAccountSchedule(accountId);
    assert.ok(reading.ok && reading.agenda.posts.length === 3);
  });

  it("schedules a paused post again once a business is chosen", async () => {
    const { accountId, businesses } = await account(2);
    await legacySchedule(accountId, "pick-me");
    await runDuePosts(new Date("2027-03-02T00:00:00Z"), google().deps);
    await settleLegacyBusinesses(accountId);
    assert.equal((await scheduleOf(accountId, "pick-me"))?.state, "paused");
    const again = await schedulePost(accountId, { id: "pick-me", time: "09:00", timeZone: "UTC", language: "en", profileId: businesses[1]!.id }, NOW, connected);
    assert.ok(again.ok);
    assert.equal((await scheduleOf(accountId, "pick-me"))?.state, "scheduled");
    const fake = google();
    await runDuePosts(DUE, fake.deps);
    assert.deepEqual(fake.calls.map((call) => call.location), [businesses[1]!.googleLocation]);
  });

  it("refuses to schedule without a business when the account has several, and with a business it may not see", async () => {
    const { accountId, businesses } = await account(2);
    await draft(accountId, "no-business");
    assert.deepEqual(await schedulePost(accountId, { id: "no-business", time: "09:00", timeZone: "UTC", language: "en" }, NOW, connected), { ok: false, erro: "perfil" });
    assert.deepEqual(await schedulePost(accountId, { id: "no-business", time: "09:00", timeZone: "UTC", language: "en", profileId: businesses[0]!.id, allowed: [businesses[1]!.id] }, NOW, connected), { ok: false, erro: "perfil" });
    assert.equal(await scheduleOf(accountId, "no-business"), null);
  });
});

describe("old calendars when the calendar is read", () => {
  it("fills in the only linked business on every old post and schedule, and a second read changes nothing", async () => {
    const { accountId, businesses } = await account(1);
    await legacySchedule(accountId, "old-a");
    await draft(accountId, "old-b");
    await settleLegacyBusinesses(accountId);
    const first = await readAccountSchedule(accountId);
    assert.ok(first.ok);
    assert.deepEqual(first.agenda.posts.map((post) => post.profileId), [businesses[0]!.id, businesses[0]!.id]);
    const row = await db.scheduledPost.findFirst({ where: { accountId, postId: "old-a" } });
    assert.deepEqual([row?.profileId, row?.status], [businesses[0]!.id, "scheduled"]);
    await settleLegacyBusinesses(accountId);
    const second = await readAccountSchedule(accountId);
    assert.deepEqual(second, first);
  });

  it("pauses old schedules and keeps every post when the account has several linked businesses", async () => {
    const { accountId } = await account(2);
    await legacySchedule(accountId, "old-c");
    await draft(accountId, "old-d");
    await settleLegacyBusinesses(accountId);
    const reading = await readAccountSchedule(accountId);
    assert.ok(reading.ok);
    assert.deepEqual(reading.agenda.posts.map((post) => [post.id, post.profileId]), [["old-c", undefined], ["old-d", undefined]]);
    const row = await scheduleOf(accountId, "old-c");
    assert.deepEqual([row?.state, row?.errorCode], ["paused", "business_choose"]);
  });

  it("copies the business of a post to its old schedule row", async () => {
    const { accountId, businesses } = await account(2);
    await legacySchedule(accountId, "old-e");
    await db.scheduledPost.updateMany({ where: { accountId }, data: { profileId: null } });
    const moved = await changeAccountSchedule(accountId, { tipo: "reabrir", id: "old-e" });
    assert.ok(moved.ok);
    await db.scheduledPost.deleteMany({ where: { accountId } });
    await draft(accountId, "old-f", businesses[1]!.id);
    await changeAccountSchedule(accountId, { tipo: "aprovar", id: "old-f", agora: NOW.toISOString() });
    await db.scheduledPost.create({ data: { accountId, postId: "old-f", publishAt: DUE, localDay: "2027-03-10", localTime: "12:00", timeZone: "UTC", language: "en", status: "scheduled", nextAttemptAt: DUE } });
    await settleLegacyBusinesses(accountId);
    const row = await db.scheduledPost.findFirst({ where: { accountId, postId: "old-f" } });
    assert.deepEqual([row?.profileId, row?.status], [businesses[1]!.id, "scheduled"]);
  });
});
