import assert from "node:assert/strict";
import { after, before, describe, it } from "node:test";

import { call, context, db, failureOf, retryKey, type Json } from "./live-test-account";

describe("save_product and save_service", () => {
  for (const [one, many] of [["product", "products"], ["service", "services"]] as const) {
    it(`a ${one} keeps the fields a change does not send`, async () => {
      const created = await call(`save_${one}`, { name: "Rye bread", description: "Dark and dense", price: "$6" });
      const renamed = await call(`save_${one}`, { id: created.id, name: "Rye bread 500g" });
      assert.deepEqual([renamed.name, renamed.description, renamed.price], ["Rye bread 500g", "Dark and dense", "$6"]);
      const repriced = await call(`save_${one}`, { id: created.id, price: "$7" });
      assert.deepEqual([repriced.name, repriced.description, repriced.price], ["Rye bread 500g", "Dark and dense", "$7"]);
      const cleared = await call(`save_${one}`, { id: created.id, description: "" });
      assert.deepEqual([cleared.name, cleared.description, cleared.price], ["Rye bread 500g", "", "$7"]);
      assert.deepEqual(await failureOf(call(`save_${one}`, { id: created.id })).then((f) => [f.status, f.code]), [400, "invalid_params"]);
      assert.deepEqual(await failureOf(call(`save_${one}`, { description: "no name" })).then((f) => [f.status, f.code]), [400, "invalid_params"]);
      assert.deepEqual(await failureOf(call(`save_${one}`, { id: "does-not-exist", name: "x" })).then((f) => [f.status, f.code]), [404, "not_found"]);
      const listed = ((await call(`list_${many}`))[many] as Array<{ id: string }>).some((item) => item.id === created.id);
      assert.ok(listed);
      assert.equal((await call(`delete_${one}`, { id: created.id })).deleted, true);
    });
  }

  it("a repeated idempotency_key adds one item and returns it again", async () => {
    const first = await call("save_product", { name: "Baguette", idempotency_key: retryKey("live-test-product-1") });
    const second = await call("save_product", { name: "Baguette", idempotency_key: retryKey("live-test-product-1") });
    assert.deepEqual(second, first);
    const products = (await call("list_products")).products as Array<{ name: string }>;
    assert.equal(products.filter((item) => item.name === "Baguette").length, 1);
  });
});

