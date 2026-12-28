import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, before, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const requestStub = new URL("./request-stub.ts", import.meta.url).href;

registerHooks({
  resolve: (specifier, context, nextResolve) => {
    if (specifier === "next/headers") return nextResolve(requestStub, context);
    return nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context);
  },
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "account-api-all-profiles-"));
process.env.DATABASE_URL = `file:${path.join(directory, "app.db")}`;
for (const name of ["DATAFORSEO_LOGIN", "DATAFORSEO_PASSWORD", "STRIPE_SECRET_KEY", "OPENMAPSEO_ADMINS", "BILLING", "GOOGLE_REVIEWS_API_URL", "GOOGLE_POSTS_API_URL", "ANTHROPIC_MODEL"]) delete process.env[name];
process.env.APP_SECRET = "s".repeat(40);
process.env.ANTHROPIC_API_KEY = "test-key";

const LOCATIONS = ["accounts/7/locations/centro", "accounts/7/locations/norte", "accounts/7/locations/sul"];
const REVIEWS: Record<string, unknown[]> = {
  [LOCATIONS[0]!]: [
    { name: `${LOCATIONS[0]}/reviews/c1`, starRating: "FIVE", comment: "Best croissant", createTime: "2027-01-05T10:00:00Z", reviewer: { displayName: "Ana" } },
    { name: `${LOCATIONS[0]}/reviews/c2`, starRating: "TWO", comment: "Slow", createTime: "2027-01-03T10:00:00Z", reviewer: { displayName: "Bruno" } },
  ],
  [LOCATIONS[1]!]: [
    { name: `${LOCATIONS[1]}/reviews/n1`, starRating: "FOUR", comment: "Nice staff", createTime: "2027-01-08T10:00:00Z", reviewer: { displayName: "Clara" } },
    { name: `${LOCATIONS[1]}/reviews/n2`, starRating: "FIVE", comment: "Great", createTime: "2026-12-20T10:00:00Z", reviewer: { displayName: "Davi" }, reviewReply: { comment: "Thanks Davi" } },
  ],
  [LOCATIONS[2]!]: [{ name: `${LOCATIONS[2]}/reviews/s1`, starRating: "FIVE", comment: "Warm bread", createTime: "2027-01-09T10:00:00Z", reviewer: { displayName: "Eva" } }],
};
let livePosts: Json[] = [];
const googleCalls: Array<{ method: string; path: string; body: unknown }> = [];

