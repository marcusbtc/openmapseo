import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import sharp from "sharp";

import type { ReferenceImage } from "@/platform/ai/image";
import type { AiAnswer } from "@/platform/ai/text";
import { hangUntilAborted } from "@/platform/test-support";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "ai-images-"));
process.env.DATABASE_URL = `file:${path.join(directory, "images.db")}`;
process.env.OAUTH_BASE_URL = "https://app.example.test";
delete process.env.BILLING;
delete process.env.GEMINI_API_KEY;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { generateImage } = await import("@/platform/ai/image");
const { aiImagesOn, generatePostImage, defaultImagePrompt, POST_IMAGE_ITEM } = await import("./ai-image");
const { readLibrary } = await import("./image-library");
const { fillMonth } = await import("../writing/ai-drafts");
const { readAccountSchedule } = await import("../scheduling/schedule");
const { quote } = await import("@/features/gbp/prices");

const PNG = await sharp({ create: { width: 400, height: 300, channels: 3, background: "#c08040" } }).png().toBuffer();
const PRICE = quote("postImage");

const imageBody = { candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: PNG.toString("base64") } }] }, finishReason: "STOP" }], usageMetadata: { candidatesTokenCount: 1290 } };
const blockedBody = { promptFeedback: { blockReason: "SAFETY" } };

type Answer = "image" | "blocked" | "hang" | "down";

function gemini(answers: Answer[]) {
  const prompts: string[] = [];
  const photos: number[] = [];
  const fetcher = (async (_url: string | URL | Request, init?: RequestInit) => {
    const body = JSON.parse(String(init?.body)) as { contents: Array<{ parts: Array<{ text: string; inlineData?: object }> }> };
    prompts.push(body.contents[0].parts[0].text);
    photos.push(body.contents[0].parts.filter((part) => part.inlineData).length);
    const answer = answers[Math.min(prompts.length - 1, answers.length - 1)];
    if (answer === "hang") return hangUntilAborted(init?.signal);
    if (answer === "down") return new Response("{}", { status: 503 });
    return new Response(JSON.stringify(answer === "image" ? imageBody : blockedBody), { status: 200 });
  }) as typeof fetch;
  const config = { apiKey: "test-key", model: "gemini-3.1-flash-image" };
  return { prompts, photos, deps: { config, generate: (c: typeof config, prompt: string, references: readonly ReferenceImage[]) => generateImage(c, prompt, fetcher, 40, references) } };
}

let serial = 0;

async function account(balance: number) {
  serial += 1;
  const created = await db.account.create({ data: { name: `Bakery ${serial}` } });
  const business = await db.googleProfile.create({ data: { accountId: created.id, name: "Padaria Bella Paulista", city: "São Paulo", category: "Padaria", site: "padariabellapaulista.com.br", source: "manual", favorite: true } });
  await db.creditBalance.create({ data: { accountId: created.id, balance } });
  return { accountId: created.id, profileId: business.id };
}

const balanceOf = async (accountId: string) => (await db.creditBalance.findUniqueOrThrow({ where: { accountId } })).balance;
const movements = (accountId: string) => db.creditMovement.findMany({ where: { accountId }, orderBy: { createdAt: "asc" }, select: { type: true, credits: true, item: true } });

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

const PROMPT = "Warm sourdough loaves on a wooden counter in morning light";

