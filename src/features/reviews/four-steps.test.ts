import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { FICTIONAL_REVIEWS } from "./fiction";
import { update, store } from "./store";
import {
  approve,
  notice,
  deliver,
  SAMPLE_WRITER,
  EMPTY_STATE,
  ingest,
  markSeen,
  requestDraft,
  linkWhatsapp,
  draftText,
  type Writer,
} from "./machine";

const ANA = FICTIONAL_REVIEWS[0];
const TEST_AI: Writer = { source: "real", escrever: draftText };

test("a delivered review that changes accepts a draft again", () => {
  let state = ingest(EMPTY_STATE, FICTIONAL_REVIEWS).estado;
  state = requestDraft(state, "fic-ana", "nossa", SAMPLE_WRITER).estado;
  state = approve(state, "fic-ana").estado;
  state = deliver(state, "fic-ana", "5541999990000").estado;
  state = ingest(state, [{ ...ANA, estrelas: 1, texto: "Voltei e fui mal atendida." }]).estado;
  const ana = state.avaliacoes.find((a) => a.id === "fic-ana");
  assert.equal(ana?.estrelas, 1);
  assert.equal(ana?.sinal, "mudou");
  assert.equal(notice(state).changed, 1);
  const again = requestDraft(state, "fic-ana", "nossa", SAMPLE_WRITER);
  assert.equal(again.ok, true);
  assert.equal(again.estado.avaliacoes.find((a) => a.id === "fic-ana")?.fase.tipo, "aguardando");
});

test("a Brazilian phone without 55 opens wa.me with the country code", () => {
  const url = new URL(linkWhatsapp("(32) 99999-9999", "Olá"));
  assert.equal(url.host, "wa.me");
  assert.equal(url.pathname, "/5532999999999");
});

test("two real-source drafts at the same time charge both", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "avaliacoes-paralelo-"));
  await store(root, "conta-1", ingest(EMPTY_STATE, FICTIONAL_REVIEWS).estado);
  await Promise.all([
    update(root, "conta-1", (state) => requestDraft(state, "fic-ana", "nossa", TEST_AI).estado),
    update(root, "conta-1", (state) => requestDraft(state, "fic-bruno", "nossa", TEST_AI).estado),
  ]);
  const end = await update(root, "conta-1", (state) => state);
  const phases = Object.fromEntries(end.avaliacoes.map((a) => [a.id, a.fase.tipo]));
  assert.equal(phases["fic-ana"], "aguardando");
  assert.equal(phases["fic-bruno"], "aguardando");
  assert.equal(end.creditos, 2);
});

test("a line break in the reply neither hides the change nor swaps the text", () => {
  const base = {
    id: "rev-nl",
    autor: "Carla",
    estrelas: 4 as const,
    texto: "Bom atendimento\nVoltarei",
    criadaEm: "2026-11-20T12:00:00.000Z",
    respostaGoogle: "Obrigado",
  };
  let state = ingest(EMPTY_STATE, [base]).estado;
  state = markSeen(state).estado;
  state = ingest(state, [{ ...base, texto: "Bom atendimento", respostaGoogle: "Voltarei\nObrigado" }]).estado;
  const saved = state.avaliacoes[0];
  assert.equal(saved.texto, "Bom atendimento");
  assert.equal(saved.respostaGoogle, "Voltarei\nObrigado");
  assert.equal(saved.sinal, "mudou");
});
