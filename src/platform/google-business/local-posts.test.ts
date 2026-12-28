import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { callbackPath, BUSINESS_PROFILE_SCOPE, canonicalHostRedirect } from "@/platform/google-connection/oauth-targets";
import { readLocalPost, readDraft, type GooglePost, type Draft } from "./local-posts";
import { localPostsClient, preparePreview, publishConfirmed, V4, type LocalPostsClient } from "./local-posts-api";

const LIST = JSON.parse(readFileSync(new URL("./fixtures/local-posts-list.json", import.meta.url), "utf8"));
const LOCAL = "accounts/111/locations/222";
const TOKEN = "ya29.token-de-teste-nao-real";
const SECRET = "segredo-de-teste";

type Request = { method: string; url: string; body: unknown; auth: string | null };

function fakeGoogleClient(routes: Record<string, { status?: number; body: unknown }>) {
  const requests: Request[] = [];
  const f = async (url: string, init: RequestInit) => {
    const method = init.method ?? "GET";
    const headers = init.headers as Record<string, string>;
    requests.push({ method, url, body: init.body ? JSON.parse(String(init.body)) : null, auth: headers.Authorization ?? null });
    const key = `${method} ${url}`;
    const r = routes[key];
    if (!r) throw new Error(`unexpected route: ${key}`);
    return new Response(JSON.stringify(r.body), { status: r.status ?? 200 });
  };
  return { f, requests };
}

const client = (f: ReturnType<typeof fakeGoogleClient>["f"]) => localPostsClient({ token: TOKEN, local: LOCAL, language: "pt-BR", fetch: f });
const POSTS = `${V4}/${LOCAL}/localPosts`;
const P1 = `${V4}/${LOCAL}/localPosts/aaa1`;

describe("Google Business OAuth", () => {
  it("exact callback and scope the Web client must have", () => {
    assert.equal(callbackPath("google-empresa"), "/api/app/connect/google-empresa/callback");
    assert.equal(BUSINESS_PROFILE_SCOPE, "https://www.googleapis.com/auth/business.manage");
  });

  it("Connect behind a proxy: at most one redirect to the official address", () => {
    const base = "https://app.openmapseo.example";
    const internal = "http://0.0.0.0:8080/api/app/connect/google-empresa";
    assert.equal(canonicalHostRedirect(internal, "app.openmapseo.example", base), null);
    const redirected = canonicalHostRedirect(internal, "0.0.0.0:8080", base);
    assert.equal(redirected, "https://app.openmapseo.example/api/app/connect/google-empresa?oauth_base=1");
    assert.equal(canonicalHostRedirect("http://0.0.0.0:8080/api/app/connect/google-empresa?oauth_base=1", "0.0.0.0:8080", base), null);
    assert.equal(canonicalHostRedirect("https://outro.example.com/api/app/connect/youtube", "outro.example.com", base), "https://app.openmapseo.example/api/app/connect/youtube?oauth_base=1");
  });
});

describe("post draft", () => {
  it("normalizes text, button and image", () => {
    assert.deepEqual(readDraft({ text: "  Oi\r\nmundo ", cta: "BOOK", ctaUrl: "https://example.com/r", image: "https://example.com/i.jpg" }), {
      ok: true,
      draft: { text: "Oi\nmundo", cta: "BOOK", ctaUrl: "https://example.com/r", image: "https://example.com/i.jpg" },
    });
    assert.deepEqual(readDraft({ text: "x", cta: "CALL", ctaUrl: "https://example.com" }), { ok: true, draft: { text: "x", cta: "CALL", ctaUrl: null, image: null } });
    assert.deepEqual(readDraft({ text: "x", cta: "none" }), { ok: true, draft: { text: "x", cta: null, ctaUrl: null, image: null } });
  });
  it("rejects what Google would reject", () => {
    const error = (e: unknown) => (readDraft(e) as { error?: string }).error;
    assert.equal(error({ text: "   " }), "texto_vazio");
    assert.equal(error({ text: "a".repeat(1501) }), "texto_longo");
    assert.equal(error({ text: "x", cta: "GET_OFFER" }), "cta_invalido");
    assert.equal(error({ text: "x", cta: "LEARN_MORE", ctaUrl: "http://example.com" }), "cta_url");
    assert.equal(error({ text: "x", cta: "LEARN_MORE" }), "cta_url");
    assert.equal(error({ text: "x", image: "javascript:alert(1)" }), "imagem_url");
    assert.equal(readDraft({ text: "a".repeat(1500) }).ok, true);
  });
});