describe("generate a post image with AI", () => {
  it("is off without GEMINI_API_KEY and on with it", async () => {
    delete process.env.GEMINI_API_KEY;
    assert.equal(await aiImagesOn(), false);
    process.env.GEMINI_API_KEY = "k";
    assert.equal(await aiImagesOn(), true);
    delete process.env.GEMINI_API_KEY;
  });

  it("refuses without a key and charges nothing", async () => {
    const { accountId, profileId } = await account(50);
    const result = await generatePostImage(accountId, profileId, { prompt: PROMPT }, "k-off");
    assert.deepEqual(result, { ok: false, error: "off" });
    assert.equal(await balanceOf(accountId), 50);
  });

  it("charges the image price once and stores the image as a post photo", async () => {
    const { accountId, profileId } = await account(50);
    const mock = gemini(["image"]);
    const result = await generatePostImage(accountId, profileId, { prompt: PROMPT }, "k-ok", mock.deps);
    assert.ok(result.ok);
    assert.equal(result.charged, PRICE);
    assert.equal(POST_IMAGE_ITEM, "postImage");
    assert.match(result.url, /^https:\/\/app\.example\.test\/api\/uploads\/posts\/ai-[0-9a-f-]{36}\.jpg$/);
    assert.match(result.imageId, /^ai-[0-9a-f-]{36}$/);
    assert.equal(mock.prompts.length, 1);
    assert.ok(mock.prompts[0].startsWith(PROMPT));
    const stored = await db.storedFile.findFirstOrThrow({ where: { path: `posts/${result.imageId}.jpg` } });
    assert.equal(stored.type, "image/jpeg");
    assert.equal(await balanceOf(accountId), 50 - PRICE);
    assert.deepEqual(await movements(accountId), [{ type: "gasto", credits: -PRICE, item: "postImage" }]);
  });

  it("refunds a prompt Google's safety filter blocked", async () => {
    const { accountId, profileId } = await account(50);
    const result = await generatePostImage(accountId, profileId, { prompt: PROMPT }, "k-blocked", gemini(["blocked"]).deps);
    assert.deepEqual(result, { ok: false, error: "blocked" });
    assert.equal(await balanceOf(accountId), 50);
    assert.deepEqual((await movements(accountId)).map((row) => row.type), ["gasto", "reembolso"]);
  });

  it("refunds a call that timed out or failed", async () => {
    const { accountId, profileId } = await account(50);
    assert.deepEqual(await generatePostImage(accountId, profileId, { prompt: PROMPT }, "k-hang", gemini(["hang"]).deps), { ok: false, error: "timeout" });
    assert.deepEqual(await generatePostImage(accountId, profileId, { prompt: PROMPT }, "k-down", gemini(["down"]).deps), { ok: false, error: "ia" });
    assert.equal(await balanceOf(accountId), 50);
  });

  it("refuses unsafe prompts and a short balance before calling the model", async () => {
    const { accountId, profileId } = await account(PRICE - 1);
    const mock = gemini(["image"]);
    assert.deepEqual(await generatePostImage(accountId, profileId, { prompt: "A selfie with Taylor Swift at the counter" }, "k-p", mock.deps), { ok: false, error: "person" });
    assert.deepEqual(await generatePostImage(accountId, profileId, { prompt: PROMPT }, "k-s", mock.deps), { ok: false, error: "saldo" });
    assert.equal(mock.prompts.length, 0);
    assert.equal(await balanceOf(accountId), PRICE - 1);
  });

  it("asks for no image and charges nothing when Google could not load it from this server", async () => {
    const { accountId, profileId } = await account(200);
    const mock = gemini(["image"]);
    const writer = { config: { provider: "anthropic" as const, apiKey: "test", model: "test-model" }, ask: async () => draftText("Fresh bread") };
    process.env.OAUTH_BASE_URL = "http://192.168.0.10:3000";
    const image = await generatePostImage(accountId, profileId, { prompt: PROMPT }, "k-address", mock.deps);
    const month = await fillMonth(accountId, profileId, { count: 2, weekdays: [1, 3], topic: "", language: "en", tone: "friendly", start: "2027-03-01", timeZone: "UTC", withImage: true }, "m-address", writer, mock.deps);
    process.env.OAUTH_BASE_URL = "https://app.example.test";
    assert.deepEqual([image, month], [{ ok: false, error: "store" }, { ok: false, error: "imagesOff" }]);
    assert.deepEqual([mock.prompts.length, await balanceOf(accountId)], [0, 200]);
  });

  it("charges each try, so a second try with a new key is charged again", async () => {
    const { accountId, profileId } = await account(50);
    const mock = gemini(["image"]);
    assert.ok((await generatePostImage(accountId, profileId, { prompt: PROMPT }, "k-1", mock.deps)).ok);
    assert.ok((await generatePostImage(accountId, profileId, { prompt: PROMPT }, "k-2", mock.deps)).ok);
    assert.equal(await balanceOf(accountId), 50 - 2 * PRICE);
    assert.deepEqual(await generatePostImage(accountId, profileId, { prompt: PROMPT }, "k-2", mock.deps), { ok: false, error: "repeat" });
  });

  it("builds the default prompt in the post language from the business and the post", async () => {
    const { accountId, profileId } = await account(0);
    const prompt = await defaultImagePrompt(accountId, profileId, "pt-BR", { titulo: "Pão de fermentação natural", texto: "Sai do forno às 7h todo sábado. Venha cedo." });
    assert.match(prompt, /^Uma foto realista/);
    assert.ok(prompt.includes("Padaria Bella Paulista, Padaria, em São Paulo"));
    assert.ok(prompt.includes("Cena: Pão de fermentação natural. Sai do forno às 7h todo sábado."));
    assert.ok(prompt.includes("Sem texto"));
  });
});

