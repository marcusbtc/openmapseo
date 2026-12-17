import assert from "node:assert/strict";
import { describe, it } from "node:test";

import { readReviews, readListing, readSnapshot, readStatus, hoursAsText } from "./google";
import { translator } from "@/platform/i18n/translator";

import {
  emailSubject,
  compareSnapshots as compareSnapshotsIn,
  htmlEmail,
  readEmails,
  readPreferences,
  readPhones,
  listingChanges,
  DEFAULT_PREFERENCES,
  formPreferences,
  nextSnapshot,
  rankDropAlerts as quedasDePosicaoEm,
  whatsappMessage as textoWhatsappEm,
  enabledKind,
  type Listing,
  type Snapshot,
  type StoredSnapshot,
} from "./rules";
import { readConfig, sendRequest, testWhatsapp, type SearchForm } from "./whatsapp";

const pt = translator("pt-BR", "alertas");
const compareSnapshots = (...a: Parameters<typeof compareSnapshotsIn>) => compareSnapshotsIn(a[0], a[1], a[2], a[3], a[4], a[5], pt);
const rankDrops = (...a: Parameters<typeof quedasDePosicaoEm>) => quedasDePosicaoEm(a[0], a[1], a[2], a[3], a[4], pt);
const whatsappText = (...a: Parameters<typeof textoWhatsappEm>) => textoWhatsappEm(a[0], a[1], a[2], pt);

const listing = (m: Partial<Listing> = {}): Listing => ({
  title: "Pet Shop do Largo",
  address: "Rua A, 10, Centro, Foz",
  phone: "+55 45 3333-0000",
  site: "https://pet.example",
  category: "Pet shop",
  categories: ["Banho e tosa"],
  description: "Banho e tosa.",
  hours: "MONDAY 08:00-18:00",
  openStatus: "OPEN",
  googleEdited: false,
  ...m,
});

const av = (id: string, rating: number | null, text = "") => ({ id, author: "Ana", rating, text, date: "2026-12-12T10:00:00Z", answered: false });

describe("preferences", () => {
  it("fills what is missing and blocks out-of-range values", () => {
    assert.deepEqual(readPreferences(null), DEFAULT_PREFERENCES);
    const p = readPreferences({ negativeRating: 9, rankDrop: "5", email: { enabled: false, to: "a@b.com; ruim, A@B.com" }, whatsapp: { enabled: true, to: ["+55 (11) 99999-8888", "123"] } });
    assert.equal(p.negativeRating, 3);
    assert.equal(p.rankDrop, 5);
    assert.deepEqual(p.email, { enabled: false, to: ["a@b.com"] });
    assert.deepEqual(p.whatsapp, { enabled: true, to: ["5511999998888"] });
  });

  it("reads the form: a missing checkbox is off", () => {
    const f = new Map<string, string>([["emailEnabled", "on"], ["emailTo", "x@y.com"], ["listing", "on"], ["negativeRating", "2"], ["rankDrop", "4"]]);
    const p = formPreferences(f);
    assert.equal(p.email.enabled, true);
    assert.equal(p.whatsapp.enabled, false);
    assert.deepEqual(p.kinds, { negativeReview: false, newReview: false, listing: true, rank: false, suspension: false });
    assert.equal(p.negativeRating, 2);
    assert.equal(enabledKind(p, "recuperado"), false);
  });

  it("limits destinations and drops duplicates", () => {
    assert.equal(readEmails("a@a.com,b@b.com,c@c.com,d@d.com,e@e.com,f@f.com").length, 5);
    assert.deepEqual(readPhones("5545999990000\n5545999990000"), ["5545999990000"]);
  });
});

