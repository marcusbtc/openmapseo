import assert from "node:assert/strict";
import test from "node:test";

import {
  resultReviews,
  resultCompetitors,
  ENDPOINTS_PRE,
  listingFromBody,
  hoursOf,
  listingRequest,
  resultPosts,
  resultSegment,
  reviewsDepth,
  hasFaq,
  searchLanguageOf,
} from "./dataforseo";
import { charge } from "./price";
import { requestOf } from "./request";
import { paidPreAnalysis, readLivePreAnalysis, TASKS_TIMEOUT_MS, preAnalysisReference, type DepsPreReal } from "./real";
import type { Request } from "./types";

const PLACE = "ChIJN1t_tDeuEmsRUsoyG83frY4";
const KEY = "clique-0001";

function request(depth: "rapida" | "completa"): Request {
  const read = requestOf({ placeId: PLACE, profundidade: depth, esconderPendencias: false });
  if (!read.ok) throw new Error("request");
  return read.request;
}

const envelope = (status: number, result: unknown[] | null, id = "t-1") => ({
  status_code: 20000,
  tasks: [{ id, status_code: status, result }],
});

const ITEM_INFO = {
  type: "google_business_info",
  title: "Padaria Aurora",
  address: "Rua A, 10, Curitiba",
  phone: "+55 41 3333-0000",
  url: "https://padariaaurora.example/",
  domain: "padariaaurora.example",
  category: "Bakery",
  is_claimed: true,
  description: "Pão de fermentação natural.",
  place_id: PLACE,
  cid: "123",
  latitude: -25.4284,
  longitude: -49.2733,
  total_photos: 42,
  rating: { value: 4.6, votes_count: 210 },
  attributes: { available_attributes: { accessibility: ["has_wheelchair_accessible_entrance"], payments: ["pay_credit_card"] } },
  work_time: {
    work_hours: {
      timetable: {
        monday: [{ open: { hour: 7, minute: 0 }, close: { hour: 19, minute: 30 } }],
        sunday: null,
      },
    },
  },
};

const INFO = envelope(20000, [{ items: [ITEM_INFO] }], "info-1");
const REVIEWS = {
  items: [
    { timestamp: "2026-12-01 10:00:00 +00:00", rating: { value: 5 }, review_text: "Ótimo pão.", owner_answer: "Obrigado!", profile_name: "Fulano" },
    { timestamp: "2026-11-20 10:00:00 +00:00", rating: { value: 2 }, review_text: "Demorou." },
  ],
};
const UPDATES = { items: [{ type: "google_business_post", timestamp: "2026-12-05 09:00:00 +00:00", post_text: "Panetone chegou.", links: [{ title: "Order online" }] }] };
const MAPS = {
  items: [
    { type: "maps_search", rank_absolute: 1, title: "Padaria Aurora", place_id: PLACE, category: "Bakery", rating: { value: 4.6 } },
    { type: "maps_search", rank_absolute: 2, title: "Pão Quente", place_id: "outro-1", category: "Bakery", rating: { value: 4.8 } },
    { type: "maps_search", rank_absolute: 3, title: "Café Central", cid: "999", category: "Cafe", rating: null },
  ],
};

type Options = {
  balance?: number;
  credentials?: boolean;
  info?: unknown;
  queues?: number;
  reviewsFailure?: boolean;
  site?: string | null;
};

