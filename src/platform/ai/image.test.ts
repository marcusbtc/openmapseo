import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { DEFAULT_GEMINI_IMAGE_MODEL, generateImage, geminiImageConfig, IMAGE_ASPECT_RATIO } from "./image";

const KEY = "AIza-test-key-123";
const PNG = Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 1, 2, 3, 4]);

type Call = { url: string; init: RequestInit };

function fetcher(answer: (call: Call) => Response | Promise<Response>) {
  const calls: Call[] = [];
  const run = (async (url: string | URL | Request, init?: RequestInit) => {
    const call = { url: String(url), init: init ?? {} };
    calls.push(call);
    return answer(call);
  }) as typeof fetch;
  return { calls, run };
}

const json = (body: unknown, status = 200) => new Response(JSON.stringify(body), { status, headers: { "content-type": "application/json" } });

const imageAnswer = {
  candidates: [{ content: { role: "model", parts: [{ inlineData: { mimeType: "image/png", data: PNG.toString("base64") } }] }, finishReason: "STOP" }],
  usageMetadata: { promptTokenCount: 40, candidatesTokenCount: 1290, candidatesTokensDetails: [{ modality: "IMAGE", tokenCount: 1290 }] },
};

const config = { apiKey: KEY, model: DEFAULT_GEMINI_IMAGE_MODEL };

describe("Gemini image config", () => {
  it("is off without a key and defaults to the flash image model", () => {
    assert.equal(geminiImageConfig(undefined, undefined), null);
    assert.equal(geminiImageConfig("  ", "x"), null);
    assert.deepEqual(geminiImageConfig(" k ", undefined), { apiKey: "k", model: "gemini-2.5-flash-image" });
    assert.deepEqual(geminiImageConfig("k", " gemini-3.1-flash-image "), { apiKey: "k", model: "gemini-3.1-flash-image" });
  });
});

describe("generate one image", () => {
  it("posts the prompt with the image modality and a 4:3 frame, and reads the inline image", async () => {
    const mock = fetcher(() => json(imageAnswer));
    const answer = await generateImage(config, "A bakery counter at dawn", mock.run);
    assert.equal(mock.calls.length, 1);
    const call = mock.calls[0];
    assert.equal(call.url, "https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash-image:generateContent");
    assert.equal(call.init.method, "POST");
    const headers = new Headers(call.init.headers);
    assert.equal(headers.get("x-goog-api-key"), KEY);
    assert.equal(headers.get("content-type"), "application/json");
    assert.ok(!call.url.includes(KEY));
    assert.deepEqual(JSON.parse(String(call.init.body)), {
      contents: [{ parts: [{ text: "A bakery counter at dawn" }] }],
      generationConfig: { responseModalities: ["IMAGE"], imageConfig: { aspectRatio: "4:3" } },
    });
    assert.equal(IMAGE_ASPECT_RATIO, "4:3");
    assert.ok(call.init.signal instanceof AbortSignal);
    assert.ok(answer.ok);
    assert.equal(answer.mimeType, "image/png");
    assert.deepEqual(Buffer.from(answer.bytes), PNG);
    assert.equal(answer.imageTokens, 1290);
  });

  it("reports a prompt the safety filter blocked", async () => {
    const mock = fetcher(() => json({ promptFeedback: { blockReason: "SAFETY" } }));
    const answer = await generateImage(config, "x", mock.run);
    assert.deepEqual(answer, { ok: false, failure: "blocked", detail: "prompt SAFETY" });
  });

  it("reports an image the safety filter stopped", async () => {
    const mock = fetcher(() => json({ candidates: [{ finishReason: "IMAGE_SAFETY", content: { parts: [] } }] }));
    const answer = await generateImage(config, "x", mock.run);
    assert.deepEqual(answer, { ok: false, failure: "blocked", detail: "finish IMAGE_SAFETY" });
  });

  it("treats an answer with text but no image as unavailable", async () => {
    const mock = fetcher(() => json({ candidates: [{ finishReason: "STOP", content: { parts: [{ text: "I cannot draw that." }] } }] }));
    const answer = await generateImage(config, "x", mock.run);
    assert.deepEqual(answer, { ok: false, failure: "unavailable", detail: "no image" });
  });

  it("gives up after the timeout and says so", async () => {
    const mock = fetcher(
      (call) =>
        new Promise<Response>((_resolve, reject) => {
          call.init.signal?.addEventListener("abort", () => reject(call.init.signal?.reason));
        }),
    );
    const started = Date.now();
    const answer = await generateImage(config, "x", mock.run, 50);
    assert.ok(Date.now() - started < 2000);
    assert.deepEqual(answer, { ok: false, failure: "timeout", detail: "timeout" });
  });

  it("splits refused keys from outages and never puts the key in the detail", async () => {
    const forbidden = await generateImage(config, "x", fetcher(() => json({ error: { message: `API key ${KEY} not valid` } }, 400)).run);
    assert.deepEqual(forbidden, { ok: false, failure: "rejected", detail: "http 400" });
    const busy = await generateImage(config, "x", fetcher(() => json({}, 429)).run);
    assert.deepEqual(busy, { ok: false, failure: "unavailable", detail: "http 429" });
    const down = await generateImage(config, "x", fetcher(() => { throw new TypeError(`fetch failed ${KEY}`); }).run);
    assert.equal(down.ok, false);
    assert.ok(!JSON.stringify(down).includes(KEY));
  });

  it("refuses an inline image that is not PNG, JPEG or WebP", async () => {
    const mock = fetcher(() => json({ candidates: [{ content: { parts: [{ inlineData: { mimeType: "image/png", data: Buffer.from("<svg/>").toString("base64") } }] } }] }));
    const answer = await generateImage(config, "x", mock.run);
    assert.deepEqual(answer, { ok: false, failure: "unavailable", detail: "not an image" });
  });
});
