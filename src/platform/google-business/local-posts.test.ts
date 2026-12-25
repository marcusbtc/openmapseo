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

type Request = { metodo: string; url: string; corpo: unknown; auth: string | null };

function fakeGoogleClient(routes: Record<string, { status?: number; corpo: unknown }>) {
  const requests: Request[] = [];
  const f = async (url: string, init: RequestInit) => {
    const metodo = init.method ?? "GET";
    const headers = init.headers as Record<string, string>;
    requests.push({ metodo, url, corpo: init.body ? JSON.parse(String(init.body)) : null, auth: headers.Authorization ?? null });
    const key = `${metodo} ${url}`;
    const r = routes[key];
    if (!r) throw new Error(`rota não esperada: ${key}`);
    return new Response(JSON.stringify(r.corpo), { status: r.status ?? 200 });
  };
  return { f, requests };
}

const client = (f: ReturnType<typeof fakeGoogleClient>["f"]) => localPostsClient({ token: TOKEN, local: LOCAL, idioma: "pt-BR", fetch: f });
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
    const ida = canonicalHostRedirect(internal, "0.0.0.0:8080", base);
    assert.equal(ida, "https://app.openmapseo.example/api/app/connect/google-empresa?oauth_base=1");
    assert.equal(canonicalHostRedirect("http://0.0.0.0:8080/api/app/connect/google-empresa?oauth_base=1", "0.0.0.0:8080", base), null);
    assert.equal(canonicalHostRedirect("https://outro.example.com/api/app/connect/youtube", "outro.example.com", base), "https://app.openmapseo.example/api/app/connect/youtube?oauth_base=1");
  });
});

describe("post draft", () => {
  it("normalizes text, button and image", () => {
    assert.deepEqual(readDraft({ texto: "  Oi\r\nmundo ", cta: "BOOK", ctaUrl: "https://example.com/r", imagem: "https://example.com/i.jpg" }), {
      ok: true,
      rascunho: { texto: "Oi\nmundo", cta: "BOOK", ctaUrl: "https://example.com/r", imagem: "https://example.com/i.jpg" },
    });
    assert.deepEqual(readDraft({ texto: "x", cta: "CALL", ctaUrl: "https://example.com" }), { ok: true, rascunho: { texto: "x", cta: "CALL", ctaUrl: null, imagem: null } });
    assert.deepEqual(readDraft({ texto: "x", cta: "none" }), { ok: true, rascunho: { texto: "x", cta: null, ctaUrl: null, imagem: null } });
  });
  it("rejects what Google would reject", () => {
    const error = (e: unknown) => (readDraft(e) as { erro?: string }).erro;
    assert.equal(error({ texto: "   " }), "texto_vazio");
    assert.equal(error({ texto: "a".repeat(1501) }), "texto_longo");
    assert.equal(error({ texto: "x", cta: "GET_OFFER" }), "cta_invalido");
    assert.equal(error({ texto: "x", cta: "LEARN_MORE", ctaUrl: "http://example.com" }), "cta_url");
    assert.equal(error({ texto: "x", cta: "LEARN_MORE" }), "cta_url");
    assert.equal(error({ texto: "x", imagem: "javascript:alert(1)" }), "imagem_url");
    assert.equal(readDraft({ texto: "a".repeat(1500) }).ok, true);
  });
});

