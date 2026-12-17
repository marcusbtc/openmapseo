import assert from "node:assert/strict";
import { describe, it } from "node:test";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import pt from "../../../messages/pt-BR.json";

import {
  POST_ERRORS,
  POST_TEXTS_EN,
  apply,
  agendaDe,
  sampleSchedule,
  approve,
  createDraft,
  dayOf,
  gradeDoMes,
  linkWhatsapp,
  accessibleName,
  postsDoMes,
  fictionalPosts,
  reopen,
} from "./model";

const today = dayOf("2026-11-29");
assert.ok(today);

const draft = createDraft({
  id: "banho-01",
  tipo: "novidade",
  titulo: "Horários de banho e tosa",
  texto: "A agenda de banho e tosa abre quarta, 14h e 16h.",
  dia: "2026-11-04",
  cta: { tipo: "nenhum" },
});

describe("draft", () => {
  it("starts as a draft on the requested day", () => {
    assert.equal(draft.ok, true);
    if (!draft.ok) return;
    assert.equal(draft.valor.fase, "rascunho");
    assert.equal(draft.valor.dia, "2026-11-04");
    assert.equal(draft.valor.titulo, "Horários de banho e tosa");
  });

  it("rejects an impossible day, an empty title and a text that is too long", () => {
    assert.equal(dayOf("2026-02-31"), null);
    const base = {
      id: "banho-01",
      tipo: "novidade",
      titulo: "Horários de banho e tosa",
      texto: "A agenda de banho e tosa abre quarta, 14h e 16h.",
      dia: "2026-11-04",
      cta: { tipo: "nenhum" as const },
    };
    assert.equal(createDraft({ ...base, dia: "2026-02-31" }).ok, false);
    assert.equal(createDraft({ ...base, titulo: "  " }).ok, false);
    assert.equal(createDraft({ ...base, texto: "a".repeat(1501) }).ok, false);
    assert.equal(createDraft({ ...base, cta: { tipo: "reservar", url: "http://inseguro.example" } }).ok, false);
  });
});

describe("approval", () => {
  it("approves once and the second call keeps the same time", () => {
    assert.equal(draft.ok, true);
    if (!draft.ok) return;
    const one = approve(draft.valor, "2026-11-02T15:00:00.000Z");
    const two = approve(one, "2026-11-03T15:00:00.000Z");
    assert.equal(one.fase, "aprovado");
    if (one.fase !== "aprovado" || two.fase !== "aprovado") return;
    assert.equal(one.aprovadoEm, "2026-11-02T15:00:00.000Z");
    assert.equal(two.aprovadoEm, one.aprovadoEm);
  });

  it("does not edit the approved text and edits again after reopening", () => {
    assert.equal(draft.ok, true);
    if (!draft.ok) return;
    const approvedItem = approve(draft.valor, "2026-11-02T15:00:00.000Z");
    const agenda = { telefone: "45998887766", posts: [approvedItem] };
    const blocked = apply(agenda, { tipo: "editar", id: approvedItem.id, texto: "Texto novo." });
    assert.equal(blocked.ok, false);
    const open = apply(agenda, { tipo: "reabrir", id: approvedItem.id });
    assert.equal(open.ok, true);
    if (!open.ok) return;
    assert.equal(open.agenda.posts[0]?.fase, "rascunho");
    const edited = apply(open.agenda, { tipo: "editar", id: approvedItem.id, texto: "Texto novo da agenda." });
    assert.equal(edited.ok, true);
    if (!edited.ok) return;
    assert.equal(edited.agenda.posts[0]?.texto, "Texto novo da agenda.");
  });
});

describe("whatsapp", () => {
  it("only builds wa.me after approval and does not point to Google", () => {
    assert.equal(draft.ok, true);
    if (!draft.ok) return;
    const early = linkWhatsapp(draft.valor, "45998887766");
    assert.equal(early.ok, false);
    const approvedItem = approve(draft.valor, "2026-11-02T15:00:00.000Z");
    const link = linkWhatsapp(approvedItem, "(45) 99888-7766");
    assert.equal(link.ok, true);
    if (!link.ok) return;
    const url = new URL(link.valor.url);
    assert.equal(url.hostname, "wa.me");
    assert.equal(url.pathname, "/5545998887766");
    const text = url.searchParams.get("text") ?? "";
    assert.match(text, /Horários de banho e tosa/);
    assert.match(text, /quarta, 14h e 16h/);
    assert.match(text, /does not publish to Google/);
    assert.equal(/googleapis|mybusiness/i.test(link.valor.url), false);
  });

  it("accepts a number from any country when it comes with the country code", () => {
    assert.equal(draft.ok, true);
    if (!draft.ok) return;
    const approvedItem = approve(draft.valor, "2026-11-02T15:00:00.000Z");
    const path = (phone: string) => {
      const link = linkWhatsapp(approvedItem, phone);
      return link.ok ? new URL(link.valor.url).pathname : null;
    };
    assert.equal(path("+595 981 123 456"), "/595981123456");
    assert.equal(path("00 1 (415) 555-0132"), "/14155550132");
    assert.equal(path("+14155550132"), "/14155550132");
    assert.equal(path("5511999990000"), "/5511999990000");
    assert.equal(path("(11) 99999-0000"), "/5511999990000");
    assert.equal(path("12345"), null);
    assert.equal(path("+12"), null);
  });

  it("rejects a number without an area code", () => {
    assert.equal(draft.ok, true);
    if (!draft.ok) return;
    const link = linkWhatsapp(approve(draft.valor, "2026-11-02T15:00:00.000Z"), "9999");
    assert.equal(link.ok, false);
  });
});