describe("official localPosts API (fake fetch)", () => {
  it("lists the posts with photo, button, state and which are editable", async () => {
    const g = fakeGoogleClient({ [`GET ${POSTS}?pageSize=20`]: { body: LIST } });
    const list = await client(g.f).list();
    assert.equal(g.requests.length, 1);
    assert.equal(g.requests[0].auth, `Bearer ${TOKEN}`);
    assert.equal(list.length, 3);
    assert.deepEqual(
      list.map((p) => [p.cta, p.ctaUrl, p.image, p.state, p.editable]),
      [
        ["LEARN_MORE", "https://example.com/saiba-mais", "https://example.com/google/foto-1.jpg", "LIVE", true],
        ["CALL", null, null, "PROCESSING", true],
        [null, null, null, "LIVE", false],
      ],
    );
  });

  it("creates STANDARD with text, button and photo by sourceUrl", async () => {
    const created = { ...LIST.localPosts[0], name: `${LOCAL}/localPosts/novo1` };
    const g = fakeGoogleClient({ [`POST ${POSTS}`]: { body: created } });
    const r: Draft = { text: "Nova", cta: "ORDER", ctaUrl: "https://example.com/pedir", image: "https://example.com/nova.jpg" };
    const p = await client(g.f).create(r);
    assert.equal(p.name, `${LOCAL}/localPosts/novo1`);
    assert.deepEqual(g.requests[0].body, {
      languageCode: "pt-BR",
      topicType: "STANDARD",
      summary: "Nova",
      callToAction: { actionType: "ORDER", url: "https://example.com/pedir" },
      media: [{ mediaFormat: "PHOTO", sourceUrl: "https://example.com/nova.jpg" }],
    });
  });

  it("edits only what changed: an equal photo stays out of the mask", async () => {
    const current = LIST.localPosts[0];
    const g = fakeGoogleClient({ [`GET ${P1}`]: { body: current }, [`PATCH ${P1}?updateMask=summary`]: { body: { ...current, summary: "Texto novo" } } });
    const before = readLocalPost(current)!;
    const p = await client(g.f).edit(current.name, { ...before, text: "Texto novo" });
    assert.equal(p.text, "Texto novo");
    assert.deepEqual(
      g.requests.map((x) => `${x.method} ${x.url}`),
      [`GET ${P1}`, `PATCH ${P1}?updateMask=summary`],
    );
    assert.deepEqual(g.requests[1].body, { summary: "Texto novo" });
  });

  it("swapping the photo and removing the button: mask with media and callToAction, button out of the body", async () => {
    const current = LIST.localPosts[0];
    const url = `${P1}?updateMask=callToAction,media`;
    const g = fakeGoogleClient({ [`GET ${P1}`]: { body: current }, [`PATCH ${url}`]: { body: current } });
    await client(g.f).edit(current.name, { text: current.summary, cta: null, ctaUrl: null, image: "https://example.com/outra.jpg" });
    assert.deepEqual(g.requests[1].body, { media: [{ mediaFormat: "PHOTO", sourceUrl: "https://example.com/outra.jpg" }] });
  });

  it("nothing changed, an event or another profile's post: no PATCH", async () => {
    const current = LIST.localPosts[0];
    const g = fakeGoogleClient({ [`GET ${P1}`]: { body: current }, [`GET ${V4}/${LOCAL}/localPosts/aaa3`]: { body: LIST.localPosts[2] } });
    await assert.rejects(client(g.f).edit(current.name, readLocalPost(current)!), { code: "nada_mudou" });
    await assert.rejects(client(g.f).edit(`${LOCAL}/localPosts/aaa3`, { text: "x", cta: null, ctaUrl: null, image: null }), { code: "nao_editavel" });
    await assert.rejects(client(g.f).edit("accounts/9/locations/9/localPosts/zz", { text: "x", cta: null, ctaUrl: null, image: null }), { code: "nao_encontrado" });
    assert.equal(g.requests.filter((p) => p.method === "PATCH").length, 0);
  });

  it("Google errors become codes, without the token", async () => {
    const cases: Array<[number, unknown, string]> = [
      [401, { error: { status: "UNAUTHENTICATED" } }, "token"],
      [403, { error: { status: "PERMISSION_DENIED", details: [{ reason: "SERVICE_DISABLED" }] } }, "api_desligada"],
      [403, { error: { status: "PERMISSION_DENIED" } }, "permissao"],
      [429, { error: { status: "RESOURCE_EXHAUSTED" } }, "limite"],
      [400, { error: { message: "Invalid argument: media" } }, "recusado"],
      [500, null, "indisponivel"],
    ];
    for (const [status, body, code] of cases) {
      const g = fakeGoogleClient({ [`GET ${POSTS}?pageSize=20`]: { status, body } });
      const e = await client(g.f).list().catch((x: unknown) => x as Error & { code: string; detail: string | null });
      assert.equal((e as { code: string }).code, code);
      assert.equal(JSON.stringify(e).includes(TOKEN) || String((e as Error).message).includes(TOKEN), false);
    }
  });

  it("every request goes to the official v4 API, never to an internal endpoint", async () => {
    const g = fakeGoogleClient({ [`GET ${POSTS}?pageSize=20`]: { body: LIST } });
    await client(g.f).list();
    for (const p of g.requests) assert.ok(p.url.startsWith("https://mybusiness.googleapis.com/v4/accounts/"), p.url);
  });
});

