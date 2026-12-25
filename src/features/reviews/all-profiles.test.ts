import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import type { AiAnswer } from "@/platform/ai/text";
import type { ReviewInput } from "@/platform/google-business/replies-api";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "all-profiles-"));
process.env.DATABASE_URL = `file:${path.join(directory, "reviews.db")}`;
delete process.env.BILLING;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { LocalPostsError } = await import("@/platform/google-business/local-posts-api");
const { syncInbox } = await import("./inbox/inbox-sync");
const { inboxProfiles, listInbox } = await import("./inbox/inbox-store");
const { draftMany } = await import("./bulk-drafts");
const { approveMany } = await import("./bulk-publish");
const { EMPTY_FILTER, mayReply } = await import("./inbox/inbox");
const { LOCATION_GAP_MS } = await import("./sync/throttle");

type LocationsGoogle = import("@/platform/google-business/replies").LocationsGoogle;

const LOCATIONS = ["accounts/9/locations/centro", "accounts/9/locations/norte", "accounts/9/locations/sul"];

function review(location: string, id: string, stars: number, text: string, day: string, reply: string | null = null): ReviewInput {
  return { id: `${location}/reviews/${id}`, autor: `Client ${id}`, estrelas: stars, texto: text, criadaEm: `${day}T10:00:00Z`, respostaGoogle: reply };
}

function mockGoogle(data: Record<string, ReviewInput[]>, options: { failList?: Record<string, Error>; failReply?: Record<string, Error>; delayMs?: number } = {}) {
  const lists: string[] = [];
  const replies: Array<{ location: string; name: string; text: string }> = [];
  const google: LocationsGoogle = {
    list: async (location) => {
      lists.push(location);
      const failure = options.failList?.[location];
      if (failure) throw failure;
      return data[location] ?? [];
    },
    read: async (location, name) => data[location]!.find((item) => item.id === name)!,
    reply: async (location, name, text) => {
      if (options.delayMs) await new Promise((resolve) => setTimeout(resolve, options.delayMs));
      const failure = options.failReply?.[name];
      if (failure) throw failure;
      replies.push({ location, name, text });
      return text;
    },
  };
  return { lists, replies, open: async <T,>(_accountId: string, run: (g: LocationsGoogle) => Promise<T>) => run(google) };
}

let clock = Date.parse("2027-01-10T12:00:00Z");
const instantPace = { wait: async () => undefined };
const syncDeps = (open: ReturnType<typeof mockGoogle>["open"]) => ({ open, pace: instantPace, now: () => new Date(clock) });

let serial = 0;

async function account(balance = 20) {
  serial += 1;
  const created = await db.account.create({ data: { name: `Agency ${serial}` } });
  const names = ["Bakery Centro", "Bakery Norte", "Bakery Sul"];
  const profiles = [];
  for (const [index, location] of LOCATIONS.entries()) {
    profiles.push(await db.googleProfile.create({ data: { accountId: created.id, name: names[index]!, source: "google_empresa", googleLocation: location, favorite: index === 0 } }));
  }
  await db.creditBalance.create({ data: { accountId: created.id, balance } });
  return { accountId: created.id, profiles };
}

const DATA: Record<string, ReviewInput[]> = {
  [LOCATIONS[0]!]: [review(LOCATIONS[0]!, "c1", 5, "Best croissant in town", "2027-01-05"), review(LOCATIONS[0]!, "c2", 2, "Slow service", "2027-01-03"), review(LOCATIONS[0]!, "c3", 4, "Good coffee", "2026-12-20", "Thank you")],
  [LOCATIONS[1]!]: [review(LOCATIONS[1]!, "n1", 5, "Lovely staff", "2027-01-08"), review(LOCATIONS[1]!, "n2", 4, "", "2027-01-02")],
  [LOCATIONS[2]!]: [review(LOCATIONS[2]!, "s1", 1, "Cold bread", "2027-01-09")],
};

const answer = (text: string): AiAnswer => ({ ok: true, text, inputTokens: 5, outputTokens: 5 });
const aiDeps = (ask: (user: string) => AiAnswer) => {
  const calls: Array<{ system: string; user: string }> = [];
  return {
    calls,
    deps: {
      config: { provider: "anthropic" as const, apiKey: "test", model: "test" },
      ask: async (_config: unknown, request: { system: string; user: string; maxTokens: number }) => {
        calls.push(request);
        return ask(request.user);
      },
      now: () => new Date(clock),
    },
  };
};

