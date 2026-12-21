import assert from "node:assert/strict";
import { mkdtemp } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { FICTIONAL_REVIEWS } from "./fiction";
import { update, store } from "./store";
import { EMPTY_STATE, ingest, markSeen, requestDraft, draftText, type Writer } from "./machine";

const TEST_AI: Writer = { source: "real", escrever: draftText };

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
