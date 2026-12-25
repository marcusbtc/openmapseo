import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { researchPrompts, type ResearchDeps } from "./research";

function deps(answer: string | null, balance = 10) {
  const state = { balance, saved: [] as string[][], refunds: [] as string[], charges: [] as string[] };
  const d: ResearchDeps = {
    config: { provider: "anthropic" as const, apiKey: "k", model: "m" },
    ask: async () => (answer === null ? { ok: false, failure: "unavailable", detail: "x" } : { ok: true, text: answer, inputTokens: 1, outputTokens: 1 }),
    facts: async () => ({ name: "Fetalmed", categories: ["Clínica de ultrassom"], services: [], city: "Curitiba", keywords: [] }),
    charge: (_a, reference) => ({
      reference,
      book: async () => {
        if (state.charges.includes(reference)) return { ok: false, code: "repeat" };
        if (balance < 1) return { ok: false, code: "balance" };
        state.charges.push(reference);
        state.balance -= 1;
        return { ok: true, charged: 1 };
      },
      refund: async (credits, refundReference) => {
        state.balance += credits;
        state.refunds.push(refundReference);
      },
    }),
    save: async (_a, _p, prompts) => {
      state.saved.push(prompts);
    },
  };
  return { d, state };
}

const twenty = Array.from({ length: 20 }, (_, i) => `${i + 1}. Pergunta número ${i + 1} sobre ultrassom em Curitiba?`).join("\n");

describe("AI prompt research run", () => {
  it("charges one AI draft unit, saves the suggestions for the profile and returns them", async () => {
    const { d, state } = deps(twenty);
    const result = await researchPrompts("a1", "p1", "research-key-1", "pt-BR", d);
    assert.equal(result.ok, true);
    assert.equal(result.ok && result.prompts.length, 20);
    assert.equal(result.ok && result.charged, 1);
    assert.equal(state.saved[0]?.length, 20);
    assert.equal(state.balance, 9);
  });

  it("refunds when the model fails or answers too few prompts", async () => {
    const failed = deps(null);
    assert.deepEqual(await researchPrompts("a1", "p1", "research-key-1", "en", failed.d), { ok: false, code: "ai" });
    assert.equal(failed.state.balance, 10);
    const short = deps("one prompt here?");
    assert.deepEqual(await researchPrompts("a1", "p1", "research-key-1", "en", short.d), { ok: false, code: "ai" });
    assert.equal(short.state.balance, 10);
    assert.equal(short.state.saved.length, 0);
  });

  it("is off without an AI key, refuses a bad key, a short balance and a repeat", async () => {
    const off = deps(twenty);
    off.d.config = null;
    assert.deepEqual(await researchPrompts("a1", "p1", "research-key-1", "en", off.d), { ok: false, code: "off" });
    assert.deepEqual(await researchPrompts("a1", "p1", "x", "en", deps(twenty).d), { ok: false, code: "invalid" });
    assert.deepEqual(await researchPrompts("a1", "p1", "research-key-1", "en", deps(twenty, 0).d), { ok: false, code: "balance" });
    const twice = deps(twenty);
    await researchPrompts("a1", "p1", "research-key-1", "en", twice.d);
    assert.deepEqual(await researchPrompts("a1", "p1", "research-key-1", "en", twice.d), { ok: false, code: "repeat" });
  });
});
