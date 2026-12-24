import "@/features/businesses/page-test/setup";

import assert from "node:assert/strict";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, afterEach, describe, it } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";

process.env.APP_SECRET = "s".repeat(40);

const { refused, twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { ownQuote } = await import("@/features/sentiment/run");
const { db } = await import("@/platform/db/db");
const { readAccount } = await import("./account");
const { copyFromAccountReviews } = await import("./inbox/inbox-store");
const actions = await import("./actions");
const { approved, linkToGoogle, locationOf, reviewId, savedReview, saveReviews, waiting } = await import("./business-world");
const inbox = await import("./inbox/inbox-actions");

const root = process.cwd();
const directory = mkdtempSync(path.join(tmpdir(), "review-actions-"));
process.chdir(directory);

const closed = globalThis.fetch;
const prompts: string[] = [];
const calls: string[] = [];

function openServices(): void {
  process.env.ANTHROPIC_API_KEY = "test";
  globalThis.fetch = async (input, init) => {
    const url = new URL(String(input));
    if (!url.pathname.startsWith("/v4/")) {
      prompts.push(String(init?.body));
      return Response.json({ content: [{ type: "text", text: "Thank you for the visit. We hope to see you again." }], stop_reason: "end_turn", usage: { input_tokens: 10, output_tokens: 10 } });
    }
    const target = url.pathname.replace("/v4/", "");
    calls.push(`${init?.method ?? "GET"} ${target}`);
    if (init?.method === "PUT") return Response.json(JSON.parse(String(init.body)));
    return Response.json({ reviews: [{ name: `${target}/fresh`, starRating: "FIVE", comment: "New here.", createTime: "2026-12-20T10:00:00Z", reviewer: { displayName: "Fresh" } }] });
  };
}

async function world(role = "dono", allowed: "all" | "second" = "all") {
  const businesses = await twoBusinesses(role, allowed);
  await linkToGoogle(businesses);
  await db.creditBalance.create({ data: { accountId: businesses.accountId, balance: 50 } });
  openServices();
  return businesses;
}

function form(fields: Record<string, string>): FormData {
  const data = new FormData();
  for (const [name, value] of Object.entries(fields)) data.append(name, value);
  return data;
}

async function sentTo(run: Promise<unknown>): Promise<string> {
  const error = await run.then(
    () => null,
    (reason: unknown) => reason as Error & { digest?: string },
  );
  if (!error?.digest) throw error ?? new Error("The action did not go back to a screen.");
  return error.digest.split(";")[2]!;
}

async function stages(accountId: string): Promise<Record<string, string>> {
  return Object.fromEntries((await readAccount(accountId)).avaliacoes.map((review) => [review.autor, review.fase.tipo]));
}

const credits = async (accountId: string) => (await db.creditBalance.findUniqueOrThrow({ where: { accountId } })).balance;
const screenOf = (businessId: string) => `/app/reviews?business=${businessId}`;
const asked = (businessId: string, more: Record<string, string> = {}) => form({ business: businessId, volta: screenOf(businessId), ...more });

afterEach(() => {
  delete process.env.ANTHROPIC_API_KEY;
  globalThis.fetch = closed;
  prompts.length = 0;
  calls.length = 0;
});

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
  removeTestDatabase();
});