function build(op: Options = {}) {
  let clock = 0;
  const calls: string[] = [];
  const debits: string[] = [];
  let queues = { reviews: op.queues ?? 0, updates: op.queues ?? 0 };
  const deps: DepsPreReal = {
    credentials: () => op.credentials ?? true,
    saldo: async () => op.balance ?? 100,
    alreadyCharged: async (_account, reference) => debits.some((d) => d.endsWith(reference)),
    async chamar(endpoint, body) {
      calls.push(endpoint);
      if (endpoint === ENDPOINTS_PRE.info) return { ok: true, corpo: op.info ?? INFO, erro: null };
      if (endpoint === ENDPOINTS_PRE.maps) return { ok: true, corpo: envelope(20000, [MAPS]), erro: null };
      if (endpoint === ENDPOINTS_PRE.reviewsPost) {
        if (op.reviewsFailure) return { ok: false, corpo: null, erro: "HTTP 500" };
        assert.equal((body as Array<{ priority: number }>)[0].priority, 2);
        return { ok: true, corpo: envelope(20100, null, "rev-1"), erro: null };
      }
      if (endpoint === ENDPOINTS_PRE.updatesPost) return { ok: true, corpo: envelope(20100, null, "upd-1"), erro: null };
      if (endpoint.startsWith(ENDPOINTS_PRE.reviewsGet)) {
        assert.equal(body, undefined);
        if (queues.reviews-- > 0) return { ok: true, corpo: envelope(40602, null, "rev-1"), erro: null };
        return { ok: true, corpo: envelope(20000, [REVIEWS], "rev-1"), erro: null };
      }
      if (endpoint.startsWith(ENDPOINTS_PRE.updatesGet)) {
        if (queues.updates-- > 0) return { ok: true, corpo: envelope(40602, null, "upd-1"), erro: null };
        return { ok: true, corpo: envelope(20000, [UPDATES], "upd-1"), erro: null };
      }
      throw new Error(`endpoint inesperado ${endpoint}`);
    },
    readSite: async () => (op.site === undefined ? '<a href="/faq">FAQ</a>' : op.site),
    agora: () => clock,
    wait: async (ms) => {
      clock += ms;
    },
    async debitar(_account, p, reference) {
      debits.push(`${p.profundidade}:${reference}`);
      return { ok: true, charged: p.profundidade === "rapida" ? 2 : 5 };
    },
  };
  return { deps, calls, debits, queues: () => queues, reset: () => (queues = { reviews: 0, updates: 0 }) };
}

test("the quick one reads only the listing and the site, and charges after reading", async () => {
  const m = build();
  const r = await readLivePreAnalysis({ accountId: "c1", pedido: request("rapida"), chave: KEY, language: "en" }, m.deps);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.deepEqual(m.calls, [ENDPOINTS_PRE.info]);
  assert.deepEqual(m.debits, [`rapida:${preAnalysisReference(request("rapida"), KEY)}`]);
  assert.equal(r.charged, 2);
  assert.equal(r.readings.listing.nome, "Padaria Aurora");
  assert.equal(r.readings.listing.faqNoSite, true);
  assert.equal(r.readings.posts, null);
  assert.equal(r.readings.avaliacoes, null);
  assert.equal(r.readings.concorrentes, null);
});

test("the full one waits for the queued tasks and brings reviews, posts and competitors without the profile itself", async () => {
  const m = build({ queues: 2 });
  const r = await readLivePreAnalysis({ accountId: "c1", pedido: request("completa"), chave: KEY, language: "en" }, m.deps);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.charged, 5);
  assert.deepEqual(m.debits, [`completa:${preAnalysisReference(request("completa"), KEY)}`]);
  assert.equal(r.readings.avaliacoes?.length, 2);
  assert.equal(r.readings.avaliacoes?.[1].respondida, false);
  assert.equal(r.readings.posts?.[0].texto, "Panetone chegou.");
  assert.deepEqual(
    r.readings.concorrentes?.map((c) => c.nome),
    ["Pão Quente", "Café Central"],
  );
  assert.equal(m.calls.filter((c) => c.startsWith(ENDPOINTS_PRE.reviewsGet)).length, 3);
});

test("without credentials or balance, stops before querying", async () => {
  const without = build({ credentials: false });
  assert.deepEqual(await readLivePreAnalysis({ accountId: "c1", pedido: request("rapida"), chave: KEY, language: "en" }, without.deps), { ok: false, codigo: "sem_acesso" });
  const poor = build({ balance: 4 });
  assert.deepEqual(await readLivePreAnalysis({ accountId: "c1", pedido: request("completa"), chave: KEY, language: "en" }, poor.deps), {
    ok: false,
    codigo: "saldo",
    balance: 4,
    price: 5,
  });
  assert.deepEqual([...without.calls, ...poor.calls], []);
});

test("an invalid key does not query", async () => {
  const m = build();
  assert.deepEqual(await readLivePreAnalysis({ accountId: "c1", pedido: request("rapida"), chave: "x", language: "en" }, m.deps), { ok: false, codigo: "invalido" });
  assert.deepEqual(m.calls, []);
});

