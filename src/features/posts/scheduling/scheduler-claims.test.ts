import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, beforeEach, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import type { PublishResult } from "@/platform/google-business/local-posts-api";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "scheduler-claims-"));
process.env.DATABASE_URL = `file:${path.join(directory, "claims.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { replaceJobReporter } = await import("@/platform/observability/jobs");
const { runDuePosts, schedulePost, scheduleOf } = await import("./scheduler");
const { changeAccountSchedule } = await import("./schedule");
const { dirPosts } = await import("../archive");
const { readPublications, recordPublication } = await import("../published");

const NOW = new Date("2027-03-01T12:00:00Z");
const DUE = new Date("2027-03-20T08:30:00Z");
const NAME = "accounts/1/locations/1/localPosts/77";
const seconds = (n: number) => new Date(DUE.getTime() + n * 1000);
const connected = async () => true;
const published = (name = NAME): PublishResult => ({ ok: true, post: { name, type: "STANDARD", editable: true, state: "LIVE", createdAt: null, link: null, text: "", cta: null, ctaUrl: null, image: null } });
const refused: PublishResult = { ok: false, error: "recusado", detail: null };

let serial = 0;

async function duePosts(count: number) {
  serial += 1;
  const { id: accountId } = await db.account.create({ data: { name: `Claims ${serial}` } });
  await db.googleProfile.create({ data: { accountId, name: "Bakery", source: "google_empresa", googleLocation: `accounts/${serial}/locations/1`, favorite: true } });
  const ids = Array.from({ length: count }, (_, i) => `post-${serial}-${i}`);
  for (const [i, id] of ids.entries()) {
    assert.ok((await changeAccountSchedule(accountId, { tipo: "criar", id, postType: "novidade", titulo: "Bread", texto: `Fresh bread ${i}.`, dia: "2027-03-20", cta: { tipo: "nenhum" } })).ok);
    assert.ok((await schedulePost(accountId, { id, time: `08:0${i}`, timeZone: "UTC", language: "en" }, NOW, connected)).ok);
  }
  return { accountId, ids };
}

function google(publish: (postId: string) => Promise<PublishResult> | PublishResult) {
  const alerts: string[] = [];
  return { alerts, deps: { list: async () => [], publish: async (_a: string, _l: string, post: { id: string }) => publish(post.id), notify: async (_a: string, failure: { code: string }) => void alerts.push(failure.code) } };
}

function deferred<T>() {
  let resolve!: (value: T) => void;
  const promise = new Promise<T>((done) => (resolve = done));
  return { promise, resolve };
}

const stateOf = async (accountId: string, id: string) => {
  const row = await scheduleOf(accountId, id);
  return row && [row.state, row.errorCode];
};

beforeEach(() => db.scheduledPost.deleteMany({}));

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

describe("the claim of a scheduled post", () => {
  it("lasts five minutes from the moment its own post is taken, not from the start of the batch", async () => {
    const { accountId, ids } = await duePosts(2);
    const sending = deferred<void>();
    const answer = deferred<PublishResult>();
    let clock = DUE;
    const slow = google((id) => {
      if (id === ids[1]) {
        sending.resolve();
        return answer.promise;
      }
      clock = seconds(290);
      return published("accounts/1/locations/1/localPosts/1");
    });
    const batch = runDuePosts(DUE, slow.deps, () => clock);
    await sending.promise;
    const other = google(() => published("never"));
    assert.deepEqual([(await runDuePosts(seconds(301), other.deps)).stopped, other.alerts.length], [0, 0]);
    answer.resolve(published());
    await batch;
    assert.deepEqual(await stateOf(accountId, ids[1]), ["published", null]);
  });

  it("keeps a late refusal of an old attempt away from the attempt that came after it", async () => {
    const { accountId, ids } = await duePosts(1);
    const [first, second] = [deferred<PublishResult>(), deferred<PublishResult>()];
    const [firstSent, secondSent] = [deferred<void>(), deferred<void>()];
    const old = runDuePosts(DUE, google(() => (firstSent.resolve(), first.promise)).deps, () => DUE);
    await firstSent.promise;
    await runDuePosts(seconds(301), google(() => published("never")).deps);
    assert.ok((await schedulePost(accountId, { id: ids[0], time: "08:01", timeZone: "UTC", language: "en" }, NOW, connected)).ok);
    const fresh = runDuePosts(seconds(400), google(() => (secondSent.resolve(), second.promise)).deps, () => seconds(400));
    await secondSent.promise;
    first.resolve(refused);
    await old;
    second.resolve(published());
    await fresh;
    assert.deepEqual(await stateOf(accountId, ids[0]), ["published", null]);
  });

  it("shows a post as published when Google accepts it after its attempt was given up", async () => {
    const { accountId, ids } = await duePosts(1);
    const [sent, answer] = [deferred<void>(), deferred<PublishResult>()];
    const run = runDuePosts(DUE, google(() => (sent.resolve(), answer.promise)).deps, () => DUE);
    await sent.promise;
    await runDuePosts(seconds(301), google(() => published("never")).deps);
    assert.deepEqual(await stateOf(accountId, ids[0]), ["failed", "interrompido"]);
    answer.resolve(published());
    await run;
    assert.deepEqual(await stateOf(accountId, ids[0]), ["published", null]);
  });
});

describe("the files of the calendar", () => {
  it("keeps a post in the queue while the calendar file cannot be read, and publishes it afterwards", async () => {
    const { accountId, ids } = await duePosts(1);
    const file = path.join(dirPosts(), `${accountId}.json`);
    const whole = readFileSync(file, "utf8");
    const reported: unknown[] = [];
    const restore = replaceJobReporter(async (error) => void reported.push(error));
    try {
      writeFileSync(file, whole.slice(0, 20));
      const summary = await runDuePosts(DUE, google(() => published("never")).deps);
      assert.deepEqual([summary.dropped, summary.published, reported.length], [0, 0, 1]);
      const row = await scheduleOf(accountId, ids[0]);
      assert.deepEqual([row?.state, row?.attempts, row?.nextAttemptAt], ["scheduled", 0, seconds(300).toISOString()]);
    } finally {
      restore();
    }
    writeFileSync(file, whole);
    assert.equal((await runDuePosts(seconds(301), google(() => published()).deps)).published, 1);
  });

  it("takes a stopped attempt as published when its post is in the publications file", async () => {
    const { accountId, ids } = await duePosts(1);
    await db.scheduledPost.updateMany({ where: { accountId }, data: { status: "publishing", claimedUntil: DUE } });
    await recordPublication(dirPosts(), accountId, ids[0], { at: DUE.toISOString(), googleName: NAME });
    const mock = google(() => published("never"));
    const summary = await runDuePosts(seconds(301), mock.deps);
    assert.deepEqual([summary.published, summary.stopped, mock.alerts.length], [1, 0, 0]);
    assert.equal((await scheduleOf(accountId, ids[0]))?.googleName, NAME);
  });

  it("has every post in the publications file that the table calls published", async () => {
    const { accountId, ids } = await duePosts(1);
    const file = path.join(dirPosts(), `${accountId}.published.json`);
    rmSync(file, { force: true, recursive: true });
    mkdirSync(file);
    await runDuePosts(DUE, google(() => published()).deps).catch(() => undefined);
    const notRecorded = await stateOf(accountId, ids[0]);
    rmSync(file, { recursive: true });
    assert.equal(notRecorded?.[0], "publishing");
    assert.deepEqual(await readPublications(dirPosts(), accountId), {});
  });
});
