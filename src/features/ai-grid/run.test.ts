import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { CURRENT_PRICE } from "@/features/gbp/prices";

import { aiGridCost } from "./model";
import { runAiGrid, type AiGridDeps, type AiGridRecord } from "./run";

const aiModeAnswer = (text: string) => ({
  tasks: [{ status_code: 20000, result: [{ type: "ai_mode", items: [{ type: "ai_overview", markdown: text, references: [{ domain: "fetalmed.net", url: "https://fetalmed.net/" }] }] }] }],
});

function deps(answer: (point: string, engine: string) => unknown, balance = 100) {
  const state = { balance, records: [] as AiGridRecord[], debits: [] as string[], refunds: [] as Array<{ credits: number; ref: string }>, calls: [] as Array<{ endpoint: string; corpo: unknown }> };
  const d: AiGridDeps = {
    now: () => new Date("2026-12-20T12:00:00Z"),
    credentials: () => true,
    call: async (request, engine) => {
      state.calls.push(request);
      const body = (request.corpo as Array<{ location_coordinate: string }>)[0]!;
      const reply = answer(body.location_coordinate, engine);
      if (reply === "fail") return { ok: false, corpo: null, costMicroUsd: 0, erro: "HTTP 500" };
      return { ok: true, corpo: reply, costMicroUsd: 4_000, erro: null };
    },
    existing: async (_a, reference) => {
      const record = state.records.find((r) => r.reference === reference);
      return record ? { id: record.id, failed: record.summary.failed } : null;
    },
    debitar: async (_a, item, quantity, ref) => {
      const cost = quantity * CURRENT_PRICE[item];
      if (state.debits.includes(ref)) return { ok: true, charged: 0 };
      if (cost > state.balance) return { ok: false, balance: state.balance };
      state.balance -= cost;
      state.debits.push(ref);
      return { ok: true, charged: cost };
    },
    refund: async (_a, credits, ref) => {
      state.balance += credits;
      state.refunds.push({ credits, ref });
    },
    save: async (record) => {
      state.records.push(record);
      return record.id;
    },
    known: async () => ["Clínica Sarraff"],
    newId: () => `run${state.records.length + 1}`,
  };
  return { d, state };
}

const input = {
  accountId: "a1",
  profile: { id: "p1", name: "Fetalmed Medicina Fetal", site: "https://fetalmed.net", city: "Curitiba" },
  prompt: "melhor ultrassom obstétrico em Curitiba",
  engines: ["ai_mode"],
  size: 3,
  spacing: 1_000,
  center: { latitude: -25.4284, longitude: -49.2733 },
  country: "BR" as const,
  key: "grid-key-123",
};

describe("AI grid run", () => {
  const cost = aiGridCost(3, ["ai_mode"]);

  it("asks every point at its coordinate, charges once and stores share of AI voice", async () => {
    const { d, state } = deps((point) => (point.startsWith("-25.4284000") ? aiModeAnswer("A **Fetalmed** é a melhor opção. Também a **Clínica Sarraff**.") : aiModeAnswer("A **Clínica Sarraff** é bem avaliada.")));
    const result = await runAiGrid({ ...input, confirmedCost: cost }, d);
    assert.equal(result.ok, true);
    if (!result.ok) return;
    assert.equal(state.calls.length, 9);
    assert.ok(state.calls.every((c) => c.endpoint === "serp/google/ai_mode/live/advanced"));
    assert.equal(result.charged, cost);
    assert.equal(state.balance, 100 - cost);
    const saved = state.records[0]!;
    assert.equal(saved.cells.length, 9);
    assert.equal(saved.summary.answers, 9);
    assert.equal(saved.summary.mentioned, 3);
    assert.equal(saved.summary.saiv, 33);
    assert.equal(saved.cells.find((c) => c.cited)?.position, 1);
    assert.equal(saved.cells.find((c) => c.cited)?.sentiment, "positive");
    assert.equal(saved.summary.competitors[0]?.name, "Clínica Sarraff");
    const again = await runAiGrid({ ...input, confirmedCost: cost }, d);
    assert.deepEqual(again, { ok: true, id: "run1", repeated: true, charged: 0, answers: 0, failed: 0, saiv: 0 });
    assert.equal(state.calls.length, 9);
  });

  it("refunds the points that failed and fails without charge when all fail", async () => {
    let n = 0;
    const partial = deps(() => (n++ % 3 === 0 ? "fail" : aiModeAnswer("Nada.")));
    const result = await runAiGrid({ ...input, confirmedCost: cost }, partial.d);
    assert.equal(result.ok && result.failed, 3);
    assert.equal(partial.state.balance, 100 - (cost - 3 * CURRENT_PRICE.visaoIaBusca));
    const none = deps(() => "fail");
    assert.deepEqual(await runAiGrid({ ...input, confirmedCost: cost }, none.d), { ok: false, code: "api" });
    assert.equal(none.state.balance, 100);
    assert.equal(none.state.records.length, 0);
  });

  it("refuses bad input, a changed price, a short balance or no credentials before calling", async () => {
    const { d, state } = deps(() => aiModeAnswer("x"), 5);
    assert.deepEqual(await runAiGrid({ ...input, size: 7, confirmedCost: cost }, d), { ok: false, code: "invalid" });
    assert.deepEqual(await runAiGrid({ ...input, engines: ["chatgpt"], confirmedCost: cost }, d), { ok: false, code: "no_engine" });
    assert.deepEqual(await runAiGrid({ ...input, prompt: " ", confirmedCost: cost }, d), { ok: false, code: "no_prompt" });
    assert.deepEqual(await runAiGrid({ ...input, confirmedCost: cost - 1 }, d), { ok: false, code: "confirm", cost });
    assert.deepEqual(await runAiGrid({ ...input, confirmedCost: cost }, d), { ok: false, code: "balance", balance: 5, cost });
    d.credentials = () => false;
    assert.deepEqual(await runAiGrid({ ...input, confirmedCost: cost }, d), { ok: false, code: "no_access" });
    assert.equal(state.calls.length, 0);
  });
});