globalThis.fetch = async (input: string | URL | Request, init?: RequestInit) => {
  const url = new URL(String(input));
  const method = init?.method ?? "GET";
  const body = init?.body ? JSON.parse(String(init.body)) : null;
  if (url.hostname === "api.anthropic.com") {
    const user = String((body as { messages: Array<{ content: string }> }).messages[0]!.content);
    const reviewer = /Reviewer: (.*)/.exec(user)?.[1] ?? "friend";
    return new Response(JSON.stringify({ content: [{ type: "text", text: `Thank you, ${reviewer}, we are glad you came by.` }], usage: { input_tokens: 5, output_tokens: 9 } }), { status: 200 });
  }
  if (url.hostname === "mybusiness.googleapis.com") {
    const route = url.pathname.replace(/^\/v4\//, "");
    googleCalls.push({ method, path: route, body });
    if (method === "GET" && route.endsWith("/reviews")) return new Response(JSON.stringify({ reviews: REVIEWS[route.replace(/\/reviews$/, "")] ?? [] }), { status: 200 });
    if (method === "PUT" && route.endsWith("/reply")) return new Response(JSON.stringify({ comment: (body as { comment: string }).comment }), { status: 200 });
    if (method === "GET" && route.endsWith("/localPosts")) return new Response(JSON.stringify({ localPosts: livePosts }), { status: 200 });
    if (method === "POST" && route.endsWith("/localPosts")) return new Response(JSON.stringify({ name: `${route}/p${googleCalls.length}`, topicType: "STANDARD", state: "LIVE", summary: (body as { summary: string }).summary }), { status: 200 });
  }
  return new Response("{}", { status: 404 });
};

execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { actionByName, AccountApiError } = await import("./tools");
const { runAccountAction } = await import("./run");
const { generateAccountKey } = await import("./keys");
const { memoryReplayStore } = await import("./idempotency");
const { encryptSecret } = await import("@/platform/ai/vault");
const { changeAccountSchedule, readAccountSchedule } = await import("@/features/posts/scheduling/schedule");
const { accountReviewsRoot, store } = await import("@/features/reviews/store");

type Json = Record<string, unknown>;
type Key = Awaited<ReturnType<typeof db.accountApiKey.create>>;

let accountId = "";
const profileIds: string[] = [];
const keys: Record<string, Key> = {};
const replay = memoryReplayStore();

async function makeKey(name: string, createdById: string | null, scopes = ["read", "write", "run"]) {
  const generated = generateAccountKey();
  keys[name] = await db.accountApiKey.create({ data: { accountId, name, prefix: generated.prefix, hash: generated.hash, scopes, createdById } });
}

async function call(name: string, args: Json = {}, key = keys.owner!): Promise<Json> {
  const action = actionByName(name);
  assert.ok(action, name);
  return (await runAccountAction({ accountId: key.accountId, key: { ...key, id: `${key.id}:${name}` }, locked: false }, action, args, replay)) as Json;
}

async function runTool(name: string, args: Json, key: Key): Promise<Json> {
  const action = actionByName(name);
  assert.ok(action, name);
  return (await action.run({ accountId: key.accountId, key, locked: false }, action.input.parse(args))) as Json;
}

async function failure(run: Promise<unknown>): Promise<[number, string]> {
  try {
    await run;
  } catch (error) {
    if (error instanceof AccountApiError) return [error.status, error.code];
    throw error;
  }
  return [200, "ok"];
}

before(async () => {
  accountId = (await db.account.create({ data: { name: "Agency with three bakeries" } })).id;
  await db.creditBalance.create({ data: { accountId, balance: 30 } });
  for (const [index, location] of LOCATIONS.entries()) {
    profileIds.push((await db.googleProfile.create({ data: { accountId, name: ["Bakery Centro", "Bakery Norte", "Bakery Sul"][index]!, source: "google_empresa", googleLocation: location, favorite: index === 0 } })).id);
  }
  await db.connectedAccount.create({ data: { accountId, network: "GOOGLE_BUSINESS", encryptedToken: encryptSecret("ya29.mock-access-token-for-tests"), externalAccountId: LOCATIONS[0]!, displayName: "Bakery Centro", validatedAt: new Date() } });
  const owner = await db.user.create({ data: { accountId, name: "Olga Owner", email: "owner@allprofiles.test", passwordHash: "unused", role: "dono" } });
  const reader = await db.user.create({ data: { accountId, name: "Rita Reader", email: "reader@allprofiles.test", passwordHash: "unused", role: "leitor" } });
  const analyst = await db.user.create({ data: { accountId, name: "Andre Analyst", email: "analyst@allprofiles.test", passwordHash: "unused", role: "analista" } });
  await db.profileAccess.create({ data: { userId: analyst.id, profileId: profileIds[1]! } });
  await makeKey("owner", owner.id);
  await makeKey("reader", reader.id);
  await makeKey("analyst", analyst.id);
});

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

describe("account API: reviews of every profile", () => {
  it("an all-profiles list that was never fetched says so instead of answering a silent empty list", async () => {
    for (const args of [{ all_profiles: true }, { profile_id: profileIds[0] }]) {
      const listed = await call("list_reviews", args);
      assert.equal(listed.total, 0);
      assert.equal(listed.needsSync, true);
      assert.match(String(listed.hint), /sync_reviews with all_profiles=true/);
    }
    assert.equal((await call("list_reviews")).needsSync, undefined);
  });

  it("sync_reviews and list_reviews with all_profiles cover every connected profile", async () => {
    const synced = await call("sync_reviews", { all_profiles: true });
    assert.equal(synced.total, 5);
    assert.equal((synced.locations as unknown[]).length, 3);
    assert.deepEqual(googleCalls.filter((c) => c.method === "GET").map((c) => c.path.replace(/\/reviews$/, "")).sort(), [...LOCATIONS].sort());
    const listed = await call("list_reviews", { all_profiles: true });
    assert.equal(listed.total, 5);
    const first = (listed.reviews as Json[])[0]!;
    assert.deepEqual(first.profile, { id: profileIds[2], name: "Bakery Sul" });
    assert.equal(first.phase, "no_draft");
    assert.equal((await call("list_reviews", { all_profiles: true, min_stars: 4, replied: false })).total, 3);
    assert.equal((await call("list_reviews", { profile_id: profileIds[1] })).total, 2);
    assert.equal((await call("list_reviews", { all_profiles: true, since: "2027-01-04", until: "2027-01-08" })).total, 2);
    assert.deepEqual(await failure(call("list_reviews", { profile_id: "not-mine" })), [404, "no_profile"]);
    assert.equal(listed.needsSync, false);
    assert.equal(listed.hint, undefined);
  });

  it("refuses the key of an analyst, and list_reviews itself keeps to the profiles released to that person", async () => {
    assert.deepEqual(await failure(call("list_reviews", { all_profiles: true }, keys.analyst)), [403, "manager_only"]);
    const listed = await runTool("list_reviews", { all_profiles: true }, keys.analyst!);
    assert.equal(listed.total, 2);
    assert.ok((listed.reviews as Json[]).every((review) => (review.profile as Json).name === "Bakery Norte"));
  });

  it("draft_review_replies_bulk charges per draft and refuses when max_credits is below the cost", async () => {
    assert.deepEqual(await failure(call("draft_review_replies_bulk", { unreplied_min_stars: 4, max_credits: 1 })), [409, "confirmation_failed"]);
    const done = await call("draft_review_replies_bulk", { unreplied_min_stars: 4, max_credits: 3, idempotency_key: "bulk-draft-001" });
    assert.equal(done.drafted, 3);
    assert.equal(done.creditsCharged, 3);
    assert.equal((await db.creditBalance.findUniqueOrThrow({ where: { accountId } })).balance, 27);
    const again = await call("draft_review_replies_bulk", { unreplied_min_stars: 4, idempotency_key: "bulk-draft-002" });
    assert.equal(again.requested, 0);
    const queue = await call("list_reviews", { all_profiles: true, phase: "awaiting_approval" });
    assert.equal(queue.total, 3);
    assert.match(String((queue.reviews as Json[])[0]!.draft), /^Thank you, /);
  });

  it("a reader key cannot approve; approve_review_replies_bulk posts each reply once even when sent twice", async () => {
    const queue = (await call("list_reviews", { all_profiles: true, phase: "awaiting_approval" })).reviews as Json[];
    const items = queue.map((review) => ({ id: String(review.id) }));
    assert.deepEqual(await failure(call("approve_review_replies_bulk", { items, confirm: true }, keys.reader)), [403, "manager_only"]);
    const before = googleCalls.filter((c) => c.method === "PUT").length;
    const [first, second] = await Promise.all([call("approve_review_replies_bulk", { items, confirm: true }), call("approve_review_replies_bulk", { items, confirm: true })]);
    assert.equal(Number(first.published) + Number(second.published), 3);
    const third = await call("approve_review_replies_bulk", { items, confirm: true });
    assert.equal(third.skipped, 3);
    const puts = googleCalls.filter((c) => c.method === "PUT").slice(before);
    assert.equal(puts.length, 3);
    assert.equal(new Set(puts.map((c) => c.path)).size, 3);
    assert.equal((await call("list_reviews", { all_profiles: true, phase: "published" })).total, 3);
  });
});

describe("account API: reviews already fetched for the business in use", () => {
  const SOLO = "accounts/9/locations/solo";
  let soloAccount = "";
  let soloProfile = "";
  let soloKey: Key;

  const soloCall = async (name: string, args: Json = {}) => {
    const action = actionByName(name);
    assert.ok(action, name);
    return (await runAccountAction({ accountId: soloAccount, key: { ...soloKey, id: `${soloKey.id}:${name}` }, locked: false }, action, args, replay)) as Json;
  };

  const review = (id: string, stars: 1 | 2 | 3 | 4 | 5, day: string, fase: Json = { tipo: "sem_rascunho" }) => ({ id: `${SOLO}/reviews/${id}`, autor: `Guest ${id}`, estrelas: stars, texto: `Review ${id}`, criadaEm: `${day}T10:00:00.000Z`, respostaGoogle: null, sinal: "visto", fase });

  before(async () => {
    soloAccount = (await db.account.create({ data: { name: "One bakery" } })).id;
    soloProfile = (await db.googleProfile.create({ data: { accountId: soloAccount, name: "Bakery Solo", source: "google_empresa", googleLocation: SOLO, favorite: true } })).id;
    await db.connectedAccount.create({ data: { accountId: soloAccount, network: "GOOGLE_BUSINESS", encryptedToken: encryptSecret("ya29.solo"), externalAccountId: SOLO, displayName: "Bakery Solo", validatedAt: new Date() } });
    const owner = await db.user.create({ data: { accountId: soloAccount, name: "Sol Owner", email: "owner@solo.test", passwordHash: "unused", role: "dono" } });
    const generated = generateAccountKey();
    soloKey = await db.accountApiKey.create({ data: { accountId: soloAccount, name: "solo", prefix: generated.prefix, hash: generated.hash, scopes: ["read", "write", "run"], createdById: owner.id } });
    const reviews = [review("a1", 5, "2027-01-02"), review("a2", 2, "2027-01-04", { tipo: "aguardando", texto: "Sorry for the wait.", creditos: 1, origem: "nossa" }), review("a3", 4, "2027-01-06")];
    await store(accountReviewsRoot(), soloAccount, { avaliacoes: reviews, creditos: 0 } as never);
  });

  it("list_reviews with all_profiles or profile_id returns the reviews the default list already has", async () => {
    const plain = await soloCall("list_reviews");
    assert.equal(plain.total, 3);
    for (const args of [{ all_profiles: true }, { profile_id: soloProfile }]) {
      const listed = await soloCall("list_reviews", args);
      assert.equal(listed.total, 3, JSON.stringify(args));
      assert.equal(listed.needsSync, false);
      assert.deepEqual(new Set((listed.reviews as Json[]).map((item) => item.id)), new Set((plain.reviews as Json[]).map((item) => item.id)));
      assert.ok((listed.reviews as Json[]).every((item) => (item.profile as Json).id === soloProfile));
    }
    const waiting = await soloCall("list_reviews", { all_profiles: true, phase: "awaiting_approval" });
    assert.equal(waiting.total, 1);
    assert.equal((waiting.reviews as Json[])[0]!.draft, "Sorry for the wait.");
    assert.equal(await db.profileReview.count({ where: { accountId: soloAccount } }), 3);
    await soloCall("list_reviews", { all_profiles: true });
    assert.equal(await db.profileReview.count({ where: { accountId: soloAccount } }), 3);
  });

  it("sync_reviews for the business in use also fills the all-profiles list", async () => {
    REVIEWS[SOLO] = [{ name: `${SOLO}/reviews/a4`, starRating: "FIVE", comment: "Fresh every morning", createTime: "2027-01-10T10:00:00Z", reviewer: { displayName: "Gil" } }];
    const synced = await soloCall("sync_reviews");
    assert.equal(synced.total, 4);
    const listed = await soloCall("list_reviews", { all_profiles: true });
    assert.equal(listed.total, 4);
    assert.equal((listed.reviews as Json[])[0]!.author, "Gil");
    const mark = await db.reviewSync.findUnique({ where: { accountId_location: { accountId: soloAccount, location: SOLO } } });
    assert.ok(mark?.lastSyncAt);
  });
});

describe("account API: posts for several profiles", () => {
  it("schedule_post with profile_ids creates one scheduled post per profile", async () => {
    const day = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    const made = await changeAccountSchedule(accountId, { tipo: "criar", id: "multi-1", postType: "novidade", titulo: "New sourdough", texto: "Sourdough is back every Saturday.", dia: day, cta: { tipo: "nenhum" } });
    assert.ok(made.ok);
    const done = await call("schedule_post", { id: "multi-1", time: "08:00", time_zone: "UTC", profile_ids: profileIds });
    assert.equal(done.status, "scheduled");
    assert.equal((done.copies as Json[]).length, 3);
    assert.ok((done.copies as Json[]).every((copy) => copy.scheduled === true));
    assert.equal(await db.scheduledPost.count({ where: { accountId } }), 3);
    assert.deepEqual(await failure(call("schedule_post", { id: "multi-1", time: "08:00", profile_ids: ["nope"] })), [404, "no_profile"]);
  });

  it("publish_google_post with profile_ids publishes the same text on each profile", async () => {
    const done = await call("publish_google_post", { text: "Open on Sunday this week.", profile_ids: [profileIds[1], profileIds[2]], confirm: true });
    assert.deepEqual((done.profiles as Json[]).map((item) => item.published), [true, true]);
    const posts = googleCalls.filter((c) => c.method === "POST");
    assert.deepEqual(posts.map((c) => c.path.replace(/\/localPosts$/, "")), [LOCATIONS[1], LOCATIONS[2]]);
    assert.deepEqual(await failure(call("publish_google_post", { post_id: "multi-1", profile_ids: [profileIds[1]], confirm: true })), [400, "invalid_params"]);
  });

  it("publish_google_post with post_id sends a calendar post to its own business, not to the one the connection works on", async () => {
    const reading = await readAccountSchedule(accountId);
    assert.ok(reading.ok);
    const copy = reading.schedule.posts.find((item) => item.profileId === profileIds[2]);
    assert.ok(copy);
    const before = googleCalls.length;
    await call("publish_google_post", { post_id: copy.id, confirm: true });
    assert.deepEqual(googleCalls.slice(before).filter((c) => c.method === "POST").map((c) => c.path.replace(/\/localPosts$/, "")), [LOCATIONS[2]]);
    assert.deepEqual(await failure(call("publish_google_post", { post_id: copy.id, profile_id: profileIds[0], confirm: true })), [409, "other_business"]);
  });

  it("publish_google_post with post_id accepts the post's own profile_id, and a post without a business still goes only to the connection's business", async () => {
    const reading = await readAccountSchedule(accountId);
    assert.ok(reading.ok);
    const copy = reading.schedule.posts.find((item) => item.profileId === profileIds[1]);
    assert.ok(copy);
    const before = googleCalls.length;
    await call("publish_google_post", { post_id: copy.id, profile_id: profileIds[1], confirm: true });
    assert.deepEqual(googleCalls.slice(before).filter((c) => c.method === "POST").map((c) => c.path.replace(/\/localPosts$/, "")), [LOCATIONS[1]]);
    const day = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    assert.ok((await changeAccountSchedule(accountId, { tipo: "criar", id: "loose-post", postType: "novidade", titulo: "Rolls", texto: "Warm rolls at noon.", dia: day, cta: { tipo: "nenhum" } })).ok);
    assert.ok((await changeAccountSchedule(accountId, { tipo: "aprovar", id: "loose-post", now: new Date().toISOString() })).ok);
    assert.deepEqual(await failure(call("publish_google_post", { post_id: "loose-post", profile_id: profileIds[1], confirm: true })), [409, "other_business"]);
  });

  it("publish_google_post does not repeat a scheduled post whose answer was lost the day before", async () => {
    const day = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    assert.ok((await changeAccountSchedule(accountId, { tipo: "criar", id: "lost-post", postType: "novidade", titulo: "Cakes", texto: "Carrot cake all day.", dia: day, cta: { tipo: "nenhum" }, profileId: profileIds[2] })).ok);
    assert.ok((await changeAccountSchedule(accountId, { tipo: "aprovar", id: "lost-post", now: new Date().toISOString() })).ok);
    const daysAgo = (days: number) => new Date(Date.now() - days * 86_400_000);
    await db.scheduledPost.create({ data: { accountId, postId: "lost-post", profileId: profileIds[2], publishAt: daysAgo(1), localDay: day, localTime: "09:00", timeZone: "UTC", language: "en", status: "failed", errorCode: "indisponivel", nextAttemptAt: daysAgo(1), createdAt: daysAgo(3) } });
    livePosts = [{ name: `${LOCATIONS[2]}/localPosts/lost`, topicType: "STANDARD", state: "LIVE", summary: "Carrot cake all day.", createTime: daysAgo(1).toISOString() }];
    const before = googleCalls.length;
    const done = await call("publish_google_post", { post_id: "lost-post", confirm: true });
    livePosts = [];
    assert.equal(googleCalls.slice(before).filter((c) => c.method === "POST").length, 0);
    assert.equal(done.name, `${LOCATIONS[2]}/localPosts/lost`);
    assert.equal((await db.scheduledPost.findFirstOrThrow({ where: { accountId, postId: "lost-post" } })).status, "published");
  });

  it("schedule_post refuses the key of an analyst, and itself refuses a post of a business that person may not see", async () => {
    const day = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    assert.ok((await changeAccountSchedule(accountId, { tipo: "criar", id: "sul-only", postType: "novidade", titulo: "Sul bread", texto: "Bread for the Sul bakery.", dia: day, cta: { tipo: "nenhum" }, profileId: profileIds[2]! })).ok);
    const request = { id: "sul-only", time: "08:00", time_zone: "UTC" };
    assert.deepEqual(await failure(call("schedule_post", request, keys.analyst)), [403, "manager_only"]);
    assert.deepEqual(await failure(runTool("schedule_post", request, keys.analyst!)), [404, "no_profile"]);
    assert.deepEqual(await failure(runTool("schedule_post", { ...request, profile_ids: [profileIds[2]] }, keys.analyst!)), [404, "no_profile"]);
    assert.equal(await db.scheduledPost.count({ where: { accountId, postId: "sul-only" } }), 0);
  });

  it("schedule_post without profile_ids refuses a post with no business when the account has several", async () => {
    const day = new Date(Date.now() + 10 * 24 * 60 * 60 * 1000).toISOString().slice(0, 10);
    assert.ok((await changeAccountSchedule(accountId, { tipo: "criar", id: "no-business", postType: "novidade", titulo: "Rye bread", texto: "Rye bread on Tuesdays.", dia: day, cta: { tipo: "nenhum" } })).ok);
    assert.deepEqual(await failure(call("schedule_post", { id: "no-business", time: "08:00", time_zone: "UTC" })), [404, "no_profile"]);
    assert.equal(await db.scheduledPost.count({ where: { accountId, postId: "no-business" } }), 0);
  });
});