describe("post calendar", () => {
  it("edits a draft, refuses to edit an approved post, reopens it and deletes it", async () => {
    const created = await call("create_post_draft", { title: "Sumer menu", text: "New salads this week.", day: "2027-06-01", idempotency_key: retryKey("live-test-post-1") });
    const again = await call("create_post_draft", { title: "Sumer menu", text: "New salads this week.", day: "2027-06-01", idempotency_key: retryKey("live-test-post-1") });
    assert.deepEqual(again, created);
    const id = String(created.id);
    assert.deepEqual([created.phase, created.published, created.publishedAt, created.googlePostName], ["draft", false, null, null]);

    const fixed = await call("update_post_draft", { id, title: "Summer menu" });
    assert.deepEqual([fixed.title, fixed.text, fixed.day, fixed.kind], ["Summer menu", "New salads this week.", "2027-06-01", "update"]);
    const withButton = await call("update_post_draft", { id, kind: "offer", cta_kind: "book", cta_url: "https://example.com/book" });
    assert.deepEqual([withButton.kind, withButton.cta, withButton.title], ["offer", { kind: "book", url: "https://example.com/book" }, "Summer menu"]);
    assert.deepEqual(await failureOf(call("update_post_draft", { id })).then((f) => [f.status, f.code]), [400, "invalid_params"]);
    assert.deepEqual(await failureOf(call("update_post_draft", { id, cta_url: "https://example.com" })).then((f) => [f.status, f.code]), [400, "invalid_params"]);
    assert.deepEqual(await failureOf(call("update_post_draft", { id, cta_kind: "book" })).then((f) => [f.status, f.code]), [400, "invalid_params"]);
    assert.deepEqual(await failureOf(call("update_post_draft", { id: "no-such-post", title: "x" })).then((f) => [f.status, f.code]), [404, "not_found"]);

    assert.deepEqual(await failureOf(call("publish_google_post", { post_id: id, confirm: true })).then((f) => [f.status, f.code]), [409, "wrong_phase"]);
    const approved = await call("approve_post", { id });
    assert.equal(approved.phase, "approved");
    const refused = await failureOf(call("update_post_draft", { id, title: "Too late" }));
    assert.deepEqual([refused.status, refused.code], [409, "wrong_phase"]);
    assert.match(refused.message, /reopen_post/);
    assert.deepEqual(await failureOf(call("update_post_draft", { id, day: "2027-06-02" })).then((f) => [f.status, f.code]), [409, "wrong_phase"]);
    assert.deepEqual(await failureOf(call("schedule_post", { id, time: "09:00" })).then((f) => [f.status, f.code]), [503, "google_not_connected"]);
    assert.deepEqual(await failureOf(call("schedule_post", { id, time: "9am" })).then((f) => [f.status, f.code]), [400, "invalid_params"]);
    assert.deepEqual(await failureOf(call("publish_google_post", { post_id: id, text: "other", confirm: true })).then((f) => [f.status, f.code]), [400, "invalid_params"]);
    const unpublished = await failureOf(call("publish_google_post", { post_id: id, confirm: true }));
    assert.ok(unpublished.status >= 500 && /^google_/.test(unpublished.code), `${unpublished.status} ${unpublished.code}`);

    const reopened = await call("reopen_post", { id });
    assert.deepEqual([reopened.phase, reopened.approvedAt], ["draft", null]);
    assert.equal((await call("reopen_post", { id })).phase, "draft");
    assert.equal((await call("update_post_draft", { id, day: "2027-06-02" })).day, "2027-06-02");
    assert.equal((await call("get_post", { id })).day, "2027-06-02");

    await call("approve_post", { id });
    assert.equal((await call("delete_post", { id })).deleted, true);
    assert.deepEqual(await failureOf(call("delete_post", { id })).then((f) => [f.status, f.code]), [404, "not_found"]);
    assert.deepEqual(await failureOf(call("get_post", { id })).then((f) => [f.status, f.code]), [404, "not_found"]);
    assert.deepEqual(await failureOf(call("reopen_post", { id })).then((f) => [f.status, f.code]), [404, "not_found"]);
  });

  it("shows a post as published once it is recorded as sent to Google", async () => {
    const { recordPublication } = await import("@/features/posts/published");
    const { dirPosts } = await import("@/features/posts/archive");
    const created = await call("create_post_draft", { title: "Open on Sunday", text: "From 9am to 1pm.", day: "2027-07-04" });
    await recordPublication(dirPosts(), context.accountId, String(created.id), { at: "2027-07-04T09:00:00.000Z", googleName: "accounts/1/locations/2/localPosts/3" });
    const listed = ((await call("list_posts", { month: "2027-07" })).posts as Json[]).find((post) => post.id === created.id);
    assert.deepEqual([listed?.published, listed?.publishedAt, listed?.googlePostName], [true, "2027-07-04T09:00:00.000Z", "accounts/1/locations/2/localPosts/3"]);
    await call("delete_post", { id: created.id });
    const { readPublications } = await import("@/features/posts/published");
    assert.deepEqual(await readPublications(dirPosts(), context.accountId), {});
  });
});

