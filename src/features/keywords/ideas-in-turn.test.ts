import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { ENDPOINT_VOLUME, IDEAS_ENDPOINT, type CallResponse } from "./dataforseo";
import { ideasInTurn } from "./ideas-in-turn";

const NAMES = ["running shoes", "trainers"];
const idea = (keyword: string) => ({ keyword, search_volume: 90, competition: "LOW", cpc: 1, monthly_searches: null });
const found = (...keywords: string[]): CallResponse => ({ ok: true, corpo: { status_code: 20000, tasks: [{ status_code: 20000, result: keywords.map(idea) }] } });

function provider(answers: Array<CallResponse | Error>) {
  const asked: Array<{ endpoint: string; known?: readonly string[]; about?: readonly string[] }> = [];
  let open = 0;
  return {
    asked,
    async ask(endpoint: string, _body?: unknown, hints: { known?: readonly string[]; about?: readonly string[] } = {}) {
      asked.push({ endpoint, ...hints });
      open += 1;
      assert.equal(open, 1, "one read at a time");
      await new Promise((resolve) => setTimeout(resolve, 2));
      open -= 1;
      const answer = answers.shift()!;
      if (answer instanceof Error) throw answer;
      return answer;
    },
  };
}

describe("keyword ideas read through openmapseo.com", () => {
  it("say what the person already has, so that a read with nothing new costs nothing", async () => {
    const google = provider([found("trail running shoes"), found("red running shoes"), found()]);
    const call = ideasInTurn(google.ask, { known: ["running shoes"], names: NAMES });
    await call(IDEAS_ENDPOINT, [{}]);
    await Promise.all([call(IDEAS_ENDPOINT, [{}]), call(IDEAS_ENDPOINT, [{}])]);
    assert.deepEqual(google.asked.map(({ known }) => known), [["running shoes"], ["running shoes", "trail running shoes"], ["running shoes", "trail running shoes", "red running shoes"]]);
    assert.deepEqual(google.asked.map(({ about }) => about), [[], NAMES, NAMES]);
  });

  it("go on after a read that failed", async () => {
    const google = provider([new Error("network"), { ok: false, corpo: null }, found("red running shoes")]);
    const call = ideasInTurn(google.ask, { known: [], names: NAMES });
    const answers = await Promise.allSettled([1, 2, 3].map(() => call(IDEAS_ENDPOINT, [{}])));
    assert.deepEqual(answers.map((answer) => (answer.status === "fulfilled" ? answer.value.ok : "thrown")), ["thrown", false, true]);
  });

  it("add nothing to the other reads", async () => {
    const google = provider([found()]);
    await ideasInTurn(google.ask, { known: ["running shoes"], names: NAMES })(ENDPOINT_VOLUME, [{}]);
    assert.deepEqual(google.asked, [{ endpoint: ENDPOINT_VOLUME }]);
  });
});
