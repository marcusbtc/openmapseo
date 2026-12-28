import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { readIntent } from "./intent";
import { cleanSubject, questionsRequest, readQuestions, storedReading, type QuestionsReading } from "./read";

const bodyOf = (items: unknown[]) => ({ status_code: 20000, tasks: [{ status_code: 20000, result: [{ items }] }] });

const ASKED = {
  type: "people_also_ask",
  items: [
    { type: "people_also_ask_element", title: "What removes stains from a couch?", expanded_element: [{ type: "people_also_ask_expanded_element", description: "Warm water and mild soap.", url: "https://www.clean.example/couch", domain: "www.clean.example", title: "Clean a couch" }] },
    { type: "people_also_ask_element", title: "what removes stains from a couch", expanded_element: null },
    {
      type: "people_also_ask_element",
      title: "How much does couch cleaning cost?",
      expanded_element: [{ type: "people_also_ask_ai_overview_expanded_element", items: [{ type: "ai_overview_element", text: "About $100.", references: [{ url: "https://prices.example/couch", domain: "prices.example", title: "Prices" }] }] }],
    },
  ],
};
const PAGE = [
  { type: "ai_overview", markdown: "Use **mild soap**.", references: [{ url: "https://clean.example/couch", domain: "clean.example", title: "Clean" }] },
  ASKED,
  { type: "organic", title: "How to clean a couch", domain: "clean.example", url: "https://clean.example/couch" },
  { type: "organic", title: "Unsafe address", domain: "odd.example", url: "javascript:alert(1)" },
  { type: "related_searches", items: ["Clean a couch", "couch cleaner machine", null] },
  { type: "people_also_search", items: ["couch cleaner machine", "couch shampoo"] },
];

describe("questions: what is asked of Google", () => {
  it("cleans the subject, and drops the search operators that cost five times more", () => {
    assert.equal(cleanSubject("  how  to clean\na couch "), "how to clean a couch");
    assert.equal(cleanSubject("site:rival.example cake"), "rival.example cake");
    assert.equal(cleanSubject("cake -inurl:shop intitle:vegan"), "cake shop vegan");
    assert.equal(cleanSubject("video: cake"), "video: cake");
    assert.equal(cleanSubject("a"), null);
    assert.equal(cleanSubject("!!"), null);
    assert.equal(cleanSubject(3), null);
    assert.equal(cleanSubject("c".repeat(500))!.length, 120);
  });

  it("opens the questions and waits for the AI answer, in the country and its language", () => {
    const { endpoint, corpo } = questionsRequest("100% cotton + wool", "MX");
    assert.equal(endpoint, "serp/google/organic/live/advanced");
    assert.deepEqual(corpo, [{ keyword: "100%25 cotton %2B wool", location_code: 2484, language_code: "es", device: "desktop", depth: 10, people_also_ask_click_depth: 2, load_async_ai_overview: true }]);
  });
});

describe("questions: what Google shows", () => {
  it("reads each question once, with its answer and the page it comes from", () => {
    const { questions } = readQuestions(bodyOf(PAGE), "clean a couch")!;
    assert.deepEqual(questions, [
      { text: "What removes stains from a couch?", answer: "Warm water and mild soap.", source: { domain: "clean.example", url: "https://www.clean.example/couch", title: "Clean a couch" } },
      { text: "How much does couch cleaning cost?", answer: "About $100.", source: { domain: "prices.example", url: "https://prices.example/couch", title: "Prices" } },
    ]);
  });

  it("reads the related searches without the subject itself, the AI answer and the first pages", () => {
    const reading = readQuestions(bodyOf(PAGE), "clean a couch")!;
    assert.deepEqual(reading.searches, ["couch cleaner machine", "couch shampoo"]);
    assert.equal(reading.answer?.text, "Use **mild soap**.");
    assert.deepEqual(reading.answer?.sources.map(({ domain }) => domain), ["clean.example"]);
    assert.deepEqual(reading.pages.map(({ url }) => url), ["https://clean.example/couch", null]);
  });

  it("finds nothing to deliver in a page without questions and related searches, or in a broken answer", () => {
    assert.equal(readQuestions(bodyOf([PAGE[2]]), "couch"), null);
    assert.equal(readQuestions({ tasks: [{ result: null }] }, "couch"), null);
    assert.equal(readQuestions(null, "couch"), null);
  });

  it("reads back what it stored and refuses another shape", () => {
    const reading = readQuestions(bodyOf(PAGE), "couch")!;
    assert.deepEqual(storedReading(JSON.parse(JSON.stringify(reading))), reading);
    assert.equal(storedReading({ questions: "many" }), null);
    assert.equal(storedReading(null), null);
  });
});

describe("questions: what people want", () => {
  const plain: QuestionsReading = { questions: [], searches: ["x"], answer: null, pages: [], boxes: { ads: 0, products: 0, places: 0, direct: 0, videos: 0, forums: 0 } };
  const intentOf = (subject: string, change: Partial<QuestionsReading> = {}) => readIntent(subject, { ...plain, ...change }).intent;
  const boxes = (change: Partial<QuestionsReading["boxes"]>) => ({ boxes: { ...plain.boxes, ...change } });

  it("follows the words of the search first", () => {
    assert.equal(intentOf("how to clean a couch", boxes({ ads: 3 })), "learn");
    assert.equal(intentOf("melhor tênis para corrida"), "compare");
    assert.equal(intentOf("comprar sofá"), "buy");
  });

  it("follows what Google shows when the words say nothing", () => {
    assert.equal(intentOf("couch", boxes({ products: 1, ads: 2 })), "buy");
    assert.equal(intentOf("dentist", boxes({ places: 1 })), "visit");
    assert.equal(intentOf("photosynthesis", { ...boxes({ direct: 1 }), questions: [{ text: "Why?", answer: null, source: null }] }), "learn");
  });

  it("needs three titles that agree, and says mixed when nothing wins", () => {
    const titled = (titles: string[]) => ({ pages: titles.map((title) => ({ domain: "a.example", url: null, title })) });
    assert.equal(intentOf("running shoes", titled(["Best shoes", "Best running shoes of the year", "Which shoe is for you"])), "compare");
    assert.equal(intentOf("running shoes", titled(["Best shoes", "Shoes"])), "mixed");
    assert.equal(intentOf("couch", boxes({ products: 1, places: 1 })), "mixed");
  });

  it("gives only the reasons that point to the winner", () => {
    assert.deepEqual(readIntent("dentist", { ...plain, ...boxes({ places: 1, ads: 2 }) }), { intent: "visit", reasons: [{ kind: "places", intent: "visit", count: 1 }] });
  });
});
