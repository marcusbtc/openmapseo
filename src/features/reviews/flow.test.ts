import assert from "node:assert/strict";
import { mkdtemp, readFile } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import test from "node:test";

import { FICTIONAL_REVIEWS } from "./fiction";
import { store, readFrom } from "./store";
import {
  approve,
  draftCost,
  sampleWriter,
  EMPTY_STATE,
  filter,
  ingest,
  markSeen,
  requestDraft,
  draftPrice,
  reject,
  draftText,
  type Writer,
  type State,
} from "./machine";

const TEST_AI: Writer = { source: "real", escrever: draftText };
const SAMPLE_WRITER = sampleWriter();

const signalsOf = (state: State) => state.avaliacoes.map((a) => a.sinal);

function stateAfter(r: { ok: boolean; estado: State }): State {
  assert.equal(r.ok, true);
  return r.estado;
}

test("a real-source draft costs 0 with the client's key and 1 with ours", () => {
  assert.equal(draftPrice("chave_cliente", TEST_AI), 0);
  assert.equal(draftPrice("nossa", TEST_AI), 1);
  assert.equal(draftCost("nossa", TEST_AI), 1);
});

test("a sample draft does not debit credit, with or without the client's key", () => {
  assert.equal(draftCost("nossa", SAMPLE_WRITER), 0);
  assert.equal(draftCost("chave_cliente", SAMPLE_WRITER), 0);
  // @ts-expect-error cobrar por texto de exemplo não compila
  assert.throws(() => draftPrice("nossa", SAMPLE_WRITER), TypeError);

  let state = stateAfter(ingest(EMPTY_STATE, FICTIONAL_REVIEWS));
  state = stateAfter(requestDraft(state, "fic-bruno", "nossa", SAMPLE_WRITER));
  state = stateAfter(requestDraft(state, "fic-ana", "chave_cliente", SAMPLE_WRITER));
  assert.equal(state.creditos, 0);
  const bruno = state.avaliacoes.find((a) => a.id === "fic-bruno")?.fase;
  assert.equal(bruno?.tipo, "aguardando");
  if (bruno?.tipo === "aguardando") {
    assert.equal(bruno.creditos, 0);
    assert.match(bruno.texto, /Bruno/);
  }
});

test("the monitor marks a new review, filters and flags the change", () => {
  const loaded = stateAfter(ingest(EMPTY_STATE, FICTIONAL_REVIEWS));
  assert.equal(loaded.avaliacoes.length, 3);
  assert.equal(loaded.creditos, 0);
  assert.deepEqual(signalsOf(loaded), ["nova", "nova", "nova"]);
  assert.deepEqual(
    filter(loaded.avaliacoes, { estrelas: [2], fase: null, changeOnly: false, onlyUnansweredGoogle: false }).map((a) => a.id),
    ["fic-bruno"],
  );
  assert.deepEqual(
    filter(loaded.avaliacoes, { estrelas: null, fase: null, changeOnly: true, onlyUnansweredGoogle: false }).map((a) => a.id),
    ["fic-ana", "fic-bruno", "fic-carla"],
  );
  assert.deepEqual(
    filter(loaded.avaliacoes, { estrelas: null, fase: null, changeOnly: false, onlyUnansweredGoogle: true }).map((a) => a.id),
    ["fic-ana", "fic-bruno"],
  );

  const again = stateAfter(ingest(loaded, FICTIONAL_REVIEWS));
  assert.equal(again.avaliacoes.length, 3);

  const newBruno = FICTIONAL_REVIEWS.map((a) =>
    a.id === "fic-bruno" ? { ...a, texto: "Voltei e a espera continuou longa." } : a,
  );
  const changed = stateAfter(ingest(again, newBruno));
  const bruno = changed.avaliacoes.find((a) => a.id === "fic-bruno");
  assert.equal(bruno?.sinal, "mudou");
  assert.equal(bruno?.texto, "Voltei e a espera continuou longa.");
  assert.equal(bruno?.fase.tipo, "sem_rascunho");
  assert.deepEqual(signalsOf(changed), ["nova", "mudou", "nova"]);
  const views = stateAfter(markSeen(changed));
  assert.deepEqual(signalsOf(views), ["visto", "visto", "visto"]);
  const third = FICTIONAL_REVIEWS.map((a) =>
    a.id === "fic-bruno" ? { ...a, texto: "A terceira visita também demorou." } : a,
  );
  const other = stateAfter(ingest(views, third));
  assert.equal(other.avaliacoes.find((a) => a.id === "fic-bruno")?.sinal, "mudou");
  assert.equal(other.avaliacoes.find((a) => a.id === "fic-ana")?.sinal, "visto");
});