test("profile not found, from another place id or API down: nothing is charged", async () => {
  for (const [info, code] of [
    [{ status_code: 20000, tasks: [{ id: "i", status_code: 40102, result: null }] }, "nao_achou"],
    [envelope(20000, [{ items: [] }]), "nao_achou"],
    [envelope(20000, [{ items: [{ ...ITEM_INFO, place_id: "OutroPlaceId123" }] }]), "nao_achou"],
    [{ status_code: 40100, tasks: [] }, "api"],
  ] as const) {
    const m = build({ info });
    const r = await readLivePreAnalysis({ accountId: "c1", pedido: request("rapida"), chave: KEY, language: "en" }, m.deps);
    assert.deepEqual(r, { ok: false, codigo: code });
    assert.deepEqual(m.debits, []);
  }
});

test("a task that does not leave the queue in time becomes 'took too long' and does not charge", async () => {
  const m = build({ queues: Math.ceil(TASKS_TIMEOUT_MS / 1000) });
  const r = await readLivePreAnalysis({ accountId: "c1", pedido: request("completa"), chave: KEY, language: "en" }, m.deps);
  assert.deepEqual(r, { ok: false, codigo: "demorou" });
  assert.deepEqual(m.debits, []);
});

test("one failing task stops the others and does not charge", async () => {
  const m = build({ reviewsFailure: true, queues: 100 });
  const r = await readLivePreAnalysis({ accountId: "c1", pedido: request("completa"), chave: KEY, language: "en" }, m.deps);
  assert.deepEqual(r, { ok: false, codigo: "api" });
  assert.deepEqual(m.debits, []);
  assert.ok(m.calls.filter((c) => c.startsWith(ENDPOINTS_PRE.updatesGet)).length <= 2);
});

test("a site that is down only leaves the FAQ open", async () => {
  const m = build({ site: null });
  m.deps.readSite = async () => {
    throw new Error("rede");
  };
  const r = await readLivePreAnalysis({ accountId: "c1", pedido: request("rapida"), chave: KEY, language: "en" }, m.deps);
  assert.equal(r.ok, true);
  if (r.ok) assert.equal(r.readings.listing.faqNoSite, false);
});

test("a debit rejected at charge time comes back as balance", async () => {
  const m = build();
  m.deps.debitar = async () => ({ ok: false, balance: 1 });
  assert.deepEqual(await readLivePreAnalysis({ accountId: "c1", pedido: request("rapida"), chave: KEY, language: "en" }, m.deps), {
    ok: false,
    codigo: "saldo",
    balance: 1,
    price: 2,
  });
});

test("the listing comes complete from my_business_info", () => {
  const read = listingFromBody(INFO, request("rapida").placeId);
  assert.ok(read);
  assert.deepEqual(read.coordinate, { latitude: -25.4284, longitude: -49.2733 });
  assert.equal(read.listing.site, "https://padariaaurora.example/");
  assert.equal(read.listing.nota, 4.6);
  assert.equal(read.listing.totalAvaliacoes, 210);
  assert.equal(read.listing.totalFotos, 42);
  assert.deepEqual(read.listing.horario, [{ day: 0, bands: [{ opens: 420, closes: 1170 }] }]);
  assert.deepEqual(read.listing.atributos, ["has_wheelchair_accessible_entrance", "pay_credit_card"]);
  assert.equal(hoursOf({}), null);
});

test("the listing request carries the place id, a location and the person's language", () => {
  const p = listingRequest(request("rapida").placeId, "pt");
  assert.deepEqual(p.body, [{ keyword: `place_id:${PLACE}`, language_code: "pt", location_code: 2840 }]);
  assert.equal(searchLanguageOf("pt-BR"), "pt");
  assert.equal(searchLanguageOf("es"), "es");
  assert.equal(searchLanguageOf("en"), "en");
});

test("every Google request of a pre-analysis asks in the person's language", async () => {
  const m = build();
  const bodies: unknown[] = [];
  const call = m.deps.chamar;
  m.deps.chamar = async (endpoint, body) => {
    if (body) bodies.push(...body);
    return call(endpoint, body);
  };
  const r = await readLivePreAnalysis({ accountId: "c1", pedido: request("completa"), chave: KEY, language: "es" }, m.deps);
  assert.equal(r.ok, true);
  assert.ok(bodies.length >= 3);
  for (const body of bodies) assert.equal((body as { language_code: string }).language_code, "es");
});

