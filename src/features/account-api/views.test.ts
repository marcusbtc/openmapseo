import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { z } from "zod";

import { aggregateCategories, analyzePosts, analyzeReviews, readHotel } from "@/features/engines/analyses";

import { analysisResult, analysisResultView, auditFields, auditView } from "./analysis-views";
import { portugueseCodes, portugueseInAnswer } from "./english-check";
import { failure } from "./failures";
import { mergeOffer } from "./offer-merge";
import { movementItemName, movementTypeName } from "./price-names";
import { MONTHLY_PLANS, PAYG_ITEM } from "@/features/billing/offer";
import { APPROVED_PACKS } from "@/features/gbp/prices";

const noFreeText = () => false;

function assertEnglish(answer: unknown, label: string) {
  assert.deepEqual(portugueseInAnswer(answer), [], label);
  assert.deepEqual(portugueseCodes(answer, noFreeText), [], label);
}

function assertFits(schema: z.ZodType, answer: unknown, label: string) {
  const parsed = schema.safeParse(answer);
  assert.ok(parsed.success, `${label}: ${parsed.success ? "" : JSON.stringify(parsed.error.issues[0])}`);
  assert.deepEqual(parsed.data, JSON.parse(JSON.stringify(answer)), label);
}

describe("analysis results at the API boundary", () => {
  const reviews = analyzeReviews({
    title: "Bakery",
    rating: { value: 4.6, votes_count: 120 },
    reviews_count: 120,
    items: [
      { rating: { value: 5 }, timestamp: "2026-11-02 10:00:00 +00:00", review_text: "great bread great coffee", owner_answer: "thanks", owner_timestamp: "2026-11-04 10:00:00 +00:00", local_guide: true, images: ["a"] },
      { rating: { value: 3 }, timestamp: "2026-10-02 10:00:00 +00:00", review_text: "bread was cold" },
    ],
  });
  const posts = analyzePosts(
    { items: [{ type: "google_business_post", author: "Bakery", timestamp: "2026-11-02 10:00:00 +00:00", post_text: "New bread", links: [{ title: "Order", url: "https://example.com/order" }], images_url: "https://example.com/a.jpg", url: "https://example.com/p" }] },
    new Date("2026-12-01T00:00:00Z"),
  );
  const hotel = readHotel({ title: "Hotel", stars: 4, reviews: { value: 4.2, votes_count: 300, rating_distribution: { "5": 60, "4": 20 }, mentions: [{ title: "Breakfast", positive_count: 10, negative_count: 2, total_count: 12 }], other_sites_reviews: [{ title: "Booking", rating: { value: 8.44, votes_count: 90 } }] } });
  const categories = aggregateCategories(
    [{ type: "maps_search", title: "Rival", category: "Bakery", additional_categories: ["Cafe"], rating: { value: 4.4 }, rank_absolute: 1, cid: "2" }],
    { nome: "Bakery", principal: "Bakery", extras: ["Deli"], cid: "1" },
    "bakery",
  );

  it("renames every key of the four analysis kinds to English and fits the declared output", () => {
    for (const [engine, raw] of [["avaliacoes", reviews], ["postagens", posts], ["hotel", hotel], ["categorias-palavra", categories], ["categorias-perfil", categories]] as const) {
      const view = analysisResultView(engine, JSON.parse(JSON.stringify(raw)));
      assertEnglish(view, engine);
      assertFits(analysisResult, view, engine);
    }
  });

  it("keeps the numbers of a review analysis under the new names", () => {
    const view = analysisResultView("avaliacoes", reviews) as Record<string, unknown>;
    assert.equal(view.name, "Bakery");
    assert.equal(view.rating, 4.6);
    assert.equal(view.collected, 2);
    assert.deepEqual(view.byStars, { "1": 0, "2": 0, "3": 1, "4": 0, "5": 1 });
    assert.equal(view.answered, 1);
    assert.equal(view.medianReplyDays, 2);
    assert.equal(view.withPhotos, 1);
    assert.deepEqual(view.terms, [{ term: "bread", count: 2 }]);
  });

  it("keeps the numbers of a post analysis and turns the no-post marker into null", () => {
    const view = analysisResultView("postagens", posts) as Record<string, unknown>;
    assert.equal(view.daysSinceLastPost, 28);
    assert.deepEqual(view.buttons, [{ label: "Order", count: 1 }]);
    assert.deepEqual(view.latest, [{ date: "2026-11-02", text: "New bread", button: "Order", buttonUrl: "https://example.com/order", imageUrl: "https://example.com/a.jpg", link: "https://example.com/p" }]);
    const empty = analysisResultView("postagens", analyzePosts({ items: [] }, new Date())) as Record<string, unknown>;
    assert.equal(empty.daysSinceLastPost, null);
  });

  it("keeps category counts and the missing categories", () => {
    const view = analysisResultView("categorias-perfil", categories) as Record<string, unknown>;
    assert.deepEqual(view.profile, { name: "Bakery", primaryCategory: "Bakery", additionalCategories: ["Deli"], cid: "1" });
    assert.deepEqual(view.missingCategories, ["Cafe"]);
    assert.deepEqual(view.competitors, [{ rank: 1, name: "Rival", category: "Bakery", rating: 4.4 }]);
  });

  it("answers null for an analysis with no stored result", () => {
    assert.equal(analysisResultView("hotel", null), null);
  });
});