describe("preview and confirmation before publishing", () => {
  const input = { text: "Promoção da semana", cta: "LEARN_MORE", ctaUrl: "https://example.com/p", image: "" };
  const created = { ...LIST.localPosts[0], name: `${LOCAL}/localPosts/novo2`, summary: input.text };

  function use(f: ReturnType<typeof fakeGoogleClient>["f"]) {
    return (fn: (c: LocalPostsClient) => Promise<GooglePost>) => fn(client(f));
  }

  it("without confirmation, with a wrong signature or text changed after the preview: Google is not even called", async () => {
    const g = fakeGoogleClient({});
    const preview = preparePreview(SECRET, "conta-1", "novo", input);
    assert.equal(preview.ok, true);
    const signature = preview.ok ? preview.signature : "";
    const base = { secret: SECRET, accountId: "conta-1", target: "novo", use: use(g.f) };
    assert.deepEqual(await publishConfirmed({ ...base, input, signature, confirmed: false }), { ok: false, error: "confirmar" });
    assert.deepEqual(await publishConfirmed({ ...base, input, signature: "forjada", confirmed: true }), { ok: false, error: "confirmar" });
    assert.deepEqual(await publishConfirmed({ ...base, input: { ...input, text: "Outro texto" }, signature, confirmed: true }), { ok: false, error: "confirmar" });
    assert.deepEqual(await publishConfirmed({ ...base, accountId: "conta-2", input, signature, confirmed: true }), { ok: false, error: "confirmar" });
    assert.equal(g.requests.length, 0);
  });

  it("a confirmed preview publishes once", async () => {
    const g = fakeGoogleClient({ [`GET ${POSTS}?pageSize=100`]: { body: LIST }, [`POST ${POSTS}`]: { body: created } });
    const preview = preparePreview(SECRET, "conta-1", "novo", input);
    assert.ok(preview.ok);
    const r = await publishConfirmed({ secret: SECRET, accountId: "conta-1", target: "novo", input: preview.draft, signature: preview.signature, confirmed: true, use: use(g.f) });
    assert.equal(r.ok, true);
    assert.deepEqual(g.requests.map((request) => request.method), ["GET", "POST"]);
  });

  it("a preview made for one business does not publish to another", async () => {
    const g = fakeGoogleClient({ [`GET ${POSTS}?pageSize=100`]: { body: {} }, [`POST ${POSTS}`]: { body: created } });
    const preview = preparePreview(SECRET, "conta-1", "novo", input, LOCAL);
    assert.ok(preview.ok);
    const base = { secret: SECRET, accountId: "conta-1", target: "novo", input: preview.draft, signature: preview.signature, confirmed: true, use: use(g.f) };
    assert.deepEqual(await publishConfirmed({ ...base, location: "accounts/111/locations/333" }), { ok: false, error: "confirmar" });
    assert.deepEqual(await publishConfirmed({ ...base, location: null }), { ok: false, error: "confirmar" });
    assert.equal(g.requests.length, 0);
    assert.equal((await publishConfirmed({ ...base, location: LOCAL })).ok, true);
  });

  describe("when the answer of Google is lost", () => {
    type Sent = { summary: string; media?: unknown[]; callToAction?: unknown };
    function listing(options: { loseAnswers?: number; listDown?: () => boolean } = {}) {
      const live: Array<Sent & { name: string; topicType: string; createTime: string }> = [];
      let lost = options.loseAnswers ?? 0;
      const f = async (_url: string, init: RequestInit) => {
        if (init.method !== "POST") return options.listDown?.() ? new Response("{}", { status: 503 }) : new Response(JSON.stringify({ localPosts: live }));
        const post = { ...(JSON.parse(String(init.body)) as Sent), name: `${LOCAL}/localPosts/p${live.length + 1}`, topicType: "STANDARD", createTime: new Date().toISOString() };
        live.unshift(post);
        if (lost-- > 0) throw new TypeError("the answer took more than 15 seconds");
        return new Response(JSON.stringify(post));
      };
      const publish = (change: object = {}, othersPosts?: ReadonlySet<string>) => {
        const wanted = { ...input, ...change };
        const preview = preparePreview(SECRET, "conta-1", "novo", wanted);
        assert.ok(preview.ok);
        return publishConfirmed({ secret: SECRET, accountId: "conta-1", target: "novo", input: wanted, signature: preview.signature, confirmed: true, othersPosts, use: (fn) => fn(client(f)) });
      };
      return { live, publish };
    }

    it("answers with the post that Google already has", async () => {
      const { live, publish } = listing({ loseAnswers: 1 });
      const done = await publish();
      assert.deepEqual([done.ok && done.post.name, live.length], [`${LOCAL}/localPosts/p1`, 1]);
    });

    it("does not post a second time when it is tried again", async () => {
      let down = false;
      const { live, publish } = listing({ loseAnswers: 1, listDown: () => down && live.length === 1 });
      down = true;
      assert.deepEqual(await publish(), { ok: false, error: "indisponivel", detail: null });
      assert.equal((await publish()).ok, false);
      down = false;
      const again = await publish();
      assert.deepEqual([again.ok && again.post.name, live.length], [`${LOCAL}/localPosts/p1`, 1]);
    });

    it("still posts another text, another button, an old text and the text of another calendar post", async () => {
      const { live, publish } = listing();
      await publish();
      await publish({ text: "Outro texto" });
      await publish({ cta: "CALL" });
      await publish({}, new Set(live.map((post) => post.name)));
      assert.equal(live.length, 4);
      for (const post of live) post.createTime = new Date(Date.now() - 2 * 3_600_000).toISOString();
      await publish();
      assert.equal(live.length, 5);
    });
  });

  it("the preview does not accept an odd target", () => {
    assert.deepEqual(preparePreview(SECRET, "conta-1", "../../v1/accounts", input), { ok: false, error: "nao_encontrado" });
  });
});