const balanceOf = async (accountId: string) => (await db.creditBalance.findUniqueOrThrow({ where: { accountId } })).balance;

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

describe("all-profiles reviews sync", () => {
  it("fetches every connected location with the same connection and keeps the profile of each review", async () => {
    const { accountId, profiles } = await account();
    const google = mockGoogle(DATA);
    const done = await syncInbox(accountId, {}, syncDeps(google.open));
    assert.ok(done.ok);
    assert.equal(done.synced, 3);
    assert.equal(done.reviews, 6);
    assert.deepEqual(google.lists.sort(), [...LOCATIONS].sort());
    const page = await listInbox(accountId, await inboxProfiles(accountId), EMPTY_FILTER, { offset: 0, limit: 50 });
    assert.equal(page.total, 6);
    assert.deepEqual(page.rows.map((row) => row.id.split("/").at(-1)), ["s1", "n1", "c1", "c2", "n2", "c3"]);
    assert.equal(page.rows[0]!.profileName, "Bakery Sul");
    assert.equal(page.rows[0]!.profileId, profiles[2]!.id);
  });

  it("does not call Google again for a location fetched less than 10 minutes ago", async () => {
    const { accountId } = await account();
    const first = mockGoogle(DATA);
    await syncInbox(accountId, {}, syncDeps(first.open));
    const second = mockGoogle(DATA);
    clock += 5 * 60_000;
    const again = await syncInbox(accountId, {}, syncDeps(second.open));
    assert.ok(again.ok);
    assert.equal(second.lists.length, 0);
    assert.ok(again.locations.every((item) => item.status === "waiting" && item.until));
    clock += 6 * 60_000;
    const later = await syncInbox(accountId, {}, syncDeps(second.open));
    assert.ok(later.ok);
    assert.equal(second.lists.length, 3);
  });

  it("stops the run when Google limits requests and backs that location off", async () => {
    const { accountId } = await account();
    const google = mockGoogle(DATA, { failList: { [LOCATIONS[0]!]: new LocalPostsError("limite") } });
    const done = await syncInbox(accountId, {}, syncDeps(google.open));
    assert.ok(done.ok);
    assert.equal(google.lists.length, 1);
    const byLocation = Object.fromEntries(done.locations.map((item) => [item.location, item]));
    assert.equal(byLocation[LOCATIONS[0]!]!.status, "failed");
    assert.equal(byLocation[LOCATIONS[0]!]!.error, "limite");
    assert.equal(byLocation[LOCATIONS[1]!]!.status, "stopped");
    const mark = await db.reviewSync.findUniqueOrThrow({ where: { accountId_location: { accountId, location: LOCATIONS[0]! } } });
    assert.equal(mark.failures, 1);
    assert.ok(mark.nextAllowedAt && mark.nextAllowedAt.getTime() > clock);
  });

  it("keeps going past a location Google refuses, and reports a dropped connection as g_token", async () => {
    const { accountId } = await account();
    const google = mockGoogle(DATA, { failList: { [LOCATIONS[1]!]: new LocalPostsError("permissao") } });
    const done = await syncInbox(accountId, {}, syncDeps(google.open));
    assert.ok(done.ok);
    assert.equal(done.synced, 2);
    const other = await account();
    const dropped = mockGoogle(DATA, { failList: { [LOCATIONS[0]!]: new LocalPostsError("token") } });
    assert.deepEqual(await syncInbox(other.accountId, {}, syncDeps(dropped.open)), { ok: false, codigo: "g_token" });
  });

  it("fetches only the profiles a restricted role may see", async () => {
    const { accountId, profiles } = await account();
    const google = mockGoogle(DATA);
    const done = await syncInbox(accountId, { allowed: [profiles[1]!.id] }, syncDeps(google.open));
    assert.ok(done.ok);
    assert.deepEqual(google.lists, [LOCATIONS[1]]);
  });
});

