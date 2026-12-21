import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { CURRENT_PRICE } from "@/features/gbp/prices";

import { AI_ENGINES, ENGINE_PRICE_ITEM, GRID_ENGINES, aiRequest, engineQuotedMicro, readResponse } from "./read";
import { runCost } from "./check";

const profile = { name: "Fetalmed Medicina Fetal", site: "https://www.fetalmed.net" };

const claudeBody = {
  tasks: [
    {
      status_code: 20000,
      result: [
        {
          model_name: "claude-haiku-4-5-20251001",
          items: [
            {
              type: "message",
              sections: [
                {
                  type: "text",
                  text: "Uma das opções mais fortes em Curitiba é a **Fetalmed – Medicina Fetal**. Outras: **Clínica Sarraff** e **Clínica Vous**.",
                  annotations: [
                    { title: "Home - Fetalmed", url: "https://www.fetalmed.net/" },
                    { title: "Clinica Vous", url: "https://clinicavous.com.br/" },
                  ],
                },
              ],
            },
          ],
        },
      ],
    },
  ],
};

const aiModeBody = {
  tasks: [
    {
      status_code: 20000,
      result: [
        {
          type: "ai_mode",
          items: [
            {
              type: "ai_overview",
              markdown: "Para ultrassom em Curitiba, a **Clínica Sarraff** é bem avaliada.",
              references: [{ type: "ai_overview_reference", domain: "clinicasarraff.com.br", url: "https://clinicasarraff.com.br/", title: "Sarraff" }],
            },
          ],
        },
      ],
    },
  ],
};

describe("AI engines", () => {
  it("lists AI Mode, Claude and Perplexity next to the first three, and only Google's two take a map point", () => {
    assert.deepEqual([...AI_ENGINES], ["google", "ai_mode", "chatgpt", "gemini", "claude", "perplexity"]);
    assert.deepEqual([...GRID_ENGINES], ["google", "ai_mode"]);
  });

  it("prices each engine from its own item: AI Mode costs the same as the other $0.004 checks", () => {
    assert.equal(ENGINE_PRICE_ITEM.ai_mode, "visaoIaBusca");
    assert.equal(ENGINE_PRICE_ITEM.claude, "aiAnswerClaude");
    assert.equal(ENGINE_PRICE_ITEM.perplexity, "aiAnswerPerplexity");
    assert.equal(CURRENT_PRICE.aiAnswerClaude, 8);
    assert.equal(CURRENT_PRICE.aiAnswerPerplexity, 3);
    assert.equal(runCost(2, ["google", "claude", "perplexity"]), 2 * 2 + 2 * 8 + 2 * 3);
    assert.equal(runCost(0, ["google"]), 0);
    assert.equal(engineQuotedMicro("ai_mode"), 4_000);
    assert.ok(engineQuotedMicro("claude") > engineQuotedMicro("perplexity"));
  });

  it("asks AI Mode and Google at a map point when one is given, and the assistants by country and city", () => {
    const point = { latitude: -25.4284, longitude: -49.2733 };
    assert.deepEqual(aiRequest("ai_mode", "ultrassom", "BR", { point }), {
      endpoint: "serp/google/ai_mode/live/advanced",
      corpo: [{ keyword: "ultrassom", location_coordinate: "-25.4284000,-49.2733000,14z", language_code: "pt" }],
    });
    assert.deepEqual(aiRequest("google", "ultrassom", "BR", { point }).corpo, [
      { keyword: "ultrassom", location_coordinate: "-25.4284000,-49.2733000,200", language_code: "pt", device: "desktop", depth: 10, load_async_ai_overview: true },
    ]);
    assert.deepEqual(aiRequest("ai_mode", "ultrassom", "BR").corpo, [{ keyword: "ultrassom", location_name: "Brazil", language_code: "pt" }]);
    assert.deepEqual(aiRequest("claude", "ultrassom", "BR", { city: "Curitiba" }), {
      endpoint: "ai_optimization/claude/llm_responses/live",
      corpo: [{ user_prompt: "ultrassom", model_name: "claude-haiku-4-5", max_output_tokens: 700, web_search: true, force_web_search: true, web_search_country_iso_code: "BR", web_search_city: "Curitiba" }],
    });
    assert.deepEqual(aiRequest("perplexity", "ultrassom", "PY").corpo, [{ user_prompt: "ultrassom", model_name: "sonar", max_output_tokens: 700, web_search_country_iso_code: "PY" }]);
  });

  it("reads a Claude or Perplexity answer: text, cited links, the business and the others in bold", () => {
    const reading = readResponse("claude", claudeBody, profile)!;
    assert.equal(reading.hasAnswer, true);
    assert.equal(reading.cited, true);
    assert.equal(reading.siteIsSource, true);
    assert.deepEqual(reading.sources.map((s) => s.domain), ["fetalmed.net", "clinicavous.com.br"]);
    assert.deepEqual(reading.others, ["Clínica Sarraff", "Clínica Vous"]);
    assert.equal(readResponse("perplexity", claudeBody, profile)?.cited, true);
  });

  it("reads AI Mode like Google's AI answer", () => {
    const reading = readResponse("ai_mode", aiModeBody, profile)!;
    assert.equal(reading.hasAnswer, true);
    assert.equal(reading.cited, false);
    assert.deepEqual(reading.others, ["Clínica Sarraff"]);
  });
});
