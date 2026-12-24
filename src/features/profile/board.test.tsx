import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";
import { NextIntlClientProvider, type Messages } from "next-intl";
import { renderToStaticMarkup } from "react-dom/server";

import { buildCard } from "@/features/gbp/card";
import type { ProfileView } from "@/features/gbp/record";
import { parseProfile, type PublicProfile } from "@/features/health/health";
import { DAYS, type GoogleListing, type Period } from "@/platform/google-business/listing";

import { attributeIds, buildBoard, nextStep, weekOf, type Board, type LiveGoogle } from "./board";
import { Hours, Photos } from "./board-cards";
import { PlaceCard } from "./place-card";

const NOTHING_LIVE: LiveGoogle = { listing: null, fields: null, photos: null };
const messages = JSON.parse(readFileSync(new URL("../../../messages/en.json", import.meta.url), "utf8")) as Messages;

const saved: ProfileView = {
  id: "p1", nome: "Sample Cafe", cidade: "Austin", endereco: "1 Sample St", telefone: "+1 555 0100", site: "https://www.old.example/", categoria: "Cafe", categoriasAdicionais: [],
  placeId: "ChIJexemplo0001", cid: null, linkMaps: null, reivindicado: true, notaCentesimos: 460, totalAvaliacoes: 128, origem: "dataforseo", favorite: true, costMicroUsd: 0,
  atualizadaEm: new Date("2026-11-20T12:00:00Z"),
};

function reading(): PublicProfile {
  const parsed = parseProfile({
    placeId: "ChIJexemplo0001", name: "Sample Cafe", claimed: true, primaryCategory: "Cafe", additionalCategories: [], description: "Stored text.", phone: "+1 555 0100", site: "old.example",
    daysWithHours: 7, fullAddress: true, photoCount: 12, hasCover: true, googleRating: 4.6, reviewCount: 128, attributes: ["has_wi_fi"], services: ["Coffee"],
  });
  assert.ok(parsed.ok);
  return parsed.profile;
}

const monday: Period = { dia: DAYS[0], abre: "08:00", fecha: "18:00" };
const listing = { descricao: "Live text.", horario: [monday], servicos: [{ nome: "Brunch" }, { nome: "Coffee" }], estruturados: 0, canServices: true } as unknown as GoogleListing;
const live: LiveGoogle = {
  listing,
  fields: { values: { title: "Live Cafe", phone: null, website: "https://live.example", address: null, attributes: [] } as never, serviceArea: null },
  photos: null,
};

const render = (node: React.ReactNode) =>
  renderToStaticMarkup(
    <NextIntlClientProvider locale="en" messages={messages} timeZone="UTC">
      {node}
    </NextIntlClientProvider>,
  );

const board = (source: LiveGoogle = NOTHING_LIVE, read: PublicProfile | null = reading(), profile: ProfileView = saved): Board => buildBoard({ card: buildCard(profile, null), reading: read, live: source });

describe("business profile board", () => {
  it("shows one value per field: the live one from Google when there is one, else the last reading", () => {
    const stored = board();
    assert.equal(stored.description, "Stored text.");
    assert.equal(stored.days, 7);
    assert.deepEqual(stored.services, ["Coffee"]);
    const now = board(live);
    assert.equal(now.name, "Live Cafe");
    assert.equal(now.description, "Live text.");
    assert.equal(now.days, 1);
    assert.deepEqual(now.services, ["Brunch", "Coffee"]);
    assert.equal(now.phone, null);
    assert.equal(now.states.telefone, "falta");
  });

  it("never calls a field missing when nobody read it", () => {
    const unread = board(NOTHING_LIVE, null);
    for (const item of ["descricao", "horario", "servicos", "fotos", "capa", "atributos"] as const) {
      assert.equal(unread.states[item], "desconhecido", item);
      assert.ok(!unread.gaps.includes(item), item);
    }
  });

  it("counts only the attributes that are turned on", () => {
    assert.deepEqual(attributeIds([{ name: "attributes/has_wi_fi", values: [true] }, { name: "attributes/has_bar", values: [false] }, { name: "attributes/url_menu", uriValues: [{ uri: "https://a.example" }] }, null]), ["has_wi_fi", "url_menu"]);
    assert.deepEqual(attributeIds(undefined), []);
  });

  it("offers one next step: the connection first, then the gap that costs the most", () => {
    const now = board(live);
    assert.deepEqual(nextStep(now, { kind: "connect", oauth: true }, true), { kind: "connect", oauth: true });
    assert.deepEqual(nextStep(now, { kind: "link" }, true), { kind: "link" });
    assert.deepEqual(nextStep(now, { kind: "on" }, true), { kind: "fix", item: now.gaps[0] });
    assert.equal(nextStep(now, { kind: "error", code: "x" }, true), null);
    assert.equal(nextStep(now, { kind: "on" }, false), null);
    assert.deepEqual(nextStep({ ...now, gaps: [] }, { kind: "on" }, true), { kind: "done" });
  });

  it("draws the week on one scale, with split days and a day that closes after midnight", () => {
    const week = weekOf([{ dia: DAYS[0], abre: "08:00", fecha: "12:00" }, { dia: DAYS[0], abre: "14:00", fecha: "20:00" }, { dia: DAYS[1], abre: "20:00", fecha: "02:00" }], DAYS);
    assert.equal(week.length, 7);
    assert.deepEqual(week[0].bars, [{ start: 0, end: 25 }, { start: 37.5, end: 75 }]);
    assert.deepEqual(week[1].bars, [{ start: 75, end: 100 }]);
    assert.deepEqual(week[2].bars, []);
  });

  it("shows real hours, and only the number of days when the reading has no hours", () => {
    assert.match(render(<Hours board={board(live)} />), /08:00 – 18:00/);
    const stored = render(<Hours board={board()} />);
    assert.doesNotMatch(stored, /\d{2}:\d{2}/);
    assert.equal((stored.match(/data-on=""/g) ?? []).length, 7);
  });

  it("says that nothing was read once in the card, not once for each field", () => {
    const typed = { ...saved, origem: "manual", endereco: null, telefone: null, site: null, placeId: null } as ProfileView;
    const html = render(<PlaceCard board={board(NOTHING_LIVE, null, typed)} cover={null} edits={null}>{null}</PlaceCard>);
    assert.equal((html.match(/Not read from Google yet/g) ?? []).length, 1);
    assert.doesNotMatch(html, /bp-fact|bp-pencil/);
  });

  it("gives a pencil to each field only to a person who can edit", () => {
    const edits = { contact: () => undefined, address: () => undefined, pending: false };
    assert.equal((render(<PlaceCard board={board(live)} cover={null} edits={edits}>{null}</PlaceCard>).match(/class="bp-pencil"/g) ?? []).length, 4);
    assert.doesNotMatch(render(<PlaceCard board={board(live)} cover={null} edits={null}>{null}</PlaceCard>), /bp-pencil/);
  });

  it("keeps the photo goal when Google sent no picture", () => {
    const html = render(<Photos board={{ ...board(), photoCount: 6 }} photos={[]} />);
    assert.equal((html.match(/data-on=""/g) ?? []).length, 6);
    assert.doesNotMatch(html, /<img/);
  });
});