describe("images of a business with a saved brand", () => {
  const branded = async () => {
    const ids = await account(100);
    const path = `profile-brand/reference-${ids.profileId}.png`;
    await db.storedFile.create({ data: { path, type: "image/png", size: PNG.length, data: new Uint8Array(PNG) } });
    await db.profileBrand.create({ data: { ...ids, color: "#1F6E8C", accent: "#8BBF4B", imageStyle: "Close shots on a wooden table", referencesJson: JSON.stringify([`/api/uploads/${path}`, "/api/uploads/profile-brand/gone.png"]) } });
    return ids;
  };

  it("puts the colors and the style in the default prompt, which still passes the safety check", async () => {
    const { accountId, profileId } = await branded();
    const mock = gemini(["image"]);
    for (const [language, colors] of [["en", "Color accents close to"], ["pt-BR", "Detalhes em cores próximas de"], ["es", "Detalles en colores cercanos a"]] as const) {
      const prompt = await defaultImagePrompt(accountId, profileId, language, { titulo: "Fresh bread", texto: "Out at seven." });
      assert.ok(prompt.includes(`${colors} #1F6E8C, #8BBF4B. Close shots on a wooden table.`), prompt);
      assert.ok((await generatePostImage(accountId, profileId, { prompt }, `k-${language}`, mock.deps)).ok, language);
    }
    assert.deepEqual(mock.photos, [1, 1, 1]);
  });

  it("sends only the photos chosen for one image, and refuses a photo it cannot read before charging", async () => {
    const { accountId, profileId } = await branded();
    const mock = gemini(["image"]);
    assert.ok((await generatePostImage(accountId, profileId, { prompt: PROMPT, references: [] }, "r-none", mock.deps)).ok);
    const own = `posts/photo-${"a".repeat(8)}-0000-4000-8000-${profileId.replace(/[^0-9a-f]/g, "").padEnd(12, "0").slice(0, 12)}.jpg`;
    await db.storedFile.create({ data: { path: own, type: "image/png", size: PNG.length, data: new Uint8Array(PNG) } });
    assert.ok((await generatePostImage(accountId, profileId, { prompt: PROMPT, references: [`https://app.example.test/api/uploads/${own}`] }, "r-own", mock.deps)).ok);
    assert.deepEqual(mock.photos, [0, 1]);
    const before = await balanceOf(accountId);
    for (const url of ["/api/uploads/profile-brand/reference-other.png", "http://169.254.169.254/latest", "https://lh3.googleusercontent.com.evil.test/a"]) {
      assert.deepEqual(await generatePostImage(accountId, profileId, { prompt: PROMPT, references: [url] }, `r-${url}`, mock.deps), { ok: false, error: "reference" });
    }
    assert.equal(await balanceOf(accountId), before);
  });

  it("needs a photo to improve and a saved logo to place, and charges nothing without them", async () => {
    const { accountId, profileId } = await account(50);
    const mock = gemini(["image"]);
    assert.deepEqual(await generatePostImage(accountId, profileId, { prompt: PROMPT, recipe: "photo" }, "p-none", mock.deps), { ok: false, error: "reference" });
    assert.deepEqual(await generatePostImage(accountId, profileId, { prompt: PROMPT, logo: true }, "l-none", mock.deps), { ok: false, error: "logo" });
    assert.equal(mock.prompts.length, 0);
    assert.equal(await balanceOf(accountId), 50);
  });

  it("keeps every image it makes in the library of that business only", async () => {
    const first = await account(100);
    const second = await account(100);
    const mock = gemini(["image", "blocked", "image"]);
    const made = await generatePostImage(first.accountId, first.profileId, { prompt: PROMPT, recipe: "work" }, "b-1", mock.deps);
    await generatePostImage(first.accountId, first.profileId, { prompt: PROMPT }, "b-2", mock.deps);
    assert.ok(made.ok);
    assert.deepEqual((await readLibrary(first.accountId, first.profileId)).map((image) => image.url), [made.url]);
    assert.deepEqual(await readLibrary(second.accountId, second.profileId), []);
    assert.deepEqual(await readLibrary(second.accountId, first.profileId), []);
  });

  it("sends the reference photos for each image of the month, and none for a business without them", async () => {
    const { accountId, profileId } = await branded();
    const mock = gemini(["image"]);
    const writer = { config: { provider: "anthropic" as const, apiKey: "test", model: "test-model" }, ask: async () => draftText("Fresh bread") };
    assert.ok((await fillMonth(accountId, profileId, { count: 2, weekdays: [1, 3], topic: "", language: "en", tone: "friendly", start: "2027-03-01", timeZone: "UTC", withImage: true }, "m-brand", writer, mock.deps)).ok);
    assert.deepEqual(mock.photos, [1, 1]);
    const plain = await account(100);
    const other = gemini(["image"]);
    assert.ok((await generatePostImage(plain.accountId, plain.profileId, { prompt: PROMPT }, "k-plain", other.deps)).ok);
    assert.deepEqual(other.photos, [0]);
  });
});