test("a review keeps the words the customer wrote, not Google's translation", () => {
  const [review] = resultReviews({
    items: [{ rating: { value: 5 }, review_text: "Great service.", original_review_text: "Atendimento ótimo.", owner_answer: null, timestamp: "2026-10-07 14:00:00 +00:00" }],
  });
  assert.equal(review.texto, "Atendimento ótimo.");
  assert.equal(review.data, "2026-10-07T14:00:00.000Z");
  const [plain] = resultReviews({ items: [{ rating: { value: 4 }, review_text: "Muito bom." }] });
  assert.equal(plain.texto, "Muito bom.");
  const [empty] = resultReviews({ items: [{ rating: { value: 4 } }] });
  assert.equal(empty.texto, null);
});

test("the readings do not carry the reviewer's name and cut long text", () => {
  const a = resultReviews({ items: [{ rating: { value: 4 }, review_text: "x".repeat(500), profile_name: "Fulano" }] });
  assert.equal(a[0].texto?.length, 280);
  assert.doesNotMatch(JSON.stringify(a), /Fulano/);
  assert.equal(a[0].data, null);
  assert.equal(resultPosts({ items: [] }).length, 0);
  assert.equal(resultCompetitors({ items: [{ title: "A", cid: "1" }] }, { placeId: null, cid: "1" }).length, 0);
});

test("FAQ on the site: link, title or schema", () => {
  assert.equal(hasFaq('<a href="/perguntas">Perguntas frequentes</a>'), true);
  assert.equal(hasFaq('{"@type":"FAQPage"}'), true);
  assert.equal(hasFaq("<p>Nada aqui. Faqueiro de prata.</p>"), false);
});

test("an already charged key does not read again, not even with another place id or depth for free", async () => {
  const m = build();
  assert.equal((await readLivePreAnalysis({ accountId: "c1", pedido: request("rapida"), chave: KEY, language: "en" }, m.deps)).ok, true);
  const callsBefore = m.calls.length;
  assert.deepEqual(await readLivePreAnalysis({ accountId: "c1", pedido: request("rapida"), chave: KEY, language: "en" }, m.deps), { ok: false, codigo: "repetida" });
  assert.equal(m.calls.length, callsBefore);
  const r = await readLivePreAnalysis({ accountId: "c1", pedido: request("completa"), chave: KEY, language: "en" }, m.deps);
  assert.equal(r.ok && r.charged, 5);
  assert.notEqual(preAnalysisReference(request("rapida"), KEY), preAnalysisReference(request("completa"), KEY));
});

test("a debit that comes back without charging (another tab took the same key) does not deliver a free reading", async () => {
  const m = build();
  m.deps.debitar = async () => ({ ok: true, charged: 0 });
  assert.deepEqual(await readLivePreAnalysis({ accountId: "c1", pedido: request("rapida"), chave: KEY, language: "en" }, m.deps), { ok: false, codigo: "repetida" });
});

test("the document is ready before the charge, and one that cannot be written costs nothing", async () => {
  const input = { accountId: "c1", pedido: request("rapida"), chave: KEY, language: "en" };
  const broken = build();
  await assert.rejects(paidPreAnalysis(input, broken.deps, () => Promise.reject(new Error("no font for this name"))), /no font/);
  assert.deepEqual(broken.debits, []);
  const m = build();
  const written = await paidPreAnalysis(input, m.deps, async ({ listing }) => ({ title: listing.nome, chargedBefore: m.debits.length }));
  assert.deepEqual(written, { ok: true, charged: 2, title: "Padaria Aurora", chargedBefore: 0 });
});

test("a server that charges nothing reads with an empty balance and shows no price", async (t) => {
  const before = process.env.BILLING;
  t.after(() => {
    if (before === undefined) delete process.env.BILLING;
    else process.env.BILLING = before;
  });
  process.env.BILLING = "off";
  const m = build();
  m.deps.saldo = async () => 0;
  m.deps.debitar = async () => ({ ok: true, charged: 0 });
  const r = await readLivePreAnalysis({ accountId: "c1", pedido: request("rapida"), chave: KEY, language: "en" }, m.deps);
  assert.equal(r.ok && r.charged, 0);
  assert.equal(charge("rapida").credits, 0);
  assert.equal(charge("completa").credits, 0);
});

test("a database error before the query becomes a handled failure", async () => {
  const m = build();
  m.deps.saldo = async () => {
    throw new Error("banco");
  };
  assert.deepEqual(await readLivePreAnalysis({ accountId: "c1", pedido: request("rapida"), chave: KEY, language: "en" }, m.deps), { ok: false, codigo: "api" });
});