describe("calendar", () => {
  it("shows only the month's posts and the November 2026 grid", () => {
    assert.ok(today);
    const posts = fictionalPosts(today);
    assert.equal(posts.length, 3);
    assert.deepEqual(
      posts.map((p) => p.tipo).sort(),
      ["evento", "novidade", "oferta"],
    );
    assert.equal(posts.filter((p) => p.fase === "aprovado").length, 1);
    assert.equal(postsDoMes(posts, "2026-11").length, 3);
    assert.equal(postsDoMes(posts, "2026-12").length, 0);
    const grade = gradeDoMes("2026-11");
    assert.ok(grade);
    assert.equal(grade.empty, 0);
    assert.equal(grade.dias.length, 30);
    assert.equal(grade.dias[0], "2026-11-01");
    const offer = posts.find((post) => post.id === "ex-tosa");
    assert.ok(offer);
    assert.equal(accessibleName(offer), "Tuesday grooming, 20% off. Offer, approved, November 10");
  });

  it("reads the sample schedule and rejects broken json", () => {
    assert.ok(today);
    const agenda = sampleSchedule(today);
    const read = agendaDe(agenda);
    assert.ok(read);
    assert.equal(read.posts.length, 3);
    assert.equal(agendaDe({ telefone: "123", posts: [] }), null);
    assert.equal(agendaDe(null), null);
  });
});

describe("apply", () => {
  it("creates, moves the draft to another day and approving twice does not change the time", () => {
    assert.ok(today);
    const empty = { telefone: "", posts: [] as const };
    const created = apply({ telefone: "", posts: [] }, {
      tipo: "criar",
      id: "feira-01",
      postType: "evento",
      titulo: "Feira de adoção no pátio",
      texto: "Sábado, das 9h às 13h, a feira de adoção ocupa o pátio.",
      dia: "2026-11-21",
      cta: { tipo: "nenhum" },
    });
    assert.equal(created.ok, true);
    if (!created.ok) return;
    const moved = apply(created.agenda, { tipo: "mover", id: "feira-01", dia: "2026-11-22" });
    assert.equal(moved.ok, true);
    if (!moved.ok) return;
    assert.equal(moved.agenda.posts[0]?.dia, "2026-11-22");
    const one = apply(moved.agenda, { tipo: "aprovar", id: "feira-01", agora: "2026-11-02T15:00:00.000Z" });
    assert.equal(one.ok, true);
    if (!one.ok) return;
    const two = apply(one.agenda, { tipo: "aprovar", id: "feira-01", agora: "2026-12-01T15:00:00.000Z" });
    assert.equal(two.ok, true);
    if (!two.ok || one.agenda.posts[0]?.fase !== "aprovado" || two.agenda.posts[0]?.fase !== "aprovado") return;
    assert.equal(two.agenda.posts[0].aprovadoEm, one.agenda.posts[0].aprovadoEm);
    const locked = apply(two.agenda, { tipo: "mover", id: "feira-01", dia: "2026-11-23" });
    assert.equal(locked.ok, false);
    assert.equal(empty.posts.length, 0);
    assert.equal(reopen(one.agenda.posts[0]).fase, "rascunho");
    const withNumber = apply(two.agenda, { tipo: "telefone", telefone: "(45) 98888-0000" });
    assert.equal(withNumber.ok, true);
    if (!withNumber.ok) return;
    assert.equal(withNumber.agenda.telefone, "+5545988880000");
    assert.equal(apply(withNumber.agenda, { tipo: "telefone", telefone: "12" }).ok, false);
  });
});

describe("posts in each language", () => {
  it("builds the WhatsApp text with each language's catalog", () => {
    for (const [locale, catalogo] of [["en", en], ["pt-BR", pt], ["es", es]] as const) {
      const c = catalogo.app.calendario;
      const posts = fictionalPosts(today!);
      assert.equal(posts.length, 3);
      const texts = { ...POST_TEXTS_EN, locale, tipo: c.type, cta: c.cta, postGoogle: c.waHeading, botao: c.waButton, rodape: c.waFooter };
      const approvedItem = posts.find((post) => post.fase === "aprovado");
      assert.ok(approvedItem);
      const link = linkWhatsapp(approvedItem, "45998887766", texts);
      assert.equal(link.ok, true);
      if (link.ok) assert.match(decodeURIComponent(link.valor.url), new RegExp(c.waFooter.slice(0, 20)));
    }
    for (const code of POST_ERRORS) {
      for (const catalogo of [en, pt, es]) assert.equal(typeof catalogo.app.calendario.err[code], "string");
    }
  });
});