describe("the reviews screen works on the business it shows", () => {
  it("drafts a reply in the name of that business and goes back to it", async () => {
    const { accountId, main, second } = await world();
    saveReviews(accountId, [savedReview(reviewId(main, "a"), "Mia"), savedReview(reviewId(second, "b"), "Sam")]);
    assert.equal(await sentTo(actions.requestDraftAction(asked(second, { id: reviewId(second, "b") }))), screenOf(second));
    assert.equal(prompts.length, 1);
    assert.match(prompts[0]!, /Second bakery/);
    assert.doesNotMatch(prompts[0]!, /Main bakery/);
    assert.deepEqual(await stages(accountId), { Mia: "sem_rascunho", Sam: "aguardando" });
    assert.equal(await credits(accountId), 49);
  });

  it("does not touch or charge for a review of another business", async () => {
    const { accountId, main, second } = await world();
    saveReviews(accountId, [savedReview(reviewId(main, "a"), "Mia"), savedReview(reviewId(main, "w"), "Max", waiting("Thanks.")), savedReview(reviewId(main, "p"), "Pia", approved("Thanks."))]);
    assert.equal(await sentTo(actions.requestDraftAction(asked(second, { id: reviewId(main, "a") }))), `${screenOf(second)}&erro=fase`);
    assert.equal(await sentTo(actions.approveAction(asked(second, { id: reviewId(main, "w") }))), `${screenOf(second)}&erro=fase`);
    assert.equal(await sentTo(actions.rejectAction(asked(second, { id: reviewId(main, "w") }))), `${screenOf(second)}&erro=fase`);
    assert.equal(await sentTo(actions.publishGoogleAction(asked(second, { id: reviewId(main, "p"), texto: "Thanks." }))), `${screenOf(second)}&erro=fase`);
    assert.deepEqual(await stages(accountId), { Mia: "sem_rascunho", Max: "aguardando", Pia: "aprovada" });
    assert.deepEqual([prompts.length, calls.length, await credits(accountId)], [0, 0, 50]);
  });

  it("fetches the reviews of that business from Google and says how many came", async () => {
    const { accountId, main, second } = await world();
    saveReviews(accountId, [savedReview(reviewId(main, "a"), "Mia")]);
    assert.equal(await sentTo(actions.searchGoogleAction(asked(second))), `${screenOf(second)}&fetched=1`);
    assert.deepEqual(calls, [`GET ${locationOf(second)}/reviews`]);
    assert.deepEqual((await readAccount(accountId)).avaliacoes.map((review) => review.id).sort(), [reviewId(main, "a"), reviewId(second, "fresh")].sort());
  });

  it("says when the business has no Google listing to fetch from, and asks Google nothing", async () => {
    const { second } = await world();
    await db.googleProfile.update({ where: { id: second }, data: { googleLocation: null } });
    assert.equal(await sentTo(actions.searchGoogleAction(asked(second))), `${screenOf(second)}&erro=sem_google`);
    assert.deepEqual(calls, []);
  });

  it("publishes the reply on the listing of that business", async () => {
    const { accountId, second } = await world();
    saveReviews(accountId, [savedReview(reviewId(second, "b"), "Sam", approved("Thank you, Sam."))]);
    assert.equal(await sentTo(actions.publishGoogleAction(asked(second, { id: reviewId(second, "b"), texto: "Thank you, Sam." }))), screenOf(second));
    assert.deepEqual(calls, [`PUT ${reviewId(second, "b")}/reply`]);
    assert.deepEqual(await stages(accountId), { Sam: "publicada" });
  });

  it("marks as seen only the reviews of that business", async () => {
    const { accountId, main, second } = await world();
    saveReviews(accountId, [savedReview(reviewId(main, "a"), "Mia"), savedReview(reviewId(second, "b"), "Sam")]);
    assert.equal(await sentTo(actions.markSeenAction(asked(second))), screenOf(second));
    assert.deepEqual(Object.fromEntries((await readAccount(accountId)).avaliacoes.map((review) => [review.autor, review.sinal])), { Mia: "nova", Sam: "visto" });
  });

  it("lets an analyst who sees only the second business work there and nowhere else", async () => {
    const { accountId, main, second, foreign } = await world("analista", "second");
    saveReviews(accountId, [savedReview(reviewId(main, "a"), "Mia"), savedReview(reviewId(second, "b"), "Sam")]);
    assert.equal(await sentTo(actions.requestDraftAction(asked(second, { id: reviewId(second, "b") }))), screenOf(second));
    for (const business of [main, foreign]) await assert.rejects(actions.requestDraftAction(asked(business, { id: reviewId(main, "a") })), refused("clienteFora"));
    await assert.rejects(actions.searchGoogleAction(form({ volta: "/app/reviews" })), refused("clienteFora"));
    assert.deepEqual(await stages(accountId), { Mia: "sem_rascunho", Sam: "aguardando" });
  });

  it("refuses a person who can only read", async () => {
    const { second } = await world("leitor", "second");
    await assert.rejects(actions.markSeenAction(asked(second)), refused("semPermissao"));
  });

  it("keeps the reviews that belong to no business in use on the main one", async () => {
    const { accountId, main, second } = await world();
    saveReviews(accountId, [savedReview("accounts/9/locations/closed/reviews/c", "Old")]);
    assert.equal(await sentTo(actions.requestDraftAction(asked(second, { id: "accounts/9/locations/closed/reviews/c" }))), `${screenOf(second)}&erro=fase`);
    assert.equal(await sentTo(actions.requestDraftAction(asked(main, { id: "accounts/9/locations/closed/reviews/c" }))), screenOf(main));
    assert.match(prompts[0]!, /Main bakery/);
  });
});

describe("the approval queue works on the business it shows", () => {
  async function queue() {
    const businesses = await world();
    const { accountId, main, second } = businesses;
    saveReviews(accountId, [savedReview(reviewId(main, "a"), "Mia", waiting("Thanks, Mia.")), savedReview(reviewId(second, "b"), "Sam", waiting("Thanks, Sam."))]);
    await copyFromAccountReviews(accountId);
    const back = `/app/reviews/queue?business=${second}`;
    const both = form({ business: second, back });
    for (const profileId of [main, second]) both.append("id", reviewId(profileId, profileId === main ? "a" : "b"));
    return { ...businesses, back, both };
  }

  it("publishes only drafts of that business", async () => {
    const { accountId, second, back, both } = await queue();
    const address = new URL(await sentTo(inbox.approveSelectedAction(both)), "https://example.com");
    assert.equal(address.searchParams.get("business"), second);
    assert.equal(address.searchParams.get("published"), "1");
    assert.ok(address.pathname === back.split("?")[0]);
    assert.deepEqual(calls.filter((call) => call.startsWith("PUT")), [`PUT ${reviewId(second, "b")}/reply`]);
    assert.deepEqual(await stages(accountId), { Mia: "aguardando", Sam: "publicada" });
  });

  it("discards only drafts of that business", async () => {
    const { accountId, back, both } = await queue();
    assert.equal(await sentTo(inbox.discardSelectedAction(both)), `${back}&discarded=1`);
    assert.deepEqual(await stages(accountId), { Mia: "aguardando", Sam: "sem_rascunho" });
  });

  it("refuses a business the person does not see", async () => {
    const { main, second } = await world("analista", "second");
    const back = "/app/reviews/queue";
    await assert.rejects(inbox.approveSelectedAction(form({ business: main, back, id: reviewId(second, "b") })), refused("clienteFora"));
    await assert.rejects(inbox.discardSelectedAction(form({ back, id: reviewId(second, "b") })), refused("clienteFora"));
  });
});

describe("the themes of a business", () => {
  it("count only its own saved reviews, also on the main business", async () => {
    const { accountId, main, second } = await world();
    const many = (profileId: string, author: string, n: number) => Array.from({ length: n }, (_, index) => savedReview(reviewId(profileId, `${author}${index}`), author));
    saveReviews(accountId, [...many(main, "Mia", 3), ...many(second, "Sam", 12)]);
    assert.equal((await ownQuote(accountId, main)).reviews, 3);
  });
});