describe("site audit at the API boundary", () => {
  it("turns internal codes into English ones", () => {
    const view = auditView({
      site: "https://example.com/",
      score: 70,
      checks: [
        { id: "nap", state: "ok", detail: "napOk" },
        { id: "schema", state: "parcial", detail: "schemaIncomplete", values: { type: "Bakery" } },
        { id: "map", state: "falta", detail: "mapMissing" },
        { id: "speed", state: "sem_dados", detail: "speedNoData" },
      ],
      pages: [{ url: "https://example.com/a", problems: ["sem_h1", "sem_titulo", "sem_descricao", "sem_viewport", "sem_https", "lenta", "quebrada", "noindex"] }],
      speed: { source: "tempo", ms: 900 },
      indexed: null,
      toFix: 10,
    });
    assert.deepEqual(view.checks.map((check) => `${check.state}:${check.code}`), ["ok:nap_ok", "partial:schema_incomplete", "missing:map_missing", "no_data:speed_no_data"]);
    assert.deepEqual(view.pages[0]?.problems, ["missing_h1", "missing_title", "missing_description", "missing_viewport", "no_https", "slow", "broken", "noindex"]);
    assert.deepEqual(view.speed, { source: "load_time", ms: 900 });
    assertEnglish(view, "audit");
    assertFits(z.object(auditFields), view, "audit");
    assert.deepEqual(auditView({ site: "s", score: 1, checks: [], pages: [], speed: { source: "psi", score: 90, lcpMs: 1200 }, indexed: 4, toFix: 0 }).speed, { source: "pagespeed", score: 90, lcpMs: 1200 });
  });
});

describe("credit movements at the API boundary", () => {
  it("names types and items in English", () => {
    assert.equal(movementTypeName("gasto"), "spend");
    assert.equal(movementTypeName("reembolso"), "refund");
    assert.equal(movementTypeName("recarga"), "top_up");
    assert.equal(movementTypeName("ajuste"), "adjustment");
    assert.equal(movementTypeName("something_new"), "other");
    assert.equal(movementItemName("gasto", "saude"), "health");
    assert.equal(movementItemName("gasto", "gradePonto"), "gridPoint");
    assert.equal(movementItemName("reembolso", "visaoIaBusca"), "aiOverviewCheck");
    assert.equal(movementItemName("gasto", "motor:avaliacoes"), "reviewsAnalysis");
    assert.equal(movementItemName("gasto", "motor:categorias-perfil"), "categoriesAnalysis");
    assert.equal(movementItemName("recarga", APPROVED_PACKS[0].id), APPROVED_PACKS[0].id);
    assert.equal(movementItemName("recarga", MONTHLY_PLANS[0].id), MONTHLY_PLANS[0].id);
    assert.equal(movementItemName("recarga", PAYG_ITEM), PAYG_ITEM);
    assert.equal(movementItemName("recarga", "pacote_antigo"), "creditPack");
    assert.equal(movementItemName("ajuste", "cortesia do suporte"), "adjustment");
    assert.equal(movementItemName("gasto", "algo_interno"), "other");
  });
});

describe("save_product and save_service with an id", () => {
  const current = { name: "Whitening", description: "One session", price: "$40" };

  it("changes only the fields sent", () => {
    assert.deepEqual(mergeOffer(current, { name: "Whitening plus" }), { name: "Whitening plus", description: "One session", price: "$40" });
    assert.deepEqual(mergeOffer(current, { price: "$45" }), { name: "Whitening", description: "One session", price: "$45" });
    assert.deepEqual(mergeOffer(current, { id: "abc", name: undefined, description: "Two sessions" } as never), { name: "Whitening", description: "Two sessions", price: "$40" });
  });

  it("clears a field only when an empty string is sent", () => {
    assert.deepEqual(mergeOffer(current, { description: "" }), { name: "Whitening", description: "", price: "$40" });
  });

  it("refuses a change with no field and an add with no name", () => {
    assert.equal(mergeOffer(current, {}), null);
    assert.equal(mergeOffer(null, { description: "x" }), null);
    assert.deepEqual(mergeOffer(null, { name: "New" }), { name: "New", description: "", price: "" });
  });
});

describe("rate limit answers", () => {
  it("carry how long to wait", () => {
    assert.equal(failure({ ok: false, codigo: "espera" }).retryAfterSeconds, 120);
    assert.equal(failure({ ok: false, codigo: "g_limite" }).retryAfterSeconds, 60);
    const daily = failure({ ok: false, codigo: "kw_limite" }).retryAfterSeconds;
    assert.ok(daily !== null && daily >= 1 && daily <= 86_400);
    assert.equal(failure({ ok: false, codigo: "nao_achou" }).retryAfterSeconds, null);
  });
});