const draftText = (title: string): AiAnswer => ({ ok: true, text: JSON.stringify({ refused: false, title, text: `${title}. Our bakery bakes it fresh every morning in São Paulo, and the first batch is out at seven.`, button: "none" }), inputTokens: 1, outputTokens: 1 });

describe("fill the month with images", () => {
  const writer = { config: { provider: "anthropic" as const, apiKey: "test", model: "test-model" }, ask: async () => draftText("Fresh bread") };
  const month = { count: 3, weekdays: [1, 3, 5], topic: "", language: "en" as const, tone: "friendly" as const, start: "2027-03-01", timeZone: "UTC", withImage: true };
  const draftPrice = quote("rascunhoIaNossa");

  it("adds an AI image to each new draft and charges drafts plus images", async () => {
    const { accountId, profileId } = await account(100);
    const mock = gemini(["image"]);
    const result = await fillMonth(accountId, profileId, month, "m-1", writer, mock.deps);
    assert.ok(result.ok);
    assert.equal(result.created.length, 3);
    assert.equal(result.imagesFailed, 0);
    assert.equal(result.charged, 3 * draftPrice + 3 * PRICE);
    const reading = await readAccountSchedule(accountId);
    assert.ok(reading.ok);
    for (const post of reading.schedule.posts) assert.match(post.imageUrl ?? "", /\/api\/uploads\/posts\/ai-/);
    assert.equal(mock.prompts.length, 3);
    assert.ok(mock.prompts.every((prompt) => prompt.includes("Padaria Bella Paulista") && prompt.includes("Fresh bread")));
    assert.equal(await balanceOf(accountId), 100 - result.charged);
  });

  it("keeps the drafts and refunds the images that failed", async () => {
    const { accountId, profileId } = await account(100);
    const mock = gemini(["image", "blocked", "blocked"]);
    const result = await fillMonth(accountId, profileId, month, "m-2", writer, mock.deps);
    assert.ok(result.ok);
    assert.equal(result.created.length, 3);
    assert.equal(result.imagesFailed, 2);
    assert.equal(result.charged, 3 * draftPrice + PRICE);
    assert.equal(await balanceOf(accountId), 100 - 3 * draftPrice - PRICE);
  });

  it("refuses images when the server has no image key, before charging", async () => {
    const { accountId, profileId } = await account(100);
    const result = await fillMonth(accountId, profileId, month, "m-3", writer, { config: null, generate: async () => ({ ok: false, failure: "unavailable", detail: "" }) });
    assert.deepEqual(result, { ok: false, error: "imagesOff" });
    assert.equal(await balanceOf(accountId), 100);
  });

  it("refuses when the balance does not cover drafts and images, charging nothing", async () => {
    const { accountId, profileId } = await account(3 * draftPrice + PRICE);
    const result = await fillMonth(accountId, profileId, month, "m-4", writer, gemini(["image"]).deps);
    assert.deepEqual(result, { ok: false, error: "saldo" });
    assert.equal(await balanceOf(accountId), 3 * draftPrice + PRICE);
  });

  it("writes no image when it was not asked", async () => {
    const { accountId, profileId } = await account(100);
    const mock = gemini(["image"]);
    const result = await fillMonth(accountId, profileId, { ...month, withImage: false }, "m-5", writer, mock.deps);
    assert.ok(result.ok);
    assert.equal(mock.prompts.length, 0);
    assert.equal(result.charged, 3 * draftPrice);
  });
});
