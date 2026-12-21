import assert from "node:assert/strict";
import test from "node:test";

import { translator } from "@/platform/i18n/translator";

import { analyzeState, approve, EMPTY_STATE, ingest, requestDraft, publish, draftText, publishableText, type Writer, type State, type Result } from "./machine";
import { errorKey } from "./ui";

const IA: Writer = { source: "real", escrever: draftText };
const NAME = "accounts/1/locations/2/reviews/abc";
const EM = "2026-12-13T00:00:00.000Z";

function after(r: Result): State {
  assert.equal(r.ok, true);
  return r.estado;
}

function withApproved(): State {
  let e = after(ingest(EMPTY_STATE, [{ id: NAME, autor: "Bruno", estrelas: 2, texto: "Demorou.", criadaEm: EM, respostaGoogle: null }]));
  e = after(requestDraft(e, NAME, "nossa", IA));
  return after(approve(e, NAME));
}

test("only publishes the approved text, and the reply on Google becomes that text", () => {
  let e = after(ingest(EMPTY_STATE, [{ id: NAME, autor: "Bruno", estrelas: 2, texto: "Demorou.", criadaEm: EM, respostaGoogle: null }]));
  assert.equal(publish(e, NAME, "x", EM).ok, false);
  e = after(requestDraft(e, NAME, "nossa", IA));
  const waiting = e.avaliacoes[0]!;
  assert.equal(publishableText(waiting), null);
  assert.equal(publish(e, NAME, waiting.fase.tipo === "aguardando" ? waiting.fase.texto : "", EM).ok, false);

  e = after(approve(e, NAME));
  const text = publishableText(e.avaliacoes[0]!);
  assert.ok(text);
  const other = publish(e, NAME, `${text} editado`, EM);
  assert.equal(other.ok, false);

  e = after(publish(e, NAME, text, EM));
  const a = e.avaliacoes[0]!;
  assert.equal(a.fase.tipo, "publicada");
  assert.equal(a.respostaGoogle, text);
  assert.equal(e.creditos, 1);
  assert.deepEqual(after(publish(e, NAME, text, "2027-01-01T00:00:00.000Z")), e);
  assert.equal(publishableText(a), null);
});

test("a reply stored in the old WhatsApp stage loads as approved and can still be published", () => {
  const stored = { creditos: 1, avaliacoes: [{ id: NAME, autor: "Bruno", estrelas: 2, texto: "Demorou.", criadaEm: EM, respostaGoogle: null, sinal: "visto", fase: { tipo: "entregue", texto: "Sorry, Bruno.", creditos: 1, origem: "nossa", link: "https://wa.me/5541999990000?text=Sorry" } }] };
  let e = analyzeState(stored);
  assert.deepEqual(e.avaliacoes[0]!.fase, { tipo: "aprovada", texto: "Sorry, Bruno.", creditos: 1, origem: "nossa" });
  e = after(publish(e, NAME, publishableText(e.avaliacoes[0]!)!, EM));
  assert.equal(e.avaliacoes[0]!.fase.tipo, "publicada");
  assert.equal(e.avaliacoes[0]!.respostaGoogle, "Sorry, Bruno.");
});

test("the next Google search with the same reply flags no change; a reply changed on Google resets the phase", () => {
  const approved = withApproved();
  const text = publishableText(approved.avaliacoes[0]!)!;
  const e = after(publish(approved, NAME, text, EM));
  const seen = { ...e, avaliacoes: e.avaliacoes.map((a) => ({ ...a, sinal: "visto" as const })) };
  const same = after(ingest(seen, [{ id: NAME, autor: "Bruno", estrelas: 2, texto: "Demorou.", criadaEm: EM, respostaGoogle: text }]));
  assert.equal(same.avaliacoes[0]!.sinal, "visto");
  assert.equal(same.avaliacoes[0]!.fase.tipo, "publicada");

  const swapped = after(ingest(seen, [{ id: NAME, autor: "Bruno", estrelas: 2, texto: "Demorou.", criadaEm: EM, respostaGoogle: "Outra resposta." }]));
  assert.equal(swapped.avaliacoes[0]!.sinal, "mudou");
  assert.equal(swapped.avaliacoes[0]!.fase.tipo, "sem_rascunho");
});

test("the published phase survives the archive", () => {
  const approved = withApproved();
  const e = after(publish(approved, NAME, publishableText(approved.avaliacoes[0]!)!, EM));
  assert.deepEqual(analyzeState(JSON.parse(JSON.stringify(e))), e);
  const without = JSON.parse(JSON.stringify(e));
  delete without.avaliacoes[0].fase.em;
  assert.equal(analyzeState(without).avaliacoes.length, 0);
});

test("action errors become sentences; an odd code does not show raw", () => {
  assert.equal(errorKey(undefined), null);
  assert.equal(errorKey("fase"), "errors.fase");
  assert.equal(errorKey("g_token"), "errors.g_token");
  assert.equal(errorKey("<script>"), "errors.g_indisponivel");
  assert.equal(errorKey("toString"), "errors.g_indisponivel");
  for (const language of ["en", "pt-BR", "es"]) {
    const t = translator(language, "app.reviews");
    for (const code of ["fase", "saldo", "ia", "dono", "g_token", "g_permissao", "g_api_desligada", "g_limite", "g_recusado", "g_nao_encontrado", "g_indisponivel"]) {
      assert.ok(t(errorKey(code)!).length > 10, `${language} ${code}`);
    }
  }
});