describe("official localPosts API (fake fetch)", () => {
  it("lists the posts with photo, button, state and which are editable", async () => {
    const g = fakeGoogleClient({ [`GET ${POSTS}?pageSize=20`]: { corpo: LIST } });
    const list = await client(g.f).list();
    assert.equal(g.requests.length, 1);
    assert.equal(g.requests[0].auth, `Bearer ${TOKEN}`);
    assert.equal(list.length, 3);
    assert.deepEqual(
      list.map((p) => [p.cta, p.ctaUrl, p.imagem, p.estado, p.editavel]),
      [
        ["LEARN_MORE", "https://example.com/saiba-mais", "https://example.com/google/foto-1.jpg", "LIVE", true],
        ["CALL", null, null, "PROCESSING", true],
        [null, null, null, "LIVE", false],
      ],
    );
  });

  it("creates STANDARD with text, button and photo by sourceUrl", async () => {
    const created = { ...LIST.localPosts[0], name: `${LOCAL}/localPosts/novo1` };
    const g = fakeGoogleClient({ [`POST ${POSTS}`]: { corpo: created } });
    const r: Draft = { texto: "Nova", cta: "ORDER", ctaUrl: "https://example.com/pedir", imagem: "https://example.com/nova.jpg" };
    const p = await client(g.f).criar(r);
    assert.equal(p.name, `${LOCAL}/localPosts/novo1`);
    assert.deepEqual(g.requests[0].corpo, {
      languageCode: "pt-BR",
      topicType: "STANDARD",
      summary: "Nova",
      callToAction: { actionType: "ORDER", url: "https://example.com/pedir" },
      media: [{ mediaFormat: "PHOTO", sourceUrl: "https://example.com/nova.jpg" }],
    });
  });

  it("edits only what changed: an equal photo stays out of the mask", async () => {
    const current = LIST.localPosts[0];
    const g = fakeGoogleClient({ [`GET ${P1}`]: { corpo: current }, [`PATCH ${P1}?updateMask=summary`]: { corpo: { ...current, summary: "Texto novo" } } });
    const before = readLocalPost(current)!;
    const p = await client(g.f).editar(current.name, { ...before, texto: "Texto novo" });
    assert.equal(p.texto, "Texto novo");
    assert.deepEqual(
      g.requests.map((x) => `${x.metodo} ${x.url}`),
      [`GET ${P1}`, `PATCH ${P1}?updateMask=summary`],
    );
    assert.deepEqual(g.requests[1].corpo, { summary: "Texto novo" });
  });

  it("swapping the photo and removing the button: mask with media and callToAction, button out of the body", async () => {
    const current = LIST.localPosts[0];
    const url = `${P1}?updateMask=callToAction,media`;
    const g = fakeGoogleClient({ [`GET ${P1}`]: { corpo: current }, [`PATCH ${url}`]: { corpo: current } });
    await client(g.f).editar(current.name, { texto: current.summary, cta: null, ctaUrl: null, imagem: "https://example.com/outra.jpg" });
    assert.deepEqual(g.requests[1].corpo, { media: [{ mediaFormat: "PHOTO", sourceUrl: "https://example.com/outra.jpg" }] });
  });

  it("nothing changed, an event or another profile's post: no PATCH", async () => {
    const current = LIST.localPosts[0];
    const g = fakeGoogleClient({ [`GET ${P1}`]: { corpo: current }, [`GET ${V4}/${LOCAL}/localPosts/aaa3`]: { corpo: LIST.localPosts[2] } });
    await assert.rejects(client(g.f).editar(current.name, readLocalPost(current)!), { codigo: "nada_mudou" });
    await assert.rejects(client(g.f).editar(`${LOCAL}/localPosts/aaa3`, { texto: "x", cta: null, ctaUrl: null, imagem: null }), { codigo: "nao_editavel" });
    await assert.rejects(client(g.f).editar("accounts/9/locations/9/localPosts/zz", { texto: "x", cta: null, ctaUrl: null, imagem: null }), { codigo: "nao_encontrado" });
    assert.equal(g.requests.filter((p) => p.metodo === "PATCH").length, 0);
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
      const g = fakeGoogleClient({ [`GET ${POSTS}?pageSize=20`]: { status, corpo: body } });
      const e = await client(g.f).list().catch((x: unknown) => x as Error & { codigo: string; detalhe: string | null });
      assert.equal((e as { codigo: string }).codigo, code);
      assert.equal(JSON.stringify(e).includes(TOKEN) || String((e as Error).message).includes(TOKEN), false);
    }
  });

  it("every request goes to the official v4 API, never to an internal endpoint", async () => {
    const g = fakeGoogleClient({ [`GET ${POSTS}?pageSize=20`]: { corpo: LIST } });
    await client(g.f).list();
    for (const p of g.requests) assert.ok(p.url.startsWith("https://mybusiness.googleapis.com/v4/accounts/"), p.url);
  });
});

describe("preview and confirmation before publishing", () => {
  const input = { texto: "Promoção da semana", cta: "LEARN_MORE", ctaUrl: "https://example.com/p", imagem: "" };
  const created = { ...LIST.localPosts[0], name: `${LOCAL}/localPosts/novo2`, summary: input.texto };

  function use(f: ReturnType<typeof fakeGoogleClient>["f"]) {
    return (fn: (c: LocalPostsClient) => Promise<GooglePost>) => fn(client(f));
  }

  it("without confirmation, with a wrong signature or text changed after the preview: Google is not even called", async () => {
    const g = fakeGoogleClient({});
    const preview = preparePreview(SECRET, "conta-1", "novo", input);
    assert.equal(preview.ok, true);
    const signature = preview.ok ? preview.assinatura : "";
    const base = { segredo: SECRET, accountId: "conta-1", alvo: "novo", use: use(g.f) };
    assert.deepEqual(await publishConfirmed({ ...base, input, assinatura: signature, confirmed: false }), { ok: false, erro: "confirmar" });
    assert.deepEqual(await publishConfirmed({ ...base, input, assinatura: "forjada", confirmed: true }), { ok: false, erro: "confirmar" });
    assert.deepEqual(await publishConfirmed({ ...base, input: { ...input, texto: "Outro texto" }, assinatura: signature, confirmed: true }), { ok: false, erro: "confirmar" });
    assert.deepEqual(await publishConfirmed({ ...base, accountId: "conta-2", input, assinatura: signature, confirmed: true }), { ok: false, erro: "confirmar" });
    assert.equal(g.requests.length, 0);
  });

  it("a confirmed preview publishes once", async () => {
    const g = fakeGoogleClient({ [`POST ${POSTS}`]: { corpo: created } });
    const preview = preparePreview(SECRET, "conta-1", "novo", input);
    assert.ok(preview.ok);
    const r = await publishConfirmed({ segredo: SECRET, accountId: "conta-1", alvo: "novo", input: preview.rascunho, assinatura: preview.assinatura, confirmed: true, use: use(g.f) });
    assert.equal(r.ok, true);
    assert.equal(g.requests.length, 1);
    assert.equal(g.requests[0].metodo, "POST");
  });

  it("a preview made for one business does not publish to another", async () => {
    const g = fakeGoogleClient({ [`POST ${POSTS}`]: { corpo: created } });
    const preview = preparePreview(SECRET, "conta-1", "novo", input, LOCAL);
    assert.ok(preview.ok);
    const base = { segredo: SECRET, accountId: "conta-1", alvo: "novo", input: preview.rascunho, assinatura: preview.assinatura, confirmed: true, use: use(g.f) };
    assert.deepEqual(await publishConfirmed({ ...base, location: "accounts/111/locations/333" }), { ok: false, erro: "confirmar" });
    assert.deepEqual(await publishConfirmed({ ...base, location: null }), { ok: false, erro: "confirmar" });
    assert.equal(g.requests.length, 0);
    assert.equal((await publishConfirmed({ ...base, location: LOCAL })).ok, true);
  });

  it("the preview does not accept an odd target", () => {
    assert.deepEqual(preparePreview(SECRET, "conta-1", "../../v1/accounts", input), { ok: false, erro: "nao_encontrado" });
  });
});
