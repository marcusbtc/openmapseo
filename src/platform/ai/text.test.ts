import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { askAi, DEFAULT_TEXT_MODEL, TEXT_AIS, textAiConfig, type AiConfig, type TextAi } from "./text";

type Sent = { url: string; headers: Record<string, string>; body: Record<string, unknown> };

const REQUEST = { system: "s", user: "u", maxTokens: 50 };

function server(status: number, body: unknown) {
  const sent: Sent[] = [];
  const fetcher = (async (url: string, init: RequestInit) => {
    sent.push({ url, headers: init.headers as Record<string, string>, body: JSON.parse(String(init.body)) });
    return new Response(typeof body === "string" ? body : JSON.stringify(body), { status });
  }) as unknown as typeof fetch;
  return { sent, fetcher };
}

const config = (provider: TextAi, model?: string): AiConfig => textAiConfig(provider, "k-secret", model)!;

async function bodyFor(provider: TextAi, model: string) {
  const { sent, fetcher } = server(500, {});
  await askAi(config(provider, model), REQUEST, fetcher);
  return sent[0].body;
}

const ANSWERS: Record<TextAi, unknown> = {
  anthropic: { stop_reason: "end_turn", content: [{ type: "thinking", thinking: "hm" }, { type: "text", text: "Hello " }, { type: "text", text: "Ana." }], usage: { input_tokens: 9, output_tokens: 3 } },
  openai: { status: "completed", output: [{ type: "reasoning", summary: [] }, { type: "message", content: [{ type: "output_text", text: "Hello Ana." }] }], usage: { input_tokens: 9, output_tokens: 3 } },
  gemini: { candidates: [{ finishReason: "STOP", content: { parts: [{ text: "hm", thought: true }, { text: "Hello " }, { text: "Ana." }] } }], usageMetadata: { promptTokenCount: 9, candidatesTokenCount: 2, thoughtsTokenCount: 1 } },
};

const CUT: Record<TextAi, unknown> = {
  anthropic: { stop_reason: "max_tokens", content: [{ type: "text", text: "Thanks, An" }] },
  openai: { status: "incomplete", incomplete_details: { reason: "max_output_tokens" }, output: [{ type: "message", content: [{ type: "output_text", text: "Thanks, An" }] }] },
  gemini: { candidates: [{ finishReason: "MAX_TOKENS", content: { parts: [{ text: "Thanks, An" }] } }] },
};

const REFUSED: Record<TextAi, unknown[]> = {
  anthropic: [{ stop_reason: "refusal", content: [{ type: "text", text: "I" }] }],
  openai: [
    { status: "completed", output: [{ type: "message", content: [{ type: "refusal", refusal: "no" }] }] },
    { status: "incomplete", incomplete_details: { reason: "content_filter" }, output: [] },
  ],
  gemini: [{ promptFeedback: { blockReason: "SAFETY" } }, { candidates: [{ finishReason: "SAFETY", content: { parts: [{ text: "I" }] } }] }],
};

