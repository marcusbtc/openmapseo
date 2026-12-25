import assert from "node:assert/strict";
import { describe, it } from "node:test";

import type { IdItem } from "@/features/health/health";
import type { GoogleListing } from "@/platform/google-business/listing";

import type { Board, Field, LiveGoogle } from "./board";
import { hrefOf, panelOf, type GoogleLink } from "./panel";

const ITEMS: IdItem[] = ["reivindicado", "categoria", "descricao", "telefone", "site", "horario", "endereco", "capa", "fotos", "servicos", "atributos"];
const NO_LINK = [{ kind: "connect", oauth: true }, { kind: "connect", oauth: false }, { kind: "renew", oauth: true }, { kind: "renew", oauth: false }, { kind: "link" }] satisfies GoogleLink[];
const ON: GoogleLink = { kind: "on" };

const boardWith = (gaps: IdItem[] = [], unread: IdItem[] = []): Board => {
  const field = (item: IdItem): Field<unknown> => (unread.includes(item) ? { state: "desconhecido", value: null } : gaps.includes(item) ? { state: "falta", value: null } : { state: "ok", value: true });
  return { name: "Sample Cafe", rating: null, fields: Object.fromEntries(ITEMS.map((item) => [item, field(item)])) as Board["fields"], gaps };
};
const listing = (canServices = true) => ({ canServices }) as GoogleListing;
const live = (values: Partial<LiveGoogle> = {}): LiveGoogle => ({ listing: listing(), fields: { values: {} as never, serviceArea: null }, photos: null, ...values });
const panel = (values: Partial<Parameters<typeof panelOf>[0]> = {}) => panelOf({ board: boardWith(), link: ON, live: live(), canEdit: true, writerPrice: 3, ...values });

describe("business profile: what a person can do on the board", () => {
  it("asks for the missing connection first, and only a person who can edit", () => {
    for (const link of NO_LINK) {
      const board = boardWith(["fotos"]);
      assert.deepEqual(panel({ board, link }), { link: link.kind, next: link, edits: null });
      assert.deepEqual(panel({ board, link, canEdit: false }), { link: link.kind, next: null, edits: null });
    }
  });

  it("says why Google did not answer and offers nothing to do", () => {
    for (const canEdit of [true, false]) assert.deepEqual(panel({ link: { kind: "error", code: "limite" }, canEdit }), { link: "error", code: "limite", next: null, edits: null });
  });

  it("shows Google to a person who only reads, without a next step and without edits", () => {
    assert.deepEqual(panel({ canEdit: false, board: boardWith(["fotos"]) }), { link: "on", next: null, edits: null });
  });

  it("opens the listing, and the contact and the writer only when Google sent the contact", () => {
    assert.deepEqual(panel().edits, { items: ["descricao", "horario", "servicos", "telefone", "site", "endereco", "atributos"], listing: listing(), writerPrice: 3 });
    assert.deepEqual(panel({ live: live({ fields: null }) }).edits, { items: ["descricao", "horario", "servicos"], listing: listing(), writerPrice: null });
    assert.equal(panel({ writerPrice: null }).edits?.writerPrice, null);
  });

  it("keeps the services closed when Google locks them", () => {
    assert.deepEqual(panel({ live: live({ listing: listing(false) }) }).edits?.items, ["descricao", "horario", "telefone", "site", "endereco", "atributos"]);
  });

  it("goes from the gap that costs the most to what nobody read, and then to done", () => {
    assert.deepEqual(panel({ board: boardWith(["horario", "fotos"], ["capa"]) }).next, { kind: "fix", item: "horario" });
    assert.deepEqual(panel({ board: boardWith([], ["capa"]) }).next, { kind: "read" });
    assert.deepEqual(panel().next, { kind: "done" });
  });

  it("sends each step to the page where it is done, and leaves the rest to the windows of the board", () => {
    const addressOf = (item: IdItem) => hrefOf({ kind: "fix", item });
    assert.deepEqual(NO_LINK.map((step) => hrefOf(step)), ["/api/app/connect/google-empresa", "/app/connections", "/api/app/connect/google-empresa", "/app/connections", "/app/connections"]);
    assert.deepEqual([hrefOf({ kind: "read" }), hrefOf({ kind: "done" }), addressOf("categoria")], ["/app/health", null, "#categories"]);
    for (const item of ["reivindicado", "capa", "fotos"] as const) assert.equal(addressOf(item), "https://business.google.com/");
    for (const item of panel().edits!.items) assert.equal(addressOf(item), null);
  });
});
