import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import type { GooglePost } from "@/platform/google-business/local-posts";
import type { PublishResult } from "@/platform/google-business/local-posts-api";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "post-scheduler-"));
process.env.DATABASE_URL = `file:${path.join(directory, "scheduler.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { cancelSchedule, runDuePosts, schedulePost, scheduleOf } = await import("./scheduler");
const { replaceJobReporter } = await import("@/platform/observability/jobs");
const { changeAccountSchedule, readAccountSchedule } = await import("./schedule");
const { dirPosts } = await import("../archive");
const { readPublications, recordPublication } = await import("../published");
const { CLAIM_MS } = await import("../schedule-rules");
type Post = import("../model").Post;

const NOW = new Date("2027-03-01T12:00:00Z");
const connected = async () => true;
const minutes = (date: Date, n: number) => new Date(date.getTime() + n * 60_000);

let serial = 0;

async function accountWithDraft(day = "2027-03-10", type = "novidade") {
  serial += 1;
  const created = await db.account.create({ data: { name: `Scheduler ${serial}` } });
  await db.googleProfile.create({ data: { accountId: created.id, name: `Bakery ${serial}`, source: "google_empresa", googleLocation: `accounts/${serial}/locations/1`, favorite: true } });
  const id = `post-${serial}`;
  const result = await changeAccountSchedule(created.id, { tipo: "criar", id, postType: type, titulo: "Sourdough on Saturday", texto: "Fresh sourdough every Saturday at 7.", dia: day, cta: { tipo: "saber_mais", url: "https://example.com" } });
  assert.ok(result.ok);
  return { accountId: created.id, id };
}

type Call = { accountId: string; language: string; post: Post; target: string };

function google(answer: (call: Call, index: number) => PublishResult, delayMs = 0) {
  const calls: Call[] = [];
  const alerts: Array<{ postId: string; title: string; code: string; detail: string | null }> = [];
  const listing: { posts: GooglePost[] | null } = { posts: [] };
  return {
    calls,
    alerts,
    listing,
    deps: {
      list: async () => listing.posts,
      publish: async (accountId: string, language: string, post: Post, target: string) => {
        const call = { accountId, language, post, target };
        calls.push(call);
        if (delayMs) await new Promise((resolve) => setTimeout(resolve, delayMs));
        return answer(call, calls.length);
      },
      notify: async (_accountId: string, failure: { postId: string; title: string; code: string; detail: string | null }) => {
        alerts.push(failure);
      },
    },
  };
}

const onGoogle = (name: string, texto = "Fresh sourdough every Saturday at 7."): GooglePost => ({ name, tipo: "STANDARD", editavel: true, estado: "LIVE", criadaEm: "2027-03-20T08:00:05Z", link: null, texto, cta: null, ctaUrl: null, imagem: null });
const published = (name: string): PublishResult => ({ ok: true, post: { name, tipo: "STANDARD", editavel: true, estado: "LIVE", criadaEm: null, link: null, texto: "", cta: null, ctaUrl: null, imagem: null } });

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

describe("schedule a post", () => {
  it("approves the draft and stores the UTC time of the local day and time in the chosen zone", async () => {
    const { accountId, id } = await accountWithDraft();
    const result = await schedulePost(accountId, { id, time: "09:00", timeZone: "America/Sao_Paulo", language: "pt-BR" }, NOW, connected);
    assert.ok(result.ok);
    assert.equal(result.post.fase, "aprovado");
    const row = await scheduleOf(accountId, id);
    assert.equal(row?.state, "scheduled");
    assert.equal(row?.publishAt, "2027-03-10T12:00:00.000Z");
    assert.deepEqual([row?.localDay, row?.localTime, row?.timeZone], ["2027-03-10", "09:00", "America/Sao_Paulo"]);
    const reading = await readAccountSchedule(accountId);
    assert.ok(reading.ok);
    assert.equal(reading.schedule.timeZone, "America/Sao_Paulo");
  });

  it("uses the calendar's time zone when none is sent, and a summer date in New York is four hours behind UTC", async () => {
    const { accountId, id } = await accountWithDraft("2027-07-01");
    await changeAccountSchedule(accountId, { tipo: "fuso", timeZone: "America/New_York" });
    assert.ok((await schedulePost(accountId, { id, time: "09:00", language: "en" }, NOW, connected)).ok);
    assert.equal((await scheduleOf(accountId, id))?.publishAt, "2027-07-01T13:00:00.000Z");
  });

  it("refuses without Google, in the past, with a bad zone, and moves only a draft or a waiting scheduled post to another day", async () => {
    const { accountId, id } = await accountWithDraft("2027-03-10");
    assert.deepEqual(await schedulePost(accountId, { id, time: "09:00", timeZone: "UTC", language: "en" }, NOW, async () => false), { ok: false, error: "google" });
    assert.deepEqual(await schedulePost(accountId, { id, time: "09:00", timeZone: "UTC", day: "2027-02-01", language: "en" }, NOW, connected), { ok: false, error: "passado" });
    assert.deepEqual(await schedulePost(accountId, { id, time: "09:00", timeZone: "Moon/Base", language: "en" }, NOW, connected), { ok: false, error: "fuso" });
    assert.deepEqual(await schedulePost(accountId, { id, time: "9h", timeZone: "UTC", language: "en" }, NOW, connected), { ok: false, error: "hora" });
    assert.ok((await schedulePost(accountId, { id, time: "10:30", timeZone: "UTC", day: "2027-03-12", language: "en" }, NOW, connected)).ok);
    assert.equal((await scheduleOf(accountId, id))?.publishAt, "2027-03-12T10:30:00.000Z");
    assert.deepEqual(await cancelSchedule(accountId, id), { ok: true });
    assert.deepEqual(await schedulePost(accountId, { id, time: "10:30", timeZone: "UTC", day: "2027-03-13", language: "en" }, NOW, connected), { ok: false, error: "reabrirAntes" });
  });

  it("moves a waiting scheduled post to another day and time, and keeps it where it is once it failed", async () => {
    const { accountId, id } = await accountWithDraft("2027-03-10");
    assert.ok((await schedulePost(accountId, { id, time: "09:30", timeZone: "America/Sao_Paulo", language: "pt-BR" }, NOW, connected)).ok);
    const moved = await schedulePost(accountId, { id, time: "15:30", day: "2027-03-12", timeZone: "America/Sao_Paulo", language: "pt-BR" }, NOW, connected);
    assert.ok(moved.ok);
    assert.equal(moved.post.dia, "2027-03-12");
    const row = await scheduleOf(accountId, id);
    assert.deepEqual([row?.state, row?.localDay, row?.localTime, row?.publishAt], ["scheduled", "2027-03-12", "15:30", "2027-03-12T18:30:00.000Z"]);
    const reading = await readAccountSchedule(accountId);
    assert.ok(reading.ok);
    assert.deepEqual([reading.schedule.posts.find((post) => post.id === id)?.dia, reading.schedule.posts.find((post) => post.id === id)?.fase], ["2027-03-12", "aprovado"]);
    assert.deepEqual(await schedulePost(accountId, { id, time: "15:30", day: "2027-02-12", timeZone: "America/Sao_Paulo", language: "pt-BR" }, NOW, connected), { ok: false, error: "passado" });
    assert.equal((await readAccountSchedule(accountId)).ok && (await scheduleOf(accountId, id))?.localDay, "2027-03-12");
    await db.scheduledPost.updateMany({ where: { accountId, postId: id }, data: { status: "failed" } });
    assert.deepEqual(await schedulePost(accountId, { id, time: "15:30", day: "2027-03-14", timeZone: "America/Sao_Paulo", language: "pt-BR" }, NOW, connected), { ok: false, error: "reabrirAntes" });
  });
});

describe("the cron scheduler", () => {
  it("publishes a due post exactly once when runs overlap", async () => {
    const { accountId, id } = await accountWithDraft("2027-03-02");
    assert.ok((await schedulePost(accountId, { id, time: "08:00", timeZone: "UTC", language: "pt-BR" }, NOW, connected)).ok);
    const mock = google(() => published("accounts/1/locations/2/localPosts/99"), 40);
    const early = await runDuePosts(new Date("2027-03-02T07:59:00Z"), mock.deps);
    assert.equal(early.due, 0);
    const due = new Date("2027-03-02T08:00:30Z");
    const runs = await Promise.all([runDuePosts(due, mock.deps), runDuePosts(due, mock.deps), runDuePosts(due, mock.deps)]);
    assert.equal(mock.calls.filter((call) => call.post.id === id).length, 1);
    assert.equal(runs.reduce((sum, run) => sum + run.published, 0), 1);
    assert.equal(mock.calls[0].target, "novo");
    assert.equal(mock.calls[0].language, "pt-BR");
    const row = await scheduleOf(accountId, id);
    assert.equal(row?.state, "published");
    assert.equal(row?.googleName, "accounts/1/locations/2/localPosts/99");
    assert.equal((await readPublications(dirPosts(), accountId))[id]?.googleName, "accounts/1/locations/2/localPosts/99");
    const later = await runDuePosts(new Date("2027-03-02T09:00:00Z"), mock.deps);
    assert.equal(later.published, 0);
    assert.equal(mock.calls.length, 1);
  });

  it("retries Google outages with backoff, then marks the post failed and alerts once", async () => {
    const { accountId, id } = await accountWithDraft("2027-03-03");
    assert.ok((await schedulePost(accountId, { id, time: "08:00", timeZone: "UTC", language: "en" }, NOW, connected)).ok);
    const mock = google(() => ({ ok: false, erro: "indisponivel" }));
    const first = new Date("2027-03-03T08:01:00Z");
    assert.equal((await runDuePosts(first, mock.deps)).retried, 1);
    let row = await scheduleOf(accountId, id);
    assert.deepEqual([row?.state, row?.attempts, row?.nextAttemptAt], ["scheduled", 1, minutes(first, 5).toISOString()]);
    assert.equal((await runDuePosts(minutes(first, 4), mock.deps)).due, 0);
    assert.equal((await runDuePosts(minutes(first, 5), mock.deps)).retried, 1);
    row = await scheduleOf(accountId, id);
    assert.deepEqual([row?.attempts, row?.nextAttemptAt], [2, minutes(first, 20).toISOString()]);
    assert.equal((await runDuePosts(minutes(first, 20), mock.deps)).failed, 1);
    row = await scheduleOf(accountId, id);
    assert.deepEqual([row?.state, row?.attempts, row?.errorCode], ["failed", 3, "indisponivel"]);
    assert.equal(mock.calls.length, 3);
    assert.deepEqual(mock.alerts, [{ postId: id, title: "Sourdough on Saturday", code: "indisponivel", detail: null }]);
    assert.equal((await runDuePosts(minutes(first, 60), mock.deps)).due, 0);
    assert.equal(mock.alerts.length, 1);
  });

  it("reports a publish call that throws, with the job and the account, and retries it like an outage", async () => {
    const sent: Array<{ error: unknown; tags: Record<string, string> | undefined }> = [];
    const restore = replaceJobReporter(async (error, ctx) => {
      sent.push({ error, tags: ctx.tags });
    });
    try {
      const { accountId, id } = await accountWithDraft("2027-03-06");
      assert.ok((await schedulePost(accountId, { id, time: "08:00", timeZone: "UTC", language: "en" }, NOW, connected)).ok);
      const failure = new TypeError("boom");
      const mock = google(() => {
        throw failure;
      });
      assert.equal((await runDuePosts(new Date("2027-03-06T08:01:00Z"), mock.deps)).retried, 1);
      assert.deepEqual(sent, [{ error: failure, tags: { job: "scheduled-posts", account_id: accountId } }]);
      assert.deepEqual(await cancelSchedule(accountId, id), { ok: true });
    } finally {
      restore();
    }
  });

  it("marks a refused post failed at once with Google's text", async () => {
    const { accountId, id } = await accountWithDraft("2027-03-04", "oferta");
    assert.ok((await schedulePost(accountId, { id, time: "08:00", timeZone: "UTC", language: "en" }, NOW, connected)).ok);
    const mock = google(() => ({ ok: false, erro: "recusado", detalhe: "Request contains an invalid argument." }));
    assert.equal((await runDuePosts(new Date("2027-03-04T08:00:00Z"), mock.deps)).failed, 1);
    const row = await scheduleOf(accountId, id);
    assert.deepEqual([row?.state, row?.attempts, row?.errorCode, row?.errorText], ["failed", 1, "recusado", "Request contains an invalid argument."]);
    assert.equal(mock.alerts[0]?.detail, "Request contains an invalid argument.");
    assert.ok((await schedulePost(accountId, { id, time: "09:00", timeZone: "UTC", language: "en" }, NOW, connected)).ok);
    assert.deepEqual([(await scheduleOf(accountId, id))?.state, (await scheduleOf(accountId, id))?.attempts], ["scheduled", 0]);
  });

  it("gives up on an attempt that stopped mid-way instead of risking a second post", async () => {
    const { accountId, id } = await accountWithDraft("2027-03-05");
    assert.ok((await schedulePost(accountId, { id, time: "08:00", timeZone: "UTC", language: "en" }, NOW, connected)).ok);
    const at = new Date("2027-03-05T08:00:00Z");
    await db.scheduledPost.updateMany({ where: { accountId, postId: id }, data: { status: "publishing", claimedUntil: minutes(at, CLAIM_MS / 60_000) } });
    const mock = google(() => published("never"));
    assert.equal((await runDuePosts(minutes(at, 1), mock.deps)).stopped, 0);
    const summary = await runDuePosts(minutes(at, 10), mock.deps);
    assert.equal(summary.stopped, 1);
    assert.equal(mock.calls.filter((call) => call.post.id === id).length, 0);
    assert.deepEqual(mock.alerts.map((alert) => [alert.postId, alert.code]), [[id, "interrompido"]]);
    assert.deepEqual([(await scheduleOf(accountId, id))?.state, (await scheduleOf(accountId, id))?.errorCode], ["failed", "interrompido"]);
  });

  it("drops the schedule when the post is reopened or deleted, and cancels on request", async () => {
    const { accountId, id } = await accountWithDraft("2027-03-06");
    assert.ok((await schedulePost(accountId, { id, time: "08:00", timeZone: "UTC", language: "en" }, NOW, connected)).ok);
    await changeAccountSchedule(accountId, { tipo: "reabrir", id });
    assert.equal(await scheduleOf(accountId, id), null);
    assert.ok((await schedulePost(accountId, { id, time: "08:00", timeZone: "UTC", language: "en" }, NOW, connected)).ok);
    assert.deepEqual(await cancelSchedule(accountId, id), { ok: true });
    assert.equal(await scheduleOf(accountId, id), null);
    const reading = await readAccountSchedule(accountId);
    assert.ok(reading.ok);
    assert.equal(reading.schedule.posts.find((post) => post.id === id)?.fase, "aprovado");
    assert.deepEqual(await cancelSchedule(accountId, id), { ok: false, error: "fora" });
    assert.ok((await schedulePost(accountId, { id, time: "08:00", timeZone: "UTC", language: "en" }, NOW, connected)).ok);
    await changeAccountSchedule(accountId, { tipo: "apagar", id });
    assert.equal(await scheduleOf(accountId, id), null);
  });

  it("edits the Google post a reopened post already has, and counts an unchanged one as published", async () => {
    const { accountId, id } = await accountWithDraft("2027-03-07");
    await recordPublication(dirPosts(), accountId, id, { at: "2027-03-01T10:00:00.000Z", googleName: "accounts/1/locations/2/localPosts/5" });
    assert.ok((await schedulePost(accountId, { id, time: "08:00", timeZone: "UTC", language: "en" }, NOW, connected)).ok);
    const mock = google(() => ({ ok: false, erro: "nada_mudou" }));
    assert.equal((await runDuePosts(new Date("2027-03-07T08:00:00Z"), mock.deps)).published, 1);
    assert.equal(mock.calls[0].target, "accounts/1/locations/2/localPosts/5");
    assert.equal((await scheduleOf(accountId, id))?.state, "published");
    assert.deepEqual(await schedulePost(accountId, { id, time: "09:00", timeZone: "UTC", language: "en" }, NOW, connected), { ok: false, error: "publicado" });
  });
});

describe("an attempt that Google never answered", () => {
  const DUE = new Date("2027-03-20T08:00:00Z");
  const NAME = "accounts/1/locations/1/localPosts/77";

  async function duePost() {
    await db.scheduledPost.deleteMany({});
    const made = await accountWithDraft("2027-03-20");
    assert.ok((await schedulePost(made.accountId, { id: made.id, time: "08:00", timeZone: "UTC", language: "en" }, NOW, connected)).ok);
    return made;
  }

  async function lostAnswer() {
    const made = await duePost();
    const mock = google((_call, index) => (index === 1 ? { ok: false, erro: "indisponivel" } : published("accounts/1/locations/1/localPosts/second")));
    assert.equal((await runDuePosts(DUE, mock.deps)).retried, 1);
    return { ...made, mock };
  }

  async function assertPublishedAs(accountId: string, id: string, name: string) {
    const row = await scheduleOf(accountId, id);
    assert.deepEqual([row?.state, row?.googleName, row?.errorCode], ["published", name, null]);
    assert.equal((await readPublications(dirPosts(), accountId))[id]?.googleName, name);
  }

  it("takes the post that is already on Google instead of sending a second one", async () => {
    const { accountId, id, mock } = await lostAnswer();
    mock.listing.posts = [onGoogle(NAME, "Fresh sourdough  every Saturday\nat 7.")];
    assert.equal((await runDuePosts(minutes(DUE, 5), mock.deps)).published, 1);
    assert.equal(mock.calls.length, 1);
    await assertPublishedAs(accountId, id, NAME);
  });

  it("sends it again when Google does not have it", async () => {
    const { accountId, id, mock } = await lostAnswer();
    mock.listing.posts = [onGoogle(NAME, "Another text"), { ...onGoogle("accounts/1/locations/1/localPosts/old"), criadaEm: "2020-01-01T08:00:00Z" }];
    assert.equal((await runDuePosts(minutes(DUE, 5), mock.deps)).published, 1);
    assert.equal(mock.calls.length, 2);
    await assertPublishedAs(accountId, id, "accounts/1/locations/1/localPosts/second");
  });

  it("does not take the Google post of another calendar post with the same text", async () => {
    const { accountId, id, mock } = await lostAnswer();
    await recordPublication(dirPosts(), accountId, "other-post", { at: DUE.toISOString(), googleName: NAME });
    mock.listing.posts = [onGoogle(NAME)];
    await runDuePosts(minutes(DUE, 5), mock.deps);
    assert.equal(mock.calls.length, 2);
    await assertPublishedAs(accountId, id, "accounts/1/locations/1/localPosts/second");
  });

  it("sends nothing while Google does not say what it has, also after the owner schedules it again", async () => {
    const { accountId, id, mock } = await lostAnswer();
    mock.listing.posts = null;
    assert.equal((await runDuePosts(minutes(DUE, 5), mock.deps)).retried, 1);
    assert.equal((await runDuePosts(minutes(DUE, 20), mock.deps)).failed, 1);
    assert.ok((await schedulePost(accountId, { id, time: "09:00", timeZone: "UTC", language: "en" }, minutes(DUE, 25), connected)).ok);
    mock.listing.posts = [onGoogle(NAME)];
    assert.equal((await runDuePosts(minutes(DUE, 60), mock.deps)).published, 1);
    assert.equal(mock.calls.length, 1);
    await assertPublishedAs(accountId, id, NAME);
  });

  it("publishes an attempt that stopped mid-way when its post is on Google, without an alert", async () => {
    const { accountId, id } = await duePost();
    await db.scheduledPost.updateMany({ where: { accountId, postId: id }, data: { status: "publishing", claimedUntil: minutes(DUE, 5) } });
    const mock = google(() => published("never"));
    mock.listing.posts = [onGoogle(NAME)];
    const summary = await runDuePosts(minutes(DUE, 10), mock.deps);
    assert.deepEqual([summary.stopped, summary.published, mock.calls.length, mock.alerts.length], [0, 1, 0, 0]);
    await assertPublishedAs(accountId, id, NAME);
  });
});