describe("text AI", () => {
  it("is off without a key, trims what was pasted and fills in the default model", () => {
    for (const provider of TEXT_AIS) {
      assert.equal(textAiConfig(provider, undefined, "m"), null);
      assert.equal(textAiConfig(provider, "  ", "m"), null);
      assert.deepEqual(textAiConfig(provider, " k ", " "), { provider, apiKey: "k", model: DEFAULT_TEXT_MODEL[provider] });
    }
    assert.equal(textAiConfig("gemini", "k", "models/gemini-3.8-flash")?.model, "gemini-3.8-flash");
  });

  it("sends the key in the header of its own provider, never in the address", async () => {
    const where: Record<TextAi, [string, string, string]> = {
      anthropic: ["https://api.anthropic.com/v1/messages", "x-api-key", "k-secret"],
      openai: ["https://api.openai.com/v1/responses", "authorization", "Bearer k-secret"],
      gemini: [`https://generativelanguage.googleapis.com/v1beta/models/${DEFAULT_TEXT_MODEL.gemini}:generateContent`, "x-goog-api-key", "k-secret"],
    };
    for (const provider of TEXT_AIS) {
      const { sent, fetcher } = server(200, ANSWERS[provider]);
      await askAi(config(provider), REQUEST, fetcher);
      const [url, header, value] = where[provider];
      assert.equal(sent[0].url, url);
      assert.equal(sent[0].headers[header], value);
    }
  });

  it("keeps the instructions apart from the text of the user", async () => {
    const claude = await bodyFor("anthropic", "claude-haiku-5-5");
    assert.deepEqual([claude.system, claude.messages], ["s", [{ role: "user", content: "u" }]]);
    const gpt = await bodyFor("openai", "gpt-6-luna");
    assert.deepEqual([gpt.instructions, gpt.input, gpt.store], ["s", "u", false]);
    const gemini = await bodyFor("gemini", "gemini-3.5-flash-lite");
    assert.deepEqual([gemini.systemInstruction, gemini.contents], [{ parts: [{ text: "s" }] }, [{ role: "user", parts: [{ text: "u" }] }]]);
  });

  it("asks each model for the least thinking it accepts, with room for models that always think", async () => {
    const claude = await bodyFor("anthropic", "claude-haiku-5-5");
    assert.deepEqual([claude.thinking, claude.max_tokens], [{ type: "disabled" }, 50]);
    for (const model of ["claude-opus-5-6", "claude-sonnet-5-6", "claude-fable-5-2"]) {
      const body = await bodyFor("anthropic", model);
      assert.equal(body.thinking, undefined, model);
      assert.deepEqual(body.output_config, { effort: "low" }, model);
      assert.ok(Number(body.max_tokens) > 1000, model);
    }
    assert.deepEqual((await bodyFor("anthropic", "claude-opus-4-8")).thinking, { type: "disabled" });
    assert.deepEqual((await bodyFor("openai", "gpt-6-luna")).reasoning, { effort: "none" });
    assert.equal((await bodyFor("openai", "gpt-4.1-mini")).reasoning, undefined);
    assert.deepEqual((await bodyFor("openai", "gpt-5-mini")).reasoning, { effort: "low" });
    const level = async (model: string) => ((await bodyFor("gemini", model)).generationConfig as { thinkingConfig?: unknown }).thinkingConfig;
    assert.deepEqual(await level("gemini-3.5-flash-lite"), { thinkingLevel: "minimal" });
    assert.deepEqual(await level("gemini-3.8-flash"), { thinkingLevel: "low" });
    assert.equal(await level("gemini-2.5-flash"), undefined);
  });

  it("reads the answer without the thinking", async () => {
    for (const provider of TEXT_AIS) {
      assert.deepEqual(await askAi(config(provider), REQUEST, server(200, ANSWERS[provider]).fetcher), { ok: true, text: "Hello Ana.", inputTokens: 9, outputTokens: 3 }, provider);
    }
  });

  it("does not hand over a cut, refused or empty answer", async () => {
    for (const provider of TEXT_AIS) {
      assert.deepEqual(await askAi(config(provider), REQUEST, server(200, CUT[provider]).fetcher), { ok: false, failure: "unavailable", detail: "cut at the token limit" }, provider);
      for (const body of REFUSED[provider]) assert.deepEqual(await askAi(config(provider), REQUEST, server(200, body).fetcher), { ok: false, failure: "rejected", detail: "refused by the model" }, provider);
      assert.deepEqual(await askAi(config(provider), REQUEST, server(200, {}).fetcher), { ok: false, failure: "unavailable", detail: "empty answer" }, provider);
    }
  });

  it("tells a bad key from a bad model, a refusal and an outage", async () => {
    const ask = (provider: TextAi, status: number, body: unknown) => askAi(config(provider), REQUEST, server(status, body).fetcher);
    assert.deepEqual(await ask("anthropic", 401, { error: { type: "authentication_error" } }), { ok: false, failure: "key", detail: "http 401 authentication_error" });
    assert.deepEqual(await ask("openai", 401, { error: { code: "invalid_api_key", message: "Incorrect API key provided: k-secret" } }), { ok: false, failure: "key", detail: "http 401 invalid_api_key" });
    assert.deepEqual(await ask("gemini", 400, { error: { status: "INVALID_ARGUMENT", details: [{ reason: "API_KEY_INVALID" }] } }), { ok: false, failure: "key", detail: "http 400 API_KEY_INVALID" });
    assert.deepEqual(await ask("gemini", 404, { error: { code: 404, status: "NOT_FOUND" } }), { ok: false, failure: "model", detail: "http 404 NOT_FOUND" });
    assert.deepEqual(await ask("anthropic", 400, { error: { type: "invalid_request_error" } }), { ok: false, failure: "rejected", detail: "http 400 invalid_request_error" });
    assert.deepEqual(await ask("openai", 429, { error: { code: "insufficient_quota" } }), { ok: false, failure: "unavailable", detail: "http 429 insufficient_quota" });
    assert.deepEqual(await ask("anthropic", 529, "<html>busy</html>"), { ok: false, failure: "unavailable", detail: "http 529" });
  });

  it("never repeats provider text that could hold the key", async () => {
    const answer = await askAi(config("openai"), REQUEST, server(400, { error: { code: "Bad key: k-secret!", message: "k-secret" } }).fetcher);
    assert.deepEqual(answer, { ok: false, failure: "rejected", detail: "http 400" });
  });

  it("reports a network failure without throwing", async () => {
    const down = (async () => {
      throw new TypeError("fetch failed");
    }) as unknown as typeof fetch;
    assert.deepEqual(await askAi(config("gemini"), REQUEST, down), { ok: false, failure: "unavailable", detail: "TypeError" });
  });
});