test("posts without a date go to the end", () => {
  const posts = resultPosts({
    items: [{ post_text: "sem data 1" }, { post_text: "sem data 2" }, { timestamp: "2026-12-01 10:00:00 +00:00", post_text: "recente" }, { timestamp: "2026-10-01 10:00:00 +00:00", post_text: "antigo" }],
  });
  assert.deepEqual(
    posts.map((p) => p.texto),
    ["recente", "antigo", "sem data 1", "sem data 2"],
  );
});

test("a CID reads the listing by cid and the full reading follows the place id it returns", async () => {
  const m = build();
  const bodies: Array<{ endpoint: string; body: unknown }> = [];
  const call = m.deps.chamar;
  m.deps.chamar = async (endpoint, body) => {
    if (body) bodies.push({ endpoint, body: body[0] });
    return call(endpoint, body);
  };
  const read = requestOf({ placeId: "123", profundidade: "completa", esconderPendencias: false });
  assert.equal(read.ok, false);
  const byCid = requestOf({ placeId: "15393184993623242602", profundidade: "completa", esconderPendencias: false });
  assert.ok(byCid.ok);
  const info = envelope(20000, [{ items: [{ ...ITEM_INFO, cid: "15393184993623242602" }] }], "info-2");
  const withCid = build({ info });
  withCid.deps.chamar = async (endpoint, body) => {
    if (body) bodies.push({ endpoint, body: body[0] });
    return endpoint === ENDPOINTS_PRE.info ? { ok: true, corpo: info, erro: null } : call(endpoint, body);
  };
  const r = await readLivePreAnalysis({ accountId: "c1", pedido: byCid.request, chave: KEY, language: "en" }, withCid.deps);
  assert.equal(r.ok, true);
  assert.deepEqual((bodies.find((b) => b.endpoint === ENDPOINTS_PRE.info)?.body as { keyword: string }).keyword, "cid:15393184993623242602");
  assert.equal((bodies.find((b) => b.endpoint === ENDPOINTS_PRE.reviewsPost)?.body as { place_id: string }).place_id, PLACE);
  assert.equal((bodies.find((b) => b.endpoint === ENDPOINTS_PRE.updatesPost)?.body as { keyword: string }).keyword, `place_id:${PLACE}`);
  assert.equal(listingFromBody(INFO, byCid.request.placeId), null);
});

test("the full one keeps every other business on the map with its votes and position", async () => {
  const m = build();
  const r = await readLivePreAnalysis({ accountId: "c1", pedido: request("completa"), chave: KEY, language: "en" }, m.deps);
  assert.equal(r.ok, true);
  if (!r.ok) return;
  assert.equal(r.readings.readAt, new Date(m.deps.agora()).toISOString());
  assert.deepEqual(r.readings.segment, {
    own: { latitude: -25.4284, longitude: -49.2733 },
    places: [
      { name: "Pão Quente", rating: 4.8, reviewCount: 0, coordinate: null },
      { name: "Café Central", rating: null, reviewCount: 0, coordinate: null },
    ],
  });
});

test("the segment reads up to 100 businesses, beyond the 5 competitors shown", () => {
  const items = Array.from({ length: 120 }, (_, index) => ({
    type: "maps_search",
    title: `Loja ${index + 1}`,
    place_id: `loja-${index + 1}`,
    rating: { value: 4.5, votes_count: index },
    latitude: -25.4,
    longitude: -49.2,
  }));
  const own = { placeId: "loja-1", cid: null, coordinate: null };
  const segment = resultSegment({ items }, own);
  assert.equal(segment.places.length, 100);
  assert.deepEqual(segment.places[0], { name: "Loja 2", rating: 4.5, reviewCount: 1, coordinate: { latitude: -25.4, longitude: -49.2 } });
  assert.equal(resultCompetitors({ items }, own).length, 5);
});

test("the reviews read follow the size of the profile, from 10 to 50", () => {
  assert.deepEqual([0, 8, 11, 41, 50, 900].map(reviewsDepth), [10, 10, 20, 50, 50, 50]);
});

test("cover and logo are only judged when the source sends the field", () => {
  const listing = (extra: object) => listingFromBody(envelope(20000, [{ items: [{ ...ITEM_INFO, ...extra }] }]), PLACE as never)?.listing;
  assert.equal(listing({})?.hasCover, undefined);
  assert.equal(listing({ main_image: null })?.hasCover, false);
  assert.equal(listing({ main_image: "https://example.com/a.jpg", logo: "https://example.com/b.jpg" })?.hasLogo, true);
});
