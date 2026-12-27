import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import type { PublishResult } from "@/platform/google-business/local-posts-api";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "multi-profile-posts-"));
process.env.DATABASE_URL = `file:${path.join(directory, "posts.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { postTargets, scheduleForProfiles } = await import("./multi-profile");
const { runDuePosts } = await import("./scheduler");
const { changeAccountSchedule, readAccountSchedule } = await import("./schedule");
const { scheduleOf, apply } = await import("../model");
const { inboxProfiles } = await import("@/features/reviews/inbox/inbox-store");
const { profileLocation } = await import("@/platform/google-business/posts");

type Post = import("../model").Post;

const NOW = new Date("2027-03-01T12:00:00Z");
let serial = 0;
let ids = 0;

function deps() {
  return { connected: async () => true, profiles: inboxProfiles, newId: () => `copy-${(ids += 1)}` };
}

async function accountWithDraft() {
  serial += 1;
  const created = await db.account.create({ data: { name: `Posts ${serial}` } });
  const profiles = [];
  for (const [index, location] of ["accounts/5/locations/a", "accounts/5/locations/b", "accounts/5/locations/c"].entries()) {
    profiles.push(await db.googleProfile.create({ data: { accountId: created.id, name: `Shop ${index + 1}`, source: "google_empresa", googleLocation: location, favorite: index === 0 } }));
  }
  const id = `post-${serial}`;
  const made = await changeAccountSchedule(created.id, { tipo: "criar", id, postType: "oferta", titulo: "Two for one croissants", texto: "Every Friday, two croissants for the price of one.", dia: "2027-03-12", cta: { tipo: "nenhum" } });
  assert.ok(made.ok);
  return { accountId: created.id, id, profiles };
}

describe("one post for many profiles", () => {
  it("creates one scheduled post per profile through the scheduler, with the same text unless edited", async () => {
    const { accountId, id, profiles } = await accountWithDraft();
    const done = await scheduleForProfiles(
      accountId,
      { id, time: "09:30", timeZone: "America/Sao_Paulo", language: "en", targets: [{ profileId: profiles[0]!.id }, { profileId: profiles[1]!.id }, { profileId: profiles[2]!.id, text: "Only at the Sul shop: two croissants for one on Friday." }] },
      NOW,
      deps(),
    );
    assert.ok(done.ok);
    assert.equal(done.results.length, 3);
    assert.ok(done.results.every((item) => item.ok));
    const reading = await readAccountSchedule(accountId);
    assert.ok(reading.ok);
    const posts = reading.schedule.posts;
    assert.equal(posts.length, 3);
    assert.deepEqual(posts.map((post) => post.profileId), profiles.map((profile) => profile.id));
    assert.ok(posts.every((post) => post.fase === "aprovado" && post.dia === "2027-03-12"));
    assert.equal(posts[1]!.texto, "Every Friday, two croissants for the price of one.");
    assert.equal(posts[2]!.texto, "Only at the Sul shop: two croissants for one on Friday.");
    const rows = await db.scheduledPost.findMany({ where: { accountId }, orderBy: { createdAt: "asc" } });
    assert.equal(rows.length, 3);
    assert.ok(rows.every((row) => row.status === "scheduled" && row.publishAt.toISOString() === "2027-03-12T12:30:00.000Z"));
  });

  it("the scheduler publishes each copy once, to its own profile", async () => {
    const { accountId, id, profiles } = await accountWithDraft();
    const done = await scheduleForProfiles(accountId, { id, time: "09:30", timeZone: "UTC", language: "en", targets: profiles.map((profile) => ({ profileId: profile.id })) }, NOW, deps());
    assert.ok(done.ok);
    const calls: Array<{ profileId: string | undefined; location: string | null }> = [];
    const publish = async (account: string, _language: string, post: Post): Promise<PublishResult> => {
      calls.push({ profileId: post.profileId, location: post.profileId ? await profileLocation(account, post.profileId) : null });
      return { ok: true, post: { name: `${calls.at(-1)!.location}/localPosts/${calls.length}`, type: "STANDARD", editable: true, state: "LIVE", createdAt: null, link: null, text: post.texto, cta: null, ctaUrl: null, image: null } };
    };
    const later = new Date("2027-03-12T10:00:00Z");
    const first = await runDuePosts(later, { publish, list: async () => [], notify: async () => undefined });
    const second = await runDuePosts(later, { publish, list: async () => [], notify: async () => undefined });
    assert.equal(first.published, 3);
    assert.equal(second.published, 0);
    assert.deepEqual(calls.map((call) => call.location).sort(), ["accounts/5/locations/a", "accounts/5/locations/b", "accounts/5/locations/c"]);
    const rows = await db.scheduledPost.findMany({ where: { accountId } });
    assert.ok(rows.every((row) => row.status === "published" && row.googleName?.startsWith(rows.length ? "accounts/5/locations/" : "")));
  });

  it("offers the business of the screen first, and the usual order when there is none", async () => {
    const { accountId, profiles } = await accountWithDraft();
    const [first, second, third] = profiles.map((profile) => profile.id);
    assert.deepEqual((await postTargets(accountId, null, third!)).map((profile) => profile.id), [third, first, second]);
    assert.deepEqual((await postTargets(accountId, null, null)).map((profile) => profile.id), [first, second, third]);
  });

  it("refuses a profile that is not connected, too many profiles and a time in the past", async () => {
    const { accountId, id, profiles } = await accountWithDraft();
    assert.deepEqual(await scheduleForProfiles(accountId, { id, time: "09:30", language: "en", targets: [{ profileId: "someone-else" }] }, NOW, deps()), { ok: false, error: "perfil" });
    assert.deepEqual(await scheduleForProfiles(accountId, { id, time: "09:30", language: "en", targets: [] }, NOW, deps()), { ok: false, error: "perfil" });
    const many = Array.from({ length: 21 }, (_, index) => ({ profileId: `p${index}` }));
    assert.deepEqual(await scheduleForProfiles(accountId, { id, time: "09:30", language: "en", targets: many }, NOW, deps()), { ok: false, error: "muitos" });
    assert.deepEqual(await scheduleForProfiles(accountId, { id, time: "09:30", day: "2027-02-01", timeZone: "UTC", language: "en", targets: [{ profileId: profiles[0]!.id }] }, NOW, deps()), { ok: false, error: "passado" });
    const reading = await readAccountSchedule(accountId);
    assert.ok(reading.ok && reading.schedule.posts.length === 1, "no copy is left behind after a refusal");
  });

  it("a restricted role can only target the profiles released to it", async () => {
    const { accountId, id, profiles } = await accountWithDraft();
    const refused = await scheduleForProfiles(accountId, { id, time: "09:30", timeZone: "UTC", language: "en", targets: [{ profileId: profiles[2]!.id }], allowed: [profiles[1]!.id] }, NOW, deps());
    assert.deepEqual(refused, { ok: false, error: "perfil" });
  });

  it("keeps the profile of a post through edits, reopening and the stored calendar", () => {
    const schedule = scheduleOf({ telefone: "", posts: [{ id: "abc", tipo: "novidade", titulo: "Hi", texto: "Hello there", dia: "2027-03-01", cta: { tipo: "nenhum" }, profileId: "prof_1" }] });
    assert.ok(schedule);
    assert.equal(schedule.posts[0]!.profileId, "prof_1");
    const edited = apply(schedule, { tipo: "editar", id: "abc", texto: "Hello again" });
    assert.ok(edited.ok);
    assert.equal(edited.schedule.posts[0]!.profileId, "prof_1");
    const approved = apply(edited.schedule, { tipo: "aprovar", id: "abc", now: "2027-03-01T00:00:00.000Z" });
    assert.ok(approved.ok);
    const reopened = apply(approved.schedule, { tipo: "reabrir", id: "abc" });
    assert.ok(reopened.ok);
    assert.equal(reopened.schedule.posts[0]!.profileId, "prof_1");
    assert.equal(scheduleOf({ telefone: "", posts: [{ id: "abc", tipo: "novidade", titulo: "Hi", texto: "Hello", dia: "2027-03-01", cta: { tipo: "nenhum" }, profileId: "bad id!" }] })?.posts[0]!.profileId, undefined);
  });

  it("gives every copy the photo of the post", async () => {
    const { accountId, id, profiles } = await accountWithDraft();
    const photo = "https://example.com/croissants.jpg";
    assert.ok((await changeAccountSchedule(accountId, { tipo: "editar", id, imageUrl: photo })).ok);
    const done = await scheduleForProfiles(accountId, { id, time: "09:30", timeZone: "UTC", language: "en", targets: profiles.map((profile) => ({ profileId: profile.id })) }, NOW, deps());
    assert.ok(done.ok);
    const reading = await readAccountSchedule(accountId);
    assert.ok(reading.ok);
    assert.deepEqual(reading.schedule.posts.map((post) => post.imageUrl), [photo, photo, photo]);
  });
});
