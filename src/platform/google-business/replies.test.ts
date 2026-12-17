import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { LocalPostsError, V4 } from "./local-posts-api";
import { reviewsClient, isGoogleReview, readReviewItem, RESPONSE_MAX_BYTES } from "./replies-api";

const LOCAL = "accounts/111/locations/222";
const TOKEN = "ya29.token-de-teste-nao-real";
const R1 = `${LOCAL}/reviews/r1`;

type Request = { metodo: string; url: string; corpo: unknown; auth: string | null };

function fakeGoogleClient(routes: Record<string, { status?: number; corpo: unknown }>) {
  const requests: Request[] = [];
  const f = async (url: string, init: RequestInit) => {
    const metodo = init.method ?? "GET";
    const headers = init.headers as Record<string, string>;
    requests.push({ metodo, url, corpo: init.body ? JSON.parse(String(init.body)) : null, auth: headers.Authorization ?? null });
    const r = routes[`${metodo} ${url}`];
    if (!r) throw new Error(`rota não esperada: ${metodo} ${url}`);
    return new Response(JSON.stringify(r.corpo), { status: r.status ?? 200 });
  };
  return { f, requests };
}

const review = (id: string, extra: Record<string, unknown> = {}) => ({
  name: `${LOCAL}/reviews/${id}`,
  reviewId: id,
  reviewer: { displayName: `Pessoa ${id}` },
  starRating: "FOUR",
  comment: "Bom.",
  createTime: "2026-12-01T10:00:00Z",
  updateTime: "2026-12-01T10:00:00Z",
  ...extra,
});

const LIST = (token?: string) =>
  `GET ${V4}/${LOCAL}/reviews?pageSize=50&orderBy=updateTime+desc${token ? `&pageToken=${token}` : ""}`;

describe("Google reviews", () => {
  it("reads the v4 Review in the screen format", () => {
    assert.deepEqual(readReviewItem(review("r1", { reviewReply: { comment: " Obrigado! " } })), {
      id: R1,
      autor: "Pessoa r1",
      estrelas: 4,
      texto: "Bom.",
      criadaEm: "2026-12-01T10:00:00Z",
      respostaGoogle: "Obrigado!",
    });
    assert.equal(readReviewItem(review("r2", { comment: undefined }))?.texto, "");
    assert.equal(readReviewItem(review("r3", { starRating: "STAR_RATING_UNSPECIFIED" })), null);
    assert.equal(readReviewItem({ ...review("r4"), name: "accounts/1/reviews/x" }), null);
  });

  it("follows the pages and stops at the end", async () => {
    const { f, requests } = fakeGoogleClient({
      [LIST()]: { corpo: { reviews: [review("a"), review("b")], nextPageToken: "p2" } },
      [LIST("p2")]: { corpo: { reviews: [review("c")] } },
    });
    const list = await reviewsClient({ token: TOKEN, local: LOCAL, fetch: f }).list();
    assert.deepEqual(
      list.map((a) => a.id),
      ["a", "b", "c"].map((x) => `${LOCAL}/reviews/${x}`),
    );
    assert.equal(requests.length, 2);
    assert.equal(requests[0]!.auth, `Bearer ${TOKEN}`);
  });

  it("publishes the reply with PUT …/reply and returns the stored text", async () => {
    const { f, requests } = fakeGoogleClient({ [`PUT ${V4}/${R1}/reply`]: { corpo: { comment: "Olá, Ana. Obrigado.", updateTime: "2026-12-13T00:00:00Z" } } });
    const c = reviewsClient({ token: TOKEN, local: LOCAL, fetch: f });
    assert.equal(await c.reply(R1, "  Olá, Ana. Obrigado. "), "Olá, Ana. Obrigado.");
    assert.deepEqual(requests.map((p) => [p.metodo, p.corpo]), [["PUT", { comment: "Olá, Ana. Obrigado." }]]);
  });

  it("does not call Google for a review from another business, a sample, an empty one or one that is too long", async () => {
    const { f, requests } = fakeGoogleClient({});
    const c = reviewsClient({ token: TOKEN, local: LOCAL, fetch: f });
    for (const [name, text] of [
      ["accounts/111/locations/999/reviews/r1", "oi"],
      ["fic-ana", "oi"],
      [R1, "   "],
      [R1, "é".repeat(RESPONSE_MAX_BYTES / 2 + 1)],
    ] as const) {
      await assert.rejects(c.reply(name, text), LocalPostsError);
    }
    assert.equal(requests.length, 0);
    assert.equal(isGoogleReview("fic-ana"), false);
    assert.equal(isGoogleReview(R1), true);
  });

  it("a Google error becomes a code, without the token", async () => {
    for (const [status, body, code] of [
      [401, {}, "token"],
      [403, { error: { status: "PERMISSION_DENIED" } }, "permissao"],
      [403, { error: { message: "has not been used in project" } }, "api_desligada"],
      [404, {}, "nao_encontrado"],
      [429, {}, "limite"],
      [400, { error: { message: "Bad reply" } }, "recusado"],
      [500, {}, "indisponivel"],
    ] as const) {
      const { f } = fakeGoogleClient({ [`PUT ${V4}/${R1}/reply`]: { status, corpo: body } });
      const e = await reviewsClient({ token: TOKEN, local: LOCAL, fetch: f })
        .reply(R1, "oi")
        .then(() => null, (x: unknown) => x);
      assert.ok(e instanceof LocalPostsError);
      assert.equal(e.codigo, code);
      assert.doesNotMatch(`${e.message} ${e.detalhe ?? ""}`, /ya29/);
    }
  });
});