describe("all-profiles filters", () => {
  it("filters by profile, rating, reply, stage and date, and pages", async () => {
    const { accountId, profiles } = await account();
    await syncInbox(accountId, {}, syncDeps(mockGoogle(DATA).open));
    const all = await inboxProfiles(accountId);
    const total = async (filter: Partial<typeof EMPTY_FILTER>) => (await listInbox(accountId, all, { ...EMPTY_FILTER, ...filter }, { offset: 0, limit: 50 })).total;
    assert.equal(await total({ profileId: profiles[0]!.id }), 3);
    assert.equal(await total({ stars: [4, 5] }), 4);
    assert.equal(await total({ replied: true }), 1);
    assert.equal(await total({ replied: false }), 5);
    assert.equal(await total({ states: ["awaiting"] }), 0);
    assert.equal(await total({ since: new Date("2027-01-05T00:00:00Z"), until: new Date("2027-01-09T00:00:00Z") }), 2);
    const second = await listInbox(accountId, all, EMPTY_FILTER, { offset: 4, limit: 4 });
    assert.equal(second.total, 6);
    assert.equal(second.rows.length, 2);
    const restricted = await listInbox(accountId, all.filter((profile) => profile.id === profiles[2]!.id), EMPTY_FILTER, { offset: 0, limit: 50 });
    assert.deepEqual(restricted.rows.map((row) => row.profileName), ["Bakery Sul"]);
  });
});

async function syncedAccount(balance = 20) {
  const created = await account(balance);
  await syncInbox(created.accountId, {}, syncDeps(mockGoogle(DATA).open));
  return { ...created, all: await inboxProfiles(created.accountId) };
}

const name = (location: number, id: string) => `${LOCATIONS[location]}/reviews/${id}`;

describe("bulk AI drafts", () => {
  it("charges one credit per draft, refunds the drafts the AI could not write, and queues the rest", async () => {
    const { accountId, all } = await syncedAccount(10);
    const ai = aiDeps((user) => (user.includes("Lovely staff") ? { ok: false, failure: "unavailable", detail: "down" } : answer("Thank you for the kind words, we hope to see you again soon.")));
    const done = await draftMany(accountId, all, { names: [name(0, "c1"), name(1, "n1"), name(2, "s1")], language: "en", expectedCredits: 3 }, "bulk-key-1", ai.deps);
    assert.ok(done.ok);
    assert.equal(done.drafted, 2);
    assert.equal(done.failed, 1);
    assert.equal(done.charged, 2);
    assert.equal(done.refunded, 1);
    assert.equal(await balanceOf(accountId), 8);
    const movements = await db.creditMovement.findMany({ where: { accountId }, select: { type: true, credits: true, item: true } });
    assert.equal(movements.filter((m) => m.type === "gasto").length, 3);
    assert.deepEqual(movements.filter((m) => m.type === "reembolso"), [{ type: "reembolso", credits: 1, item: "rascunhoIaNossa" }]);
    const states = Object.fromEntries((await db.profileReview.findMany({ where: { accountId, reviewName: { in: [name(0, "c1"), name(1, "n1"), name(2, "s1")] } } })).map((row) => [row.reviewName, row.state]));
    assert.deepEqual(states, { [name(0, "c1")]: "awaiting", [name(1, "n1")]: "none", [name(2, "s1")]: "awaiting" });
    assert.ok(ai.calls.some((call) => call.system.includes("Bakery Sul")), "the prompt names the profile of the review");
  });

  it("refuses to run when the cost shown before the run does not match", async () => {
    const { accountId, all } = await syncedAccount(10);
    const ai = aiDeps(() => answer("Thanks a lot for coming by, see you soon."));
    assert.deepEqual(await draftMany(accountId, all, { names: [name(0, "c1"), name(1, "n1")], language: "en", expectedCredits: 1 }, "bulk-key-2", ai.deps), { ok: false, codigo: "confirmar" });
    assert.equal(ai.calls.length, 0);
    assert.equal(await balanceOf(accountId), 10);
  });

  it("a double submit charges each review once and writes one draft", async () => {
    const { accountId, all } = await syncedAccount(10);
    const ai = aiDeps(() => answer("Thanks a lot for coming by, see you soon."));
    const names = [name(0, "c1"), name(1, "n1"), name(2, "s1")];
    const [first, second] = await Promise.all([draftMany(accountId, all, { names, language: "en" }, "same-key", ai.deps), draftMany(accountId, all, { names, language: "en" }, "same-key", ai.deps)]);
    assert.ok(first.ok && second.ok);
    assert.equal(first.drafted + second.drafted, 3);
    assert.equal(first.charged + second.charged, 3);
    assert.equal(ai.calls.length, 3);
    assert.equal(await balanceOf(accountId), 7);
  });

  it("stops charging when the balance runs out and leaves those reviews without a draft", async () => {
    const { accountId, all } = await syncedAccount(1);
    const ai = aiDeps(() => answer("Thanks a lot for coming by, see you soon."));
    const done = await draftMany(accountId, all, { names: [name(0, "c1"), name(1, "n1")], language: "en" }, "low-balance", ai.deps);
    assert.ok(done.ok);
    assert.equal(done.drafted, 1);
    assert.deepEqual(done.results.filter((item) => item.status === "failed").map((item) => item.code), ["saldo"]);
    assert.equal(await balanceOf(accountId), 0);
  });

  it("skips a review that already has a reply on Google or belongs to a hidden profile", async () => {
    const { accountId, all, profiles } = await syncedAccount(10);
    const ai = aiDeps(() => answer("Thanks a lot for coming by, see you soon."));
    const visible = all.filter((profile) => profile.id !== profiles[2]!.id);
    const done = await draftMany(accountId, visible, { names: [name(0, "c3"), name(2, "s1")], language: "en" }, "skip-key", ai.deps);
    assert.ok(done.ok);
    assert.deepEqual(done.results.map((item) => [item.status, item.code]), [["skipped", "fase"], ["skipped", "nao_encontrada"]]);
    assert.equal(await balanceOf(accountId), 10);
  });
});

