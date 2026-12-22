import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { arrives, db, HOUR, movements, nextHour, now, progress, row, shop, START, world } from "./auto-reply-world";

const { LocalPostsError } = await import("@/platform/google-business/local-posts-api");
const { turnOffAutoReply, turnOnAutoReply } = await import("./auto-reply");
const { autoProgress } = await import("./auto-reply-model");
const { runAutoReplies } = await import("./auto-reply-run");

describe("automatic replies", () => {
  it("turns on when another request creates the setting first", async () => {
    const place = await shop();
    await db.$executeRawUnsafe("CREATE TRIGGER rival BEFORE INSERT ON review_auto_replies BEGIN INSERT INTO review_auto_replies (id, account_id, profile_id, enabled_at, updated_at) VALUES ('rival', NEW.account_id, NEW.profile_id, NEW.enabled_at, NEW.updated_at); END");
    try {
      await place.turnOn();
    } finally {
      await db.$executeRawUnsafe("DROP TRIGGER rival");
    }
    assert.equal(await db.reviewAutoReply.count({ where: { accountId: place.accountId } }), 1);
    assert.equal((await place.state()).state.status, "on");
  });

  it("answers a new review once and charges once", async () => {
    const place = await shop();
    const google = world();
    await place.turnOn();
    const review = await arrives(place, google, "r1");
    const first = await runAutoReplies(google.deps);
    assert.deepEqual(first, { profiles: 1, published: 1, held: 0, retried: 0, errors: 0 });
    nextHour();
    assert.equal((await runAutoReplies(google.deps)).published, 0);
    assert.equal(google.sent.length, 1);
    assert.equal(google.asked.length, 1);
    assert.equal(await place.balanceNow(), 19);
    const stored = await row(review);
    assert.equal(stored.state, "published");
    assert.deepEqual(autoProgress(stored), { step: "published", text: google.sent[0]!.text, at: new Date(START) });
  });

  it("never answers the backlog, an answered review or a draft of a person", async () => {
    const place = await shop();
    const google = world();
    const old = await arrives(place, google, "old", { at: START - HOUR });
    await place.turnOn();
    const lateToArrive = await arrives(place, google, "late", { at: START - 1000 });
    const answered = await arrives(place, google, "answered", { respostaGoogle: "Thanks!" });
    const drafted = await arrives(place, google, "drafted");
    await db.profileReview.updateMany({ where: { reviewName: drafted }, data: { state: "awaiting", draft: "Mine" } });
    await runAutoReplies(google.deps);
    assert.equal(google.sent.length, 0);
    assert.equal(google.asked.length, 0);
    assert.deepEqual(await Promise.all([old, lateToArrive, answered, drafted].map(progress)), ["none", "none", "none", "none"]);
    assert.equal((await row(drafted)).draft, "Mine");
    assert.equal(await place.balanceNow(), 20);
  });

  it("does nothing while the setting is off", async () => {
    const place = await shop();
    const google = world();
    await arrives(place, google, "r1");
    assert.deepEqual(await runAutoReplies(google.deps), { profiles: 0, published: 0, held: 0, retried: 0, errors: 0 });
    assert.equal((await place.state()).state.status, "off");
  });

  it("sends one reply and one charge when runs overlap", async () => {
    const place = await shop();
    const google = world({ ask: () => new Promise((resolve) => setTimeout(resolve, 20)) });
    await place.turnOn();
    for (const id of ["r1", "r2", "r3"]) await arrives(place, google, id);
    await Promise.all([runAutoReplies(google.deps), runAutoReplies(google.deps), runAutoReplies(google.deps)]);
    await db.reviewAutoReply.updateMany({ data: { claimedUntil: null } });
    await Promise.all([runAutoReplies(google.deps), runAutoReplies(google.deps)]);
    assert.equal(google.sent.length, 3);
    assert.equal(new Set(google.sent.map((item) => item.name)).size, 3);
    assert.equal(await place.balanceNow(), 17);
  });

  it("sends one reply per review when overlapping runs both hold the lease", async () => {
    const place = await shop();
    const google = world({
      ask: async () => {
        await db.reviewAutoReply.updateMany({ data: { claimedUntil: null } });
        await new Promise((resolve) => setTimeout(resolve, 10));
      },
    });
    await place.turnOn();
    for (const id of ["r1", "r2", "r3", "r4"]) await arrives(place, google, id);
    const first = runAutoReplies(google.deps);
    await new Promise((resolve) => setTimeout(resolve, 15));
    await Promise.all([first, runAutoReplies(google.deps), runAutoReplies(google.deps)]);
    await runAutoReplies(google.deps);
    assert.equal(google.sent.length, 4);
    assert.equal(new Set(google.sent.map((item) => item.name)).size, 4);
    assert.equal(await place.balanceNow(), 16);
  });

  it("stops a reply when it is turned off between the draft and the send", async () => {
    const place = await shop();
    const google = world({ read: (_name, call) => (call === 2 ? turnOffAutoReply(place.accountId, place.profile, now()) : undefined) });
    await place.turnOn();
    const review = await arrives(place, google, "r1");
    await runAutoReplies(google.deps);
    nextHour();
    await runAutoReplies(google.deps);
    assert.equal(google.sent.length, 0);
    assert.equal(await progress(review), "turned_off");
    assert.equal((await row(review)).state, "awaiting");
  });

  it("does not charge when it is turned off before the draft", async () => {
    const place = await shop();
    const google = world({ read: () => turnOffAutoReply(place.accountId, place.profile, now()) });
    await place.turnOn();
    const review = await arrives(place, google, "r1");
    await runAutoReplies(google.deps);
    assert.equal(google.asked.length, 0);
    assert.equal(await progress(review), "turned_off");
    assert.deepEqual(await movements(place.accountId), []);
  });

  it("does not charge when the setting goes off after the review was picked up", async () => {
    const place = await shop();
    const google = world({ read: () => db.reviewAutoReply.updateMany({ data: { status: "off" } }) });
    await place.turnOn();
    const review = await arrives(place, google, "r1");
    await runAutoReplies(google.deps);
    assert.equal(google.asked.length, 0);
    assert.equal(await progress(review), "turned_off");
    assert.deepEqual(await movements(place.accountId), []);
  });

  it("does not answer reviews written while it was off after it is turned on again", async () => {
    const place = await shop();
    const google = world();
    await place.turnOn();
    await turnOffAutoReply(place.accountId, place.profile, now());
    const whileOff = await arrives(place, google, "r1");
    nextHour();
    await place.turnOn();
    const afterOn = await arrives(place, google, "r2");
    await runAutoReplies(google.deps);
    assert.deepEqual(google.sent.map((item) => item.name), [afterOn]);
    assert.equal(await progress(whileOff), "none");
  });

  it("keeps the start date when it is confirmed again", async () => {
    const place = await shop();
    await place.turnOn();
    nextHour();
    await place.turnOn();
    const { state } = await place.state();
    assert.deepEqual(state, { status: "on", since: new Date(START), credits: 1 });
  });

  it("waits for credits, says why and answers after a top up", async () => {
    const place = await shop(0);
    const google = world();
    await place.turnOn();
    const review = await arrives(place, google, "r1");
    await runAutoReplies(google.deps);
    assert.equal(google.asked.length, 0);
    assert.equal(google.sent.length, 0);
    const blocked = await place.state();
    assert.equal(blocked.state.status === "blocked" && blocked.state.reason, "no_credits");
    assert.equal(blocked.waiting, 1);
    await db.creditBalance.update({ where: { accountId: place.accountId }, data: { balance: 1 } });
    nextHour();
    await runAutoReplies(google.deps);
    assert.equal(await progress(review), "published");
    assert.equal(await place.balanceNow(), 0);
  });

  it("refuses to start with another price and stops when the price goes up", async () => {
    const place = await shop();
    assert.deepEqual(await turnOnAutoReply(place.accountId, place.profile, { language: "en", expectedCredits: 0 }, now()), { ok: false, codigo: "confirmar" });
    assert.equal(await db.reviewAutoReply.count(), 0);
    await place.turnOn();
    await db.reviewAutoReply.updateMany({ data: { credits: 0 } });
    const google = world();
    await arrives(place, google, "r1");
    await runAutoReplies(google.deps);
    assert.equal(google.sent.length, 0);
    assert.deepEqual(await movements(place.accountId), []);
    const { state } = await place.state();
    assert.equal(state.status === "blocked" && state.reason, "price_changed");
  });

  it("refunds a failed draft, retries later and gives up after six failures", async () => {
    const place = await shop();
    const google = world();
    google.answerWith(() => ({ ok: false, failure: "unavailable", detail: "http 529" }));
    await place.turnOn();
    const review = await arrives(place, google, "r1");
    assert.equal((await runAutoReplies(google.deps)).retried, 1);
    assert.equal(await place.balanceNow(), 20);
    const { state } = await place.state();
    assert.equal(state.status === "blocked" && state.reason, "ai_unavailable");
    const askedAt = [0];
    for (let hour = 1; hour <= 40; hour += 1) {
      nextHour();
      await runAutoReplies(google.deps);
      if (google.asked.length > askedAt.length) askedAt.push(hour);
    }
    assert.deepEqual(askedAt, [0, 1, 3, 7, 15, 31]);
    assert.equal(google.sent.length, 0);
    assert.equal(await progress(review), "ai_unavailable");
    assert.equal(await place.balanceNow(), 20);
    assert.equal((await place.state()).state.status, "on");
  });

  it("charges once when the second attempt works", async () => {
    const place = await shop();
    const google = world();
    google.answerWith(() => (google.asked.length === 1 ? { ok: false, failure: "unavailable", detail: "timeout" } : { ok: true, text: "Thank you for the kind words, see you soon.", inputTokens: 1, outputTokens: 1 }));
    await place.turnOn();
    await arrives(place, google, "r1");
    await runAutoReplies(google.deps);
    nextHour();
    await runAutoReplies(google.deps);
    assert.equal(google.sent.length, 1);
    assert.deepEqual(await movements(place.accountId), [
      { type: "gasto", credits: -1 },
      { type: "reembolso", credits: 1 },
      { type: "gasto", credits: -1 },
    ]);
    assert.equal((await place.state()).state.status, "on");
  });

  it("stops asking after two AI failures in a row", async () => {
    const place = await shop();
    const google = world();
    google.answerWith(() => ({ ok: false, failure: "unavailable", detail: "http 529" }));
    await place.turnOn();
    for (const id of ["r1", "r2", "r3", "r4"]) await arrives(place, google, id);
    await runAutoReplies(google.deps);
    assert.equal(google.asked.length, 2);
  });

  it("never falls back to the template when AI is not configured", async () => {
    const place = await shop();
    const google = world();
    google.deps.draft.config = null;
    await place.turnOn();
    const review = await arrives(place, google, "r1");
    await runAutoReplies(google.deps);
    assert.equal(google.sent.length, 0);
    assert.equal((await row(review)).draft, null);
    assert.deepEqual(await movements(place.accountId), []);
    const { state } = await place.state();
    assert.equal(state.status === "blocked" && state.reason, "ai_unavailable");
  });

  it("stops on a Google access error, says so and goes on after it is fixed", async () => {
    const place = await shop();
    let denied = true;
    const google = world({
      read: () => {
        if (denied) throw new LocalPostsError("permissao");
      },
    });
    await place.turnOn();
    for (const id of ["r1", "r2"]) await arrives(place, google, id);
    await runAutoReplies(google.deps);
    assert.deepEqual(await movements(place.accountId), []);
    const { state } = await place.state();
    assert.equal(state.status === "blocked" && state.reason, "google_access");
    denied = false;
    nextHour();
    await runAutoReplies(google.deps);
    assert.equal(google.sent.length, 2);
    assert.equal((await place.state()).state.status, "on");
  });

  it("says the Google connection is down", async () => {
    const place = await shop();
    const google = world();
    await place.turnOn();
    await arrives(place, google, "r1");
    await db.connectedAccount.updateMany({ where: { accountId: place.accountId }, data: { validatedAt: null } });
    await runAutoReplies(google.deps);
    assert.equal(google.sent.length + google.asked.length, 0);
    const { state } = await place.state();
    assert.equal(state.status === "blocked" && state.reason, "google_access");
  });

  it("does not send twice when Google accepted the reply and the answer was lost", async () => {
    const place = await shop();
    const google = world();
    google.hooks.reply = (name) => {
      const text = "Thank you for the visit, we hope to see you again soon.";
      google.sent.push({ name, text });
      google.reviews.set(name, { ...google.reviews.get(name)!, respostaGoogle: text });
      throw new LocalPostsError("indisponivel");
    };
    await place.turnOn();
    const review = await arrives(place, google, "r1");
    await runAutoReplies(google.deps);
    assert.equal((await row(review)).state, "failed");
    nextHour();
    await runAutoReplies(google.deps);
    assert.equal(google.sent.length, 1);
    assert.equal(await progress(review), "published");
    assert.equal(await place.balanceNow(), 19);
  });

  it("goes on after a crash at each step without a second charge or reply", async () => {
    const text = "Thank you for the visit, we hope to see you again soon.";
    const stale = new Date(START - 1);
    const crashes = {
      claimed: { charged: false, sent: false, data: { state: "drafting", claimedUntil: stale } },
      charged: { charged: true, sent: false, data: { state: "drafting", claimedUntil: stale } },
      settled: { charged: true, sent: false, data: { state: "awaiting", draft: text, draftCredits: 1 } },
      publishing: { charged: true, sent: false, data: { state: "publishing", draft: text, draftCredits: 1, claimedUntil: stale } },
      sent: { charged: true, sent: true, data: { state: "publishing", draft: text, draftCredits: 1, claimedUntil: stale } },
    };
    const { spendCredits } = await import("@/features/gbp/record");
    for (const [step, crash] of Object.entries(crashes)) {
      const place = await shop();
      const google = world();
      await place.turnOn();
      const review = await arrives(place, google, "r1");
      const { id } = await row(review);
      if (crash.charged) await spendCredits(place.accountId, "rascunhoIaNossa", 1, `review-auto:${id}`, { source: "real" });
      if (crash.sent) google.reviews.set(review, { ...google.reviews.get(review)!, respostaGoogle: text });
      await db.profileReview.update({ where: { id }, data: { autoState: "working", ...crash.data } });
      await runAutoReplies(google.deps);
      assert.equal(await progress(review), "published", step);
      assert.equal(google.sent.length, crash.sent ? 0 : 1, step);
      assert.equal(await place.balanceNow(), 19, step);
      assert.equal((await row(review)).draftCredits, 1, step);
    }
  });

  it("refunds a charge left by a crash when it is turned off", async () => {
    const place = await shop();
    const google = world();
    const { spendCredits } = await import("@/features/gbp/record");
    await place.turnOn();
    const review = await arrives(place, google, "r1");
    const { id } = await row(review);
    await spendCredits(place.accountId, "rascunhoIaNossa", 1, `review-auto:${id}`, { source: "real" });
    await db.profileReview.update({ where: { id }, data: { autoState: "working", state: "drafting", claimedUntil: new Date(START - 1) } });
    await turnOffAutoReply(place.accountId, place.profile, now());
    assert.equal(await place.balanceNow(), 20);
    assert.equal(await progress(review), "turned_off");
  });
});