test("a draft waits for approval and approving does not publish on Google", () => {
  let state = stateAfter(ingest(EMPTY_STATE, FICTIONAL_REVIEWS));
  const googleResponseBefore = state.avaliacoes.find((a) => a.id === "fic-bruno")?.respostaGoogle ?? null;

  const early = approve(state, "fic-bruno");
  assert.equal(early.ok, false);
  if (!early.ok) assert.equal(early.erro, "fase_errada");
  assert.equal(early.estado.avaliacoes.find((a) => a.id === "fic-bruno")?.fase.tipo, "sem_rascunho");

  state = stateAfter(requestDraft(state, "fic-bruno", "nossa", TEST_AI));
  assert.equal(state.creditos, 1);
  const waiting = state.avaliacoes.find((a) => a.id === "fic-bruno")?.fase;
  assert.equal(waiting?.tipo, "aguardando");
  if (waiting?.tipo === "aguardando") {
    assert.equal(waiting.creditos, 1);
    assert.equal(waiting.origem, "nossa");
    assert.match(waiting.texto, /Bruno/);
    assert.doesNotMatch(waiting.texto, /https?:|www\.|\d{8,}/);
  }

  state = stateAfter(requestDraft(state, "fic-bruno", "nossa", TEST_AI));
  assert.equal(state.creditos, 1);

  state = stateAfter(requestDraft(state, "fic-ana", "chave_cliente", TEST_AI));
  assert.equal(state.creditos, 1);
  const ana = state.avaliacoes.find((a) => a.id === "fic-ana")?.fase;
  assert.equal(ana?.tipo, "aguardando");
  if (ana?.tipo === "aguardando") assert.equal(ana.creditos, 0);

  state = stateAfter(approve(state, "fic-bruno"));
  state = stateAfter(approve(state, "fic-bruno"));
  assert.equal(state.avaliacoes.find((a) => a.id === "fic-bruno")?.fase.tipo, "aprovada");
  assert.deepEqual(
    filter(state.avaliacoes, { estrelas: null, fase: "aprovada", changeOnly: false, onlyUnansweredGoogle: false }).map((a) => a.id),
    ["fic-bruno"],
  );
  assert.equal(state.avaliacoes.find((a) => a.id === "fic-bruno")?.respostaGoogle, googleResponseBefore);

  const lateRejection = reject(stateAfter(approve(state, "fic-ana")), "fic-ana");
  assert.equal(lateRejection.ok, false);
  const soAna = stateAfter(ingest(EMPTY_STATE, FICTIONAL_REVIEWS));
  const comAna = stateAfter(requestDraft(soAna, "fic-ana", "chave_cliente", TEST_AI));
  const rejected = stateAfter(reject(comAna, "fic-ana"));
  assert.equal(rejected.avaliacoes.find((a) => a.id === "fic-ana")?.fase.tipo, "sem_rascunho");
  assert.equal(rejected.creditos, 0);
  const again = stateAfter(requestDraft(rejected, "fic-ana", "nossa", TEST_AI));
  assert.equal(again.creditos, 1);
});

test("invalid input does not get into the list", () => {
  const r = ingest(EMPTY_STATE, [
    { id: "", autor: "Sem id", estrelas: 5, texto: "oi", criadaEm: "2026-11-01T00:00:00.000Z", respostaGoogle: null },
    { id: "ruim", autor: "Ruim", estrelas: 0, texto: "oi", criadaEm: "2026-11-01T00:00:00.000Z", respostaGoogle: null },
    { id: "ok", autor: "Ok", estrelas: 3, texto: "Serviço no meio do caminho.", criadaEm: "2026-11-01T00:00:00.000Z", respostaGoogle: null },
  ]);
  const state = stateAfter(r);
  assert.deepEqual(state.avaliacoes.map((a) => a.id), ["ok"]);
});

test("the store writes and reads the same state", async () => {
  const root = await mkdtemp(path.join(tmpdir(), "avaliacoes-"));
  const state = stateAfter(ingest(EMPTY_STATE, FICTIONAL_REVIEWS));
  await store(root, "conta-1", state);
  await store(root, "conta-1", state);
  const read = await readFrom(root, "conta-1");
  assert.equal(read.avaliacoes.length, 3);
  assert.equal(read.creditos, 0);
  const file = await readFile(path.join(root, "conta-1.json"), "utf8");
  assert.equal(file.includes("fic-ana"), true);
  await assert.rejects(() => store(root, "../fora", state));
});