describe("compare snapshots", () => {
  const p = { negativeRating: 3 };
  const D = "2026-12-13";
  const now = (m: Partial<Snapshot> = {}): Snapshot => ({ listing: listing(), reviews: [], status: "ok", ...m });

  it("the first reading only stores: old reviews and listing do not alert", () => {
    assert.deepEqual(compareSnapshots("Pet", "p1", null, now({ reviews: [av("r1", 1)] }), p, D), []);
  });

  it("the first reading with the profile already suspended alerts", () => {
    const a = compareSnapshots("Pet", "p1", null, now({ status: "suspensa" }), p, D);
    assert.equal(a.length, 1);
    assert.equal(a[0].kind, "suspensao");
    assert.equal(a[0].severity, "critico");
  });

  it("a new review splits negative from positive by the threshold", () => {
    const before: StoredSnapshot = { listing: listing(), seenReviews: ["r0"], status: "ok" };
    const a = compareSnapshots("Pet", "p1", before, now({ reviews: [av("r2", 2, "Demorou"), av("r3", 5), av("r0", 1)] }), p, D);
    assert.deepEqual(
      a.map((x) => [x.kind, x.key]),
      [
        ["avaliacao_negativa", "avaliacao:p1:r2"],
        ["avaliacao_nova", "avaliacao:p1:r3"],
      ],
    );
    assert.match(a[0].title, /2 estrelas de Ana/);
  });

  it("listing: phone changes and Google edited", () => {
    const before: StoredSnapshot = { listing: listing(), seenReviews: [], status: "ok" };
    const a = compareSnapshots("Pet", "p1", before, now({ listing: listing({ phone: "+55 45 9999-0000", googleEdited: true }) }), p, D);
    assert.equal(a.length, 2);
    assert.equal(a[0].kind, "ficha");
    assert.equal(a[0].severity, "alto");
    assert.match(a[0].title, /telefone/);
    assert.match(a[1].title, /Google alterou/);
    assert.match(whatsappText("Open Map SEO", [a[0]], null), /telefone: \+55 45 3333-0000 → \+55 45 9999-0000/);
  });

  it("spaces, case and category order do not count as a change", () => {
    assert.deepEqual(listingChanges(listing({ categories: ["B", "a"] }), listing({ title: " pet shop  do largo ", categories: ["A", "b"] })), []);
  });

  it("status: suspension alerts once and so does going back to normal", () => {
    const ok: StoredSnapshot = { listing: listing(), seenReviews: [], status: "ok" };
    const s = compareSnapshots("Pet", "p1", ok, now({ status: "suspensa" }), p, D);
    assert.equal(s[0].kind, "suspensao");
    const still = compareSnapshots("Pet", "p1", { ...ok, status: "suspensa" }, now({ status: "suspensa" }), p, D);
    assert.deepEqual(still, []);
    const back = compareSnapshots("Pet", "p1", { ...ok, status: "suspensa" }, now({ status: "ok" }), p, D);
    assert.equal(back[0].kind, "recuperado");
    assert.deepEqual(compareSnapshots("Pet", "p1", { ...ok, status: "suspensa" }, now({ status: "desconhecida" }), p, D), []);
  });

  it("the next snapshot keeps the new views in front and keeps listing and status when the reading failed", () => {
    const before: StoredSnapshot = { listing: listing(), seenReviews: ["r1", "r0"], status: "suspensa" };
    const prox = nextSnapshot(before, { listing: null, reviews: [av("r2", 5), av("r1", 4)], status: "desconhecida" });
    assert.deepEqual(prox.seenReviews, ["r2#5", "r1#4", "r0"]);
    assert.deepEqual(prox.listing, listing());
    assert.equal(prox.status, "suspensa");
  });
});

describe("reviews: baseline and edits", () => {
  const p = { negativeRating: 3 };
  const D = "2026-12-13";
  it("a failed reviews reading does not become the baseline: the first good one only stores", () => {
    const withoutReviews = nextSnapshot(null, { listing: listing(), reviews: null, status: "ok" });
    assert.equal(withoutReviews.seenReviews, null);
    const after = { listing: listing(), reviews: [av("r1", 1), av("r2", 5)], status: "ok" as const };
    assert.deepEqual(compareSnapshots("Pet", "p1", withoutReviews, after, p, D), []);
    assert.deepEqual(nextSnapshot(withoutReviews, after).seenReviews, ["r1#1", "r2#5"]);
  });

  it("a review edited from 5 to 1 star alerts once", () => {
    const before: StoredSnapshot = { listing: null, seenReviews: ["r1#5", "r2"], status: "ok" };
    const a = compareSnapshots("Pet", "p1", before, { listing: null, reviews: [av("r1", 1), av("r2", 1)], status: "ok" }, p, D);
    assert.equal(a.length, 1);
    assert.equal(a[0].kind, "avaliacao_negativa");
    assert.match(a[0].title, /de 5 estrelas para 1 estrela/);
    assert.equal(a[0].key, "avaliacao-editada:p1:r1:1");
  });

  it("the same suspension months later alerts again", () => {
    const ok: StoredSnapshot = { listing: null, seenReviews: [], status: "ok" };
    const marco = compareSnapshots("Pet", "p1", ok, { listing: null, reviews: [], status: "suspensa" }, p, "2026-03-01");
    const june = compareSnapshots("Pet", "p1", ok, { listing: null, reviews: [], status: "suspensa" }, p, "2026-06-01");
    assert.notEqual(marco[0].key, june[0].key);
  });
});

