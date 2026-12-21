import assert from "node:assert/strict";
import { describe, it } from "node:test";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import pt from "../../../messages/pt-BR.json";

import {
  POST_ERRORS,
  apply,
  agendaDe,
  sampleSchedule,
  approve,
  createDraft,
  dayOf,
  gradeDoMes,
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
    assert.equal(agendaDe({ posts: "x" }), null);
    assert.equal(agendaDe(null), null);
  });

  it("loads a stored calendar that still has the old WhatsApp number and drops it", () => {
    assert.ok(today);
    const stored = JSON.parse(JSON.stringify({ ...sampleSchedule(today), telefone: "+5545998887766", timeZone: "America/Sao_Paulo" }));
    const read = agendaDe(stored);
    assert.ok(read);
    assert.deepEqual(Object.keys(read).sort(), ["posts", "timeZone"]);
    assert.deepEqual(read.posts, sampleSchedule(today).posts);
  });
});

describe("apply", () => {
  it("creates, moves the draft to another day and approving twice does not change the time", () => {
    assert.ok(today);
    const empty = { posts: [] as const };
    const created = apply({ posts: [] }, {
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
  });
});

describe("posts in each language", () => {
  it("has a message for every post error in each language", () => {
    for (const code of POST_ERRORS) {
      for (const catalogo of [en, pt, es]) assert.equal(typeof catalogo.app.calendario.err[code], "string");
    }
  });
});