async function withDrafts() {
  const created = await syncedAccount(10);
  const ai = aiDeps((user) => answer(`Thank you, ${user.split("\n")[0]!.replace("Reviewer: ", "")}, for your visit.`));
  const names = [name(0, "c1"), name(1, "n1"), name(2, "s1")];
  const done = await draftMany(created.accountId, created.all, { names, language: "en" }, "drafts", ai.deps);
  assert.ok(done.ok && done.drafted === 3);
  return { ...created, names };
}

const publishDeps = (open: ReturnType<typeof mockGoogle>["open"], perRun = 20) => ({ open, pace: instantPace, now: () => new Date(clock), perRun });

describe("bulk approval", () => {
  it("publishes each approved reply to its own location, with the edited text", async () => {
    const { accountId, all, names } = await withDrafts();
    const google = mockGoogle(DATA);
    const done = await approveMany(accountId, all, [{ id: names[0]! }, { id: names[1]!, text: "Edited: thanks for the visit." }, { id: names[2]! }], publishDeps(google.open));
    assert.ok(done.ok);
    assert.equal(done.published, 3);
    assert.deepEqual(google.replies.map((reply) => reply.location), [LOCATIONS[0], LOCATIONS[1], LOCATIONS[2]]);
    assert.equal(google.replies[1]!.text, "Edited: thanks for the visit.");
    const row = await db.profileReview.findFirstOrThrow({ where: { accountId, reviewName: names[1]! } });
    assert.equal(row.state, "published");
    assert.equal(row.googleReply, "Edited: thanks for the visit.");
  });

  it("posts each reply once when the approval is sent twice at the same time and again later", async () => {
    const { accountId, all, names } = await withDrafts();
    const google = mockGoogle(DATA, { delayMs: 20 });
    const items = names.map((id) => ({ id }));
    const [first, second] = await Promise.all([approveMany(accountId, all, items, publishDeps(google.open)), approveMany(accountId, all, items, publishDeps(google.open))]);
    assert.ok(first.ok && second.ok);
    assert.equal(first.published + second.published, 3);
    assert.equal(google.replies.length, 3);
    assert.deepEqual(new Set(google.replies.map((reply) => reply.name)).size, 3);
    const third = await approveMany(accountId, all, items, publishDeps(google.open));
    assert.ok(third.ok);
    assert.equal(third.skipped, 3);
    assert.equal(google.replies.length, 3);
  });

  it("caps the replies per run and leaves the rest approved for the next run", async () => {
    const { accountId, all, names } = await withDrafts();
    const google = mockGoogle(DATA);
    const items = names.map((id) => ({ id }));
    const first = await approveMany(accountId, all, items, publishDeps(google.open, 2));
    assert.ok(first.ok);
    assert.deepEqual([first.published, first.queued], [2, 1]);
    const left = await db.profileReview.findFirstOrThrow({ where: { accountId, reviewName: names[2]! } });
    assert.equal(left.state, "approved");
    const second = await approveMany(accountId, all, items, publishDeps(google.open, 2));
    assert.ok(second.ok);
    assert.deepEqual([second.published, second.skipped], [1, 2]);
    assert.equal(google.replies.length, 3);
  });

  it("marks a reply Google refuses as failed with Google's message, and stops the run on a Google limit", async () => {
    const { accountId, all, names } = await withDrafts();
    const google = mockGoogle(DATA, { failReply: { [names[0]!]: new LocalPostsError("recusado", "Reply contains a phone number"), [names[1]!]: new LocalPostsError("limite") } });
    const done = await approveMany(accountId, all, names.map((id) => ({ id })), publishDeps(google.open));
    assert.ok(done.ok);
    assert.deepEqual(done.results.map((item) => item.status), ["failed", "queued", "queued"]);
    assert.equal(done.results[0]!.message, "Reply contains a phone number");
    const failed = await db.profileReview.findFirstOrThrow({ where: { accountId, reviewName: names[0]! } });
    assert.deepEqual([failed.state, failed.errorCode, failed.errorText], ["failed", "recusado", "Reply contains a phone number"]);
    assert.equal(google.replies.length, 0);
  });

  it("spaces replies to the same location through the per-location throttle", async () => {
    const { accountId, all } = await syncedAccount(10);
    const ai = aiDeps(() => answer("Thanks a lot for coming by, see you soon."));
    const names = [name(0, "c1"), name(0, "c2"), name(1, "n1")];
    await draftMany(accountId, all, { names, language: "en" }, "throttle", ai.deps);
    let now = 0;
    const stamps: Array<[string, number]> = [];
    const { pacer } = await import("./sync/throttle");
    const pace = pacer({ now: () => now, sleep: async (ms) => void (now += ms) });
    const google = mockGoogle(DATA);
    const open = async <T,>(accountId: string, run: (g: LocationsGoogle) => Promise<T>) =>
      google.open(accountId, (g) => run({ ...g, reply: async (location, review, text) => (stamps.push([location, now]), g.reply(location, review, text)) }));
    const done = await approveMany(accountId, all, names.map((id) => ({ id })), { open, pace, now: () => new Date(clock), perRun: 20 });
    assert.ok(done.ok && done.published === 3);
    const downtown = stamps.filter(([location]) => location === LOCATIONS[0]).map(([, at]) => at);
    assert.ok(downtown[1]! - downtown[0]! >= LOCATION_GAP_MS);
  });

  it("never publishes over a reply that arrived on Google after the draft", async () => {
    const { accountId, all, names } = await withDrafts();
    await db.profileReview.updateMany({ where: { accountId, reviewName: names[0]! }, data: { googleReply: "Answered on the phone app" } });
    const google = mockGoogle(DATA);
    const done = await approveMany(accountId, all, [{ id: names[0]! }], publishDeps(google.open));
    assert.ok(done.ok);
    assert.deepEqual(done.results.map((item) => [item.status, item.code]), [["skipped", "respondida"]]);
    assert.equal(google.replies.length, 0);
  });

  it("publishes a text that came without a draft only for a caller that writes its own replies", async () => {
    const { accountId, all } = await syncedAccount();
    const google = mockGoogle(DATA);
    const id = name(0, "c1");
    const items = [{ id, text: "Thanks for the visit." }];
    const refused = await approveMany(accountId, all, items, publishDeps(google.open));
    assert.ok(refused.ok && refused.results[0]!.code === "fase");
    const withoutText = await approveMany(accountId, all, [{ id }], { ...publishDeps(google.open), ownText: true });
    assert.ok(withoutText.ok && withoutText.results[0]!.code === "fase");
    assert.equal(google.replies.length, 0);
    const done = await approveMany(accountId, all, items, { ...publishDeps(google.open), ownText: true });
    assert.ok(done.ok && done.published === 1);
    const again = await approveMany(accountId, all, items, { ...publishDeps(google.open), ownText: true });
    assert.ok(again.ok && again.skipped === 1);
    assert.deepEqual(google.replies.map((reply) => reply.text), ["Thanks for the visit."]);
  });
});

describe("team roles", () => {
  it("only roles that may reply can approve and publish", () => {
    assert.equal(mayReply("dono", "CLIENT_ADMIN"), true);
    assert.equal(mayReply("gerente", "CLIENT_ADMIN"), true);
    assert.equal(mayReply("analista", "SUPER_ADMIN"), true);
    assert.equal(mayReply("leitor", "CLIENT_ADMIN"), false);
    assert.equal(mayReply("dono", null), false);
  });

  it("a restricted role publishes only the reviews of the profiles released to it", async () => {
    const { accountId, all, names, profiles } = await withDrafts();
    const google = mockGoogle(DATA);
    const released = all.filter((profile) => profile.id === profiles[1]!.id);
    const done = await approveMany(accountId, released, names.map((id) => ({ id })), publishDeps(google.open));
    assert.ok(done.ok);
    assert.deepEqual(done.results.map((item) => item.status), ["skipped", "published", "skipped"]);
    assert.deepEqual(google.replies.map((reply) => reply.location), [LOCATIONS[1]]);
  });
});