describe("rank drop", () => {
  it("alerts by the threshold and on leaving the top 3; rising or debuting does not alert", () => {
    const a = rankDrops(
      "Pet",
      "p1",
      [
        { keyword: "banho e tosa", before: 2, now: 4 },
        { keyword: "pet shop", before: 5, now: 9 },
        { keyword: "ração", before: 8, now: 9 },
        { keyword: "veterinário", before: 9, now: 3 },
        { keyword: "nova", before: null, now: 15 },
        { keyword: "sumiu", before: 6, now: null },
      ],
      3,
      "2026-12-13",
    );
    assert.deepEqual(
      a.map((x) => x.detail.keyword),
      ["banho e tosa", "pet shop", "sumiu"],
    );
    assert.equal(a[0].severity, "alto");
    assert.match(a[2].title, /fora do top 20/);
    assert.match(a[0].key, /:2026-12-13$/);
  });
});

describe("messages", () => {
  it("WhatsApp puts the critical one first and cuts at 10", () => {
    const alerts = rankDrops("Pet", "p", Array.from({ length: 12 }, (_, i) => ({ keyword: `p${i}`, before: 1, now: 9 })), 3, "d");
    const crit = compareSnapshots("Pet", "p", null, { listing: null, reviews: [], status: "suspensa" }, { negativeRating: 3 }, "2026-12-13");
    const t = whatsappText("Open Map SEO", [...alerts, ...crit], "https://x/app/alerts");
    assert.match(t.split("\n")[2], /🚨 Pet foi suspenso/);
    assert.match(t, /E mais 3 aviso/);
    assert.match(t, /https:\/\/x\/app\/alerts$/);
  });

  it("email escapes the review text", () => {
    const a = compareSnapshots("Pet", "p", { listing: null, seenReviews: [], status: "ok" }, { listing: null, reviews: [av("r", 1, "<script>x</script>")], status: "ok" }, { negativeRating: 3 }, "2026-12-13");
    const h = htmlEmail(a, null);
    assert.ok(!h.includes("<script>"));
    assert.ok(h.includes("&lt;script&gt;"));
  });
});

describe("Google reading", () => {
  it("listing with hours and categories", () => {
    const f = readListing({
      title: "Pet",
      storefrontAddress: { addressLines: ["Rua A, 10"], locality: "Foz", administrativeArea: "PR" },
      phoneNumbers: { primaryPhone: "45 3333" },
      categories: { primaryCategory: { displayName: "Pet shop" }, additionalCategories: [{ displayName: "Banho" }] },
      regularHours: { periods: [{ openDay: "TUESDAY", openTime: { hours: 8 }, closeTime: { hours: 18, minutes: 30 } }, { openDay: "MONDAY", openTime: { hours: 9 }, closeTime: { hours: 12 } }] },
      openInfo: { status: "OPEN" },
      metadata: { hasGoogleUpdated: true },
    });
    assert.equal(f.address, "Rua A, 10, Foz, PR");
    assert.deepEqual(f.categories, ["Banho"]);
    assert.equal(f.hours, "MONDAY 09:00-12:00; TUESDAY 08:00-18:30");
    assert.equal(f.googleEdited, true);
    assert.equal(hoursAsText(undefined), null);
  });

  it("status from VoiceOfMerchantState", () => {
    assert.equal(readStatus({ hasVoiceOfMerchant: true, hasBusinessAuthority: true }), "ok");
    assert.equal(readStatus({ hasVoiceOfMerchant: false, complyWithGuidelines: { recommendationReason: "BUSINESS_LOCATION_SUSPENDED" } }), "suspensa");
    assert.equal(readStatus({ complyWithGuidelines: { recommendationReason: "BUSINESS_LOCATION_DISABLED" } }), "desativada");
    assert.equal(readStatus({ complyWithGuidelines: { recommendationReason: "RECOMMENDATION_REASON_UNSPECIFIED" } }), "em_revisao");
    assert.equal(readStatus({ complyWithGuidelines: {} }), "em_revisao");
    assert.equal(readStatus({ resolveOwnershipConflict: {} }), "conflito");
    assert.equal(readStatus({ verify: { hasPendingVerification: false } }), "verificar");
    assert.equal(readStatus({ waitForVoiceOfMerchant: {} }), "em_revisao");
    assert.equal(readStatus({}), "desconhecida");
  });

  it("reviews without an id are ignored", () => {
    const r = readReviews({ reviews: [{ reviewId: "a", starRating: "TWO", comment: "ruim", reviewer: { displayName: "Bia" } }, { starRating: "FIVE" }] });
    assert.deepEqual(r, [{ id: "a", author: "Bia", rating: 2, text: "ruim", date: null, answered: false }]);
  });

  it("readSnapshot asks for the three parts and goes on when one fails", async () => {
    const urls: string[] = [];
    const ask = async (url: string) => {
      urls.push(url);
      if (url.includes("VoiceOfMerchantState")) throw new Error("API desligada");
      if (url.includes("/reviews")) return { reviews: [{ reviewId: "r1", starRating: "ONE" }] };
      return { title: "Pet" };
    };
    const r = await readSnapshot(ask, "accounts/1/locations/2");
    assert.equal(r.snapshot.status, "desconhecida");
    assert.equal(r.snapshot.listing?.title, "Pet");
    assert.equal(r.snapshot.reviews?.length, 1);
    assert.equal(r.errors.length, 1);
    assert.ok(urls.some((u) => u.startsWith("https://mybusinessbusinessinformation.googleapis.com/v1/locations/2?readMask=")));
    assert.ok(urls.some((u) => u === "https://mybusinessverifications.googleapis.com/v1/locations/2/VoiceOfMerchantState"));
    assert.ok(urls.some((u) => u.startsWith("https://mybusiness.googleapis.com/v4/accounts/1/locations/2/reviews?")));
  });
});