describe("AI post tools and the post schedule", () => {
  const offline = globalThis.fetch;
  const prompts: string[] = [];

  before(async () => {
    process.env.ANTHROPIC_API_KEY = "test-key";
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      if (!String(url).startsWith("https://api.anthropic.com/")) throw new Error("The network is off in tests.");
      const body = JSON.parse(String(init?.body)) as { messages: Array<{ content: string }> };
      const user = body.messages[0]!.content;
      prompts.push(user);
      const refused = /insult/.test(user);
      const date = /Post date: (\S+)/.exec(user)?.[1] ?? "any day";
      const answer = refused ? { refused: true, reason: "abusive" } : { refused: false, title: `Fresh bread ${date}`, text: "Our bakers start at four, so the first loaves are out when we open the doors. Come by for a warm one.", button: "learn_more" };
      return new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(answer) }], usage: { input_tokens: 10, output_tokens: 10 } }), { status: 200 });
    }) as typeof fetch;
    await db.creditBalance.upsert({ where: { accountId: context.accountId }, create: { accountId: context.accountId, balance: 20 }, update: { balance: { increment: 20 } } });
  });

  after(async () => {
    delete process.env.ANTHROPIC_API_KEY;
    globalThis.fetch = offline;
    await db.connectedAccount.deleteMany({ where: { accountId: context.accountId, displayName: "AI posts test" } });
    await db.googleProfile.deleteMany({ where: { accountId: context.accountId, name: "AI posts test" } });
  });

  it("write_post_draft charges the AI draft price, saves a draft and refunds a refusal", async () => {
    const before = (await db.creditBalance.findUniqueOrThrow({ where: { accountId: context.accountId } })).balance;
    const written = await call("write_post_draft", { topic: "sourdough on Saturday mornings", kind: "offer", language: "pt-BR", tone: "plain", day: "2027-08-03", idempotency_key: retryKey("live-ai-post-0001") });
    const post = written.post as Json;
    assert.equal(written.creditsCharged, 1);
    assert.deepEqual([post.status, post.phase, post.kind, post.day, post.schedule], ["draft", "draft", "offer", "2027-08-03", null]);
    assert.ok(String(post.text).length <= 1500 && String(post.title).length <= 58);
    assert.match(prompts.at(-1)!, /<note>\nsourdough on Saturday mornings\n<\/note>/);
    const again = await call("write_post_draft", { topic: "sourdough on Saturday mornings", kind: "offer", language: "pt-BR", tone: "plain", day: "2027-08-03", idempotency_key: retryKey("live-ai-post-0001") });
    assert.deepEqual(again, written);
    const refused = await failureOf(call("write_post_draft", { topic: "insult the bakery next door", idempotency_key: retryKey("live-ai-post-0002") }));
    assert.deepEqual([refused.status, refused.code], [422, "ai_refused"]);
    const nonsense = await failureOf(call("write_post_draft", { topic: "zxcvb qwrtp xkcd", idempotency_key: retryKey("live-ai-post-0003") }));
    assert.deepEqual([nonsense.status, nonsense.code], [400, "invalid_params"]);
    assert.equal((await db.creditBalance.findUniqueOrThrow({ where: { accountId: context.accountId } })).balance, before - 1);
    await call("delete_post", { id: post.id });
  });

  it("fill_post_month writes the asked drafts on the chosen weekdays, and list_posts filters them by status", async () => {
    const filled = await call("fill_post_month", { count: 3, weekdays: ["tuesday", "friday"], start_day: "2027-09-01", language: "es", idempotency_key: retryKey("live-ai-month-0001") });
    const posts = filled.posts as Json[];
    assert.equal(filled.creditsCharged, 3);
    assert.equal(filled.failed, 0);
    assert.deepEqual(posts.map((item) => item.day).sort(), ["2027-09-03", "2027-09-07", "2027-09-10"]);
    const drafts = (await call("list_posts", { month: "2027-09", status: "draft" })).posts as Json[];
    assert.equal(drafts.length, 3);
    assert.deepEqual((await call("list_posts", { month: "2027-09", status: "scheduled" })).posts, []);
    const tooMany = await failureOf(call("fill_post_month", { count: 9, weekdays: ["monday"] }));
    assert.equal(tooMany.status, 400);
    for (const item of posts) await call("delete_post", { id: item.id });
  });

  it("schedule_post approves and schedules a draft, list_posts shows it, and cancel_scheduled_post stops it", async () => {
    await db.connectedAccount.create({ data: { accountId: context.accountId, network: "GOOGLE_BUSINESS", encryptedToken: "unused", externalAccountId: "accounts/1/locations/2", displayName: "AI posts test", validatedAt: new Date() } });
    await db.googleProfile.create({ data: { accountId: context.accountId, name: "AI posts test", source: "google_empresa", googleLocation: "accounts/1/locations/2" } });
    const created = await call("create_post_draft", { title: "Autumn menu", text: "Pumpkin bread is back.", day: "2027-10-05", idempotency_key: retryKey("live-ai-sched-0001") });
    const scheduled = await call("schedule_post", { id: created.id, time: "09:30", time_zone: "America/New_York" });
    assert.deepEqual([scheduled.status, scheduled.phase], ["scheduled", "approved"]);
    assert.deepEqual(scheduled.schedule, { publishAt: "2027-10-05T13:30:00.000Z", day: "2027-10-05", time: "09:30", timeZone: "America/New_York", attempts: 0, nextAttemptAt: "2027-10-05T13:30:00.000Z", error: null });
    const listed = ((await call("list_posts", { status: "scheduled" })).posts as Json[]).map((item) => item.id);
    assert.ok(listed.includes(created.id));
    assert.equal((await call("list_posts", { month: "2027-10" })).timeZone, "America/New_York");
    const cancelled = await call("cancel_scheduled_post", { id: created.id });
    assert.deepEqual([cancelled.status, cancelled.schedule], ["approved", null]);
    assert.deepEqual(await failureOf(call("cancel_scheduled_post", { id: created.id })).then((f) => [f.status, f.code]), [409, "wrong_phase"]);
    const badZone = await failureOf(call("schedule_post", { id: created.id, time: "09:30", time_zone: "Mars/Base" }));
    assert.deepEqual([badZone.status, badZone.code], [400, "invalid_params"]);
    await call("delete_post", { id: created.id });
  });
});

