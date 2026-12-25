import assert from "node:assert/strict";
import { describe, it } from "node:test";

import en from "../../../messages/en.json";
import es from "../../../messages/es.json";
import pt from "../../../messages/pt-BR.json";

import {
  POST_ERRORS,
  apply,
  scheduleOf,
  sampleSchedule,
  approve,
  createDraft,
  dayOf,
  monthGrid,
  postsOfMonth,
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
    assert.equal(draft.value.fase, "rascunho");
    assert.equal(draft.value.dia, "2026-11-04");
    assert.equal(draft.value.titulo, "Horários de banho e tosa");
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
    const one = approve(draft.value, "2026-11-02T15:00:00.000Z");
    const two = approve(one, "2026-11-03T15:00:00.000Z");
    assert.equal(one.fase, "aprovado");
    if (one.fase !== "aprovado" || two.fase !== "aprovado") return;
    assert.equal(one.aprovadoEm, "2026-11-02T15:00:00.000Z");
    assert.equal(two.aprovadoEm, one.aprovadoEm);
  });

  it("does not edit the approved text and edits again after reopening", () => {
    assert.equal(draft.ok, true);
    if (!draft.ok) return;
    const approvedItem = approve(draft.value, "2026-11-02T15:00:00.000Z");
    const schedule = { telefone: "45998887766", posts: [approvedItem] };
    const blocked = apply(schedule, { tipo: "editar", id: approvedItem.id, texto: "Texto novo." });
    assert.equal(blocked.ok, false);
    const open = apply(schedule, { tipo: "reabrir", id: approvedItem.id });
    assert.equal(open.ok, true);
    if (!open.ok) return;
    assert.equal(open.schedule.posts[0]?.fase, "rascunho");
    const edited = apply(open.schedule, { tipo: "editar", id: approvedItem.id, texto: "Texto novo da agenda." });
    assert.equal(edited.ok, true);
    if (!edited.ok) return;
    assert.equal(edited.schedule.posts[0]?.texto, "Texto novo da agenda.");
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
    assert.equal(postsOfMonth(posts, "2026-11").length, 3);
    assert.equal(postsOfMonth(posts, "2026-12").length, 0);
    const grid = monthGrid("2026-11");
    assert.ok(grid);
    assert.equal(grid.empty, 0);
    assert.equal(grid.days.length, 30);
    assert.equal(grid.days[0], "2026-11-01");
  });

  it("reads the sample schedule and rejects broken json", () => {
    assert.ok(today);
    const schedule = sampleSchedule(today);
    const read = scheduleOf(schedule);
    assert.ok(read);
    assert.equal(read.posts.length, 3);
    assert.equal(scheduleOf({ posts: "x" }), null);
    assert.equal(scheduleOf(null), null);
  });

  it("loads a stored calendar that still has the old WhatsApp number and drops it", () => {
    assert.ok(today);
    const stored = JSON.parse(JSON.stringify({ ...sampleSchedule(today), telefone: "+5545998887766", timeZone: "America/Sao_Paulo" }));
    const read = scheduleOf(stored);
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
    const moved = apply(created.schedule, { tipo: "mover", id: "feira-01", dia: "2026-11-22" });
    assert.equal(moved.ok, true);
    if (!moved.ok) return;
    assert.equal(moved.schedule.posts[0]?.dia, "2026-11-22");
    const one = apply(moved.schedule, { tipo: "aprovar", id: "feira-01", now: "2026-11-02T15:00:00.000Z" });
    assert.equal(one.ok, true);
    if (!one.ok) return;
    const two = apply(one.schedule, { tipo: "aprovar", id: "feira-01", now: "2026-12-01T15:00:00.000Z" });
    assert.equal(two.ok, true);
    if (!two.ok || one.schedule.posts[0]?.fase !== "aprovado" || two.schedule.posts[0]?.fase !== "aprovado") return;
    assert.equal(two.schedule.posts[0].aprovadoEm, one.schedule.posts[0].aprovadoEm);
    const locked = apply(two.schedule, { tipo: "mover", id: "feira-01", dia: "2026-11-23" });
    assert.equal(locked.ok, false);
    assert.equal(empty.posts.length, 0);
    assert.equal(reopen(one.schedule.posts[0]).fase, "rascunho");
  });
});

describe("posts in each language", () => {
  it("has a message for every post error in each language", () => {
    for (const code of POST_ERRORS) {
      for (const catalog of [en, pt, es]) assert.equal(typeof catalog.app.calendario.err[code], "string");
    }
  });
});