describe("readSnapshot: failures", () => {
  it("failed reviews come back null, not an empty list", async () => {
    const r = await readSnapshot(async (url) => {
      if (url.includes("/reviews")) throw new Error("403");
      return {};
    }, "accounts/1/locations/2");
    assert.equal(r.snapshot.reviews, null);
  });

  it("an expired token is raised instead of becoming text", async () => {
    class Dropped extends Error {}
    await assert.rejects(
      readSnapshot(async () => {
        throw new Dropped("token");
      }, "accounts/1/locations/2", (e) => e instanceof Dropped),
      Dropped,
    );
  });
});

describe("WhatsApp (Evolution API)", () => {
  it("config requires an http(s) address, instance and key", () => {
    assert.equal(readConfig({ url: "evo.example", instance: "a", apiKey: "k" }), null);
    assert.deepEqual(readConfig({ url: "https://evo.example/", instance: "minha loja", apiKey: "k" }), { url: "https://evo.example", instance: "minha loja", apiKey: "k" });
  });

  it("builds the message in the v2 format", () => {
    const p = sendRequest({ url: "https://evo.example", instance: "minha loja", apiKey: "k" }, "+55 11 99999-8888", "oi");
    assert.equal(p.url, "https://evo.example/message/sendText/minha%20loja");
    assert.equal(p.init.headers.apikey, "k");
    assert.deepEqual(JSON.parse(p.init.body), { number: "5511999998888", text: "oi" });
  });

  it("tests the connection state", async () => {
    const response = (status: number, body: string): SearchForm => async () => ({ ok: status < 400, status, text: async () => body });
    const c = { url: "https://evo.example", instance: "i", apiKey: "k" };
    assert.equal((await testWhatsapp(response(200, '{"instance":{"state":"open"}}'), c)).ok, true);
    assert.equal((await testWhatsapp(response(200, '{"instance":{"state":"close"}}'), c)).codigo, "desconectado");
    assert.equal((await testWhatsapp(response(401, ""), c)).codigo, "chaveErrada");
  });
});

describe("alerts in each language", () => {
  it("writes in English by default and in the language chosen in preferences", () => {
    assert.equal(DEFAULT_PREFERENCES.language, null);
    assert.equal(readPreferences({ language: "es" }).language, "es");
    assert.equal(readPreferences({ language: "fr" }).language, null);
    assert.equal(readPreferences({ email: { enabled: true } }).language, null);
    assert.equal(readPreferences({}).language, null);
    const snapshot: Snapshot = { listing: null, reviews: [], status: "suspensa" };
    assert.equal(compareSnapshotsIn("Pet", "p", null, snapshot, { negativeRating: 3 }, "d")[0]?.title, "Pet was suspended by Google");
    const es = compareSnapshotsIn("Pet", "p", null, snapshot, { negativeRating: 3 }, "d", translator("es", "alertas"));
    assert.equal(es[0]?.title, "Pet fue suspendido por Google");
    const two = [...es, ...es];
    assert.match(emailSubject(two, translator("es", "alertas")), /^2 avisos sobre tu perfil/);
    assert.match(htmlEmail(es, "https://x", translator("es", "alertas")), /Abrir en la app/);
    assert.match(textoWhatsappEm("Open Map SEO", two, null), /profile protection/);
  });
});