describe("AI post images", () => {
  const offline = globalThis.fetch;
  const imagePrompts: string[] = [];
  let png = "";

  before(async () => {
    const sharp = (await import("sharp")).default;
    png = (await sharp({ create: { width: 400, height: 300, channels: 3, background: "#c08040" } }).png().toBuffer()).toString("base64");
    process.env.ANTHROPIC_API_KEY = "test-key";
    process.env.OAUTH_BASE_URL = "https://app.example.test";
    globalThis.fetch = (async (url: string | URL, init?: RequestInit) => {
      const address = String(url);
      if (address.startsWith("https://api.anthropic.com/")) {
        const answer = { refused: false, title: "Fresh bread", text: "Our bakers start at four, so the first loaves are out when we open the doors. Come by for a warm one.", button: "none" };
        return new Response(JSON.stringify({ content: [{ type: "text", text: JSON.stringify(answer) }], usage: { input_tokens: 10, output_tokens: 10 } }), { status: 200 });
      }
      if (address === "https://generativelanguage.googleapis.com/v1beta/models/gemini-3.1-flash-image:generateContent") {
        const prompt = (JSON.parse(String(init?.body)) as { contents: Array<{ parts: Array<{ text: string }> }> }).contents[0].parts[0].text;
        imagePrompts.push(prompt);
        if (/volcano/.test(prompt)) return new Response(JSON.stringify({ promptFeedback: { blockReason: "SAFETY" } }), { status: 200 });
        return new Response(JSON.stringify({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: png } }] }, finishReason: "STOP" }] }), { status: 200 });
      }
      throw new Error("The network is off in tests.");
    }) as typeof fetch;
    await db.creditBalance.upsert({ where: { accountId: context.accountId }, create: { accountId: context.accountId, balance: 200 }, update: { balance: { increment: 200 } } });
  });

  after(() => {
    delete process.env.ANTHROPIC_API_KEY;
    delete process.env.GEMINI_API_KEY;
    delete process.env.OAUTH_BASE_URL;
    globalThis.fetch = offline;
  });

  const balance = async () => (await db.creditBalance.findUniqueOrThrow({ where: { accountId: context.accountId } })).balance;

  it("generate_post_image is not configured without GEMINI_API_KEY", async () => {
    delete process.env.GEMINI_API_KEY;
    const off = await failureOf(call("generate_post_image", { prompt: "Warm bread on a wooden counter at dawn", idempotency_key: retryKey("live-img-off-0001") }));
    assert.deepEqual([off.status, off.code], [503, "not_configured"]);
  });

  it("generate_post_image draws from a post, attaches the image and charges the image price", async () => {
    process.env.GEMINI_API_KEY = "test-gemini";
    const created = await call("create_post_draft", { title: "Sourdough Saturday", text: "Fresh sourdough every Saturday at 7. Come early.", day: "2027-11-06", idempotency_key: retryKey("live-img-post-0001") });
    const before = await balance();
    const made = await call("generate_post_image", { post_id: created.id, language: "en", idempotency_key: retryKey("live-img-make-0001") });
    assert.equal(made.creditsCharged, 19);
    assert.match(String(made.url), /^https:\/\/app\.example\.test\/api\/uploads\/posts\/ai-/);
    assert.match(String(made.imageId), /^ai-/);
    assert.equal((made.post as Json).imageUrl, made.url);
    assert.match(imagePrompts.at(-1)!, /Scene: Sourdough Saturday\. Fresh sourdough every Saturday at 7\./);
    assert.match(String(made.prompt), /Scene: Sourdough Saturday\./);
    assert.ok(imagePrompts.at(-1)!.startsWith(String(made.prompt)));
    assert.equal(await balance(), before - 19);
    const again = await call("generate_post_image", { post_id: created.id, language: "en", idempotency_key: retryKey("live-img-make-0001") });
    assert.deepEqual(again, made);
    assert.equal(await balance(), before - 19);
    await call("delete_post", { id: created.id });
  });

  it("generate_post_image refuses unsafe prompts and refunds a safety block", async () => {
    process.env.GEMINI_API_KEY = "test-gemini";
    const before = await balance();
    const person = await failureOf(call("generate_post_image", { prompt: "A photo of Taylor Swift holding our bread", idempotency_key: retryKey("live-img-bad-0001") }));
    assert.deepEqual([person.status, person.code], [400, "invalid_params"]);
    const blocked = await failureOf(call("generate_post_image", { prompt: "A bakery next to an erupting volcano", idempotency_key: retryKey("live-img-bad-0002") }));
    assert.deepEqual([blocked.status, blocked.code], [422, "image_blocked"]);
    const nothing = await failureOf(call("generate_post_image", { idempotency_key: retryKey("live-img-bad-0003") }));
    assert.equal(nothing.status, 400);
    assert.equal(await balance(), before);
  });

  it("write_post_draft and fill_post_month add images with with_image", async () => {
    process.env.GEMINI_API_KEY = "test-gemini";
    const written = await call("write_post_draft", { topic: "sourdough on Saturday mornings", day: "2027-12-04", with_image: true, idempotency_key: retryKey("live-img-write-0001") });
    assert.equal(written.creditsCharged, 1 + 19);
    assert.match(String((written.post as Json).imageUrl), /\/api\/uploads\/posts\/ai-/);
    assert.equal(written.imageError, null);
    const filled = await call("fill_post_month", { count: 2, weekdays: ["monday"], start_day: "2028-01-01", with_image: true, idempotency_key: retryKey("live-img-month-0001") });
    assert.equal(filled.creditsCharged, 2 + 38);
    assert.equal(filled.imagesFailed, 0);
    for (const item of filled.posts as Json[]) assert.match(String(item.imageUrl), /\/api\/uploads\/posts\/ai-/);
    delete process.env.GEMINI_API_KEY;
    const off = await failureOf(call("fill_post_month", { count: 1, weekdays: ["monday"], start_day: "2028-02-01", with_image: true, idempotency_key: retryKey("live-img-month-0002") }));
    assert.deepEqual([off.status, off.code], [503, "not_configured"]);
    for (const item of [written.post as Json, ...(filled.posts as Json[])]) await call("delete_post", { id: item.id });
  });
});
