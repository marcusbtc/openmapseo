import { translator } from "@/platform/i18n/translator";

import type { Chargeable, WithSource } from "@/features/billing/credits/source";

export type Stars = 1 | 2 | 3 | 4 | 5;
export type AiOrigin = "chave_cliente" | "nossa";
type Signal = "nova" | "mudou" | "visto";
export type PhaseKind = "sem_rascunho" | "aguardando" | "aprovada" | "entregue" | "publicada";

type Phase =
  | { tipo: "sem_rascunho" }
  | { tipo: "aguardando"; texto: string; creditos: 0 | 1; origem: AiOrigin }
  | { tipo: "aprovada"; texto: string; creditos: 0 | 1; origem: AiOrigin }
  | { tipo: "entregue"; texto: string; creditos: 0 | 1; origem: AiOrigin; link: string }
  | { tipo: "publicada"; texto: string; creditos: 0 | 1; origem: AiOrigin; em: string };

export type Review = {
  id: string;
  autor: string;
  estrelas: Stars;
  texto: string;
  criadaEm: string;
  respostaGoogle: string | null;
  sinal: Signal;
  fase: Phase;
};

export type State = {
  avaliacoes: Review[];
  creditos: number;
};

export type ReviewInput = {
  id: string;
  autor: string;
  estrelas: number;
  texto: string;
  criadaEm: string;
  respostaGoogle: string | null;
};

export type Filter = {
  estrelas: Stars[] | null;
  fase: PhaseKind | null;
  changeOnly: boolean;
  onlyUnansweredGoogle: boolean;
};

type FlowError = "nao_encontrada" | "fase_errada";

export type Result = { ok: true; estado: State } | { ok: false; erro: FlowError; estado: State };

export const EMPTY_STATE: State = { avaliacoes: [], creditos: 0 };

export type Writer = WithSource & { escrever: (a: { autor: string; estrelas: Stars }) => string };

export function draftPrice(origin: AiOrigin, by: Chargeable): 0 | 1 {
  if (by.source !== "real") throw new TypeError("fonte");
  return origin === "chave_cliente" ? 0 : 1;
}

export function draftCost(origin: AiOrigin, source: WithSource): 0 | 1 {
  return source.source === "real" ? draftPrice(origin, source) : 0;
}

export function draftText(a: { autor: string; estrelas: Stars }, language?: string): string {
  const t = translator(language, "servidor.rascunho");
  const name = a.autor.trim() || t("cliente");
  if (a.estrelas <= 2) return t("ruim", { name });
  if (a.estrelas === 3) return t("medio", { name });
  return t("bom", { name });
}

export function sampleWriter(language?: string): Writer {
  return { source: "exemplo", escrever: (a) => draftText(a, language) };
}

export const SAMPLE_WRITER: Writer = sampleWriter();

export function linkWhatsapp(phone: string | null, text: string): string {
  const query = encodeURIComponent(text);
  const digits = whatsappNumber(phone);
  if (!digits) return `https://api.whatsapp.com/send?text=${query}`;
  return `https://wa.me/${digits}?text=${query}`;
}

function whatsappNumber(phone: string | null): string {
  const digits = (phone ?? "").replace(/\D/g, "");
  if (digits.startsWith("55") && (digits.length === 12 || digits.length === 13)) return digits;
  if (digits.length === 10 || digits.length === 11) return `55${digits}`;
  return digits;
}

export function notice(state: State): { novas: number; changed: number } {
  let newItems = 0;
  let changed = 0;
  for (const a of state.avaliacoes) {
    if (a.sinal === "nova") newItems += 1;
    if (a.sinal === "mudou") changed += 1;
  }
  return { novas: newItems, changed };
}

export function filter(list: readonly Review[], activeFilter: Filter): Review[] {
  return list.filter((a) => {
    if (activeFilter.estrelas && !activeFilter.estrelas.includes(a.estrelas)) return false;
    if (activeFilter.fase && a.fase.tipo !== activeFilter.fase) return false;
    if (activeFilter.changeOnly && a.sinal === "visto") return false;
    if (activeFilter.onlyUnansweredGoogle && a.respostaGoogle) return false;
    return true;
  });
}

function print(a: { estrelas: Stars; texto: string; respostaGoogle: string | null }): string {
  return JSON.stringify([a.estrelas, a.texto, a.respostaGoogle ?? ""]);
}

function starsOf(value: number): Stars | null {
  if (value === 1 || value === 2 || value === 3 || value === 4 || value === 5) return value;
  return null;
}

function validInput(raw: ReviewInput): Review | null {
  const id = typeof raw.id === "string" ? raw.id.trim() : "";
  const stars = starsOf(raw.estrelas);
  if (!id || !stars) return null;
  const text = typeof raw.texto === "string" ? raw.texto.trim().slice(0, 2000) : "";
  const createdAt = typeof raw.criadaEm === "string" ? raw.criadaEm.trim() : "";
  if (!createdAt) return null;
  const author = typeof raw.autor === "string" && raw.autor.trim() ? raw.autor.trim().slice(0, 120) : "Cliente";
  const response =
    typeof raw.respostaGoogle === "string" && raw.respostaGoogle.trim() ? raw.respostaGoogle.trim().slice(0, 2000) : null;
  return {
    id,
    autor: author,
    estrelas: stars,
    texto: text,
    criadaEm: createdAt,
    respostaGoogle: response,
    sinal: "nova",
    fase: { tipo: "sem_rascunho" },
  };
}

export function ingest(state: State, inputs: readonly ReviewInput[]): Result {
  const reviews = state.avaliacoes.slice();
  const byId = new Map(reviews.map((a, i) => [a.id, i]));
  for (const raw of inputs) {
    const nova = validInput(raw);
    if (!nova) continue;
    const index = byId.get(nova.id);
    if (index === undefined) {
      byId.set(nova.id, reviews.length);
      reviews.push(nova);
      continue;
    }
    const current = reviews[index];
    if (!current) continue;
    if (print(current) === print(nova)) {
      reviews[index] = { ...current, autor: nova.autor, criadaEm: nova.criadaEm };
      continue;
    }
    const phase = current.fase.tipo === "entregue" || current.fase.tipo === "publicada" ? ({ tipo: "sem_rascunho" } as const) : current.fase;
    reviews[index] = {
      ...current,
      autor: nova.autor,
      estrelas: nova.estrelas,
      texto: nova.texto,
      criadaEm: nova.criadaEm,
      respostaGoogle: nova.respostaGoogle,
      sinal: "mudou",
      fase: phase,
    };
  }
  return { ok: true, estado: { avaliacoes: reviews, creditos: state.creditos } };
}

function find(state: State, id: string): Review | undefined {
  return state.avaliacoes.find((a) => a.id === id);
}

function swap(state: State, id: string, nova: Review, extraCredits = 0): Result {
  const reviews = state.avaliacoes.map((a) => (a.id === id ? nova : a));
  return { ok: true, estado: { avaliacoes: reviews, creditos: state.creditos + extraCredits } };
}

export function requestDraft(state: State, id: string, origin: AiOrigin, writer: Writer): Result {
  const current = find(state, id);
  if (!current) return { ok: false, erro: "nao_encontrada", estado: state };
  if (current.fase.tipo === "aguardando") return { ok: true, estado: state };
  if (current.fase.tipo !== "sem_rascunho") return { ok: false, erro: "fase_errada", estado: state };
  const credits = draftCost(origin, writer);
  return swap(
    state,
    id,
    {
      ...current,
      fase: { tipo: "aguardando", texto: writer.escrever(current), creditos: credits, origem: origin },
    },
    credits,
  );
}

export function approve(state: State, id: string): Result {
  const current = find(state, id);
  if (!current) return { ok: false, erro: "nao_encontrada", estado: state };
  if (current.fase.tipo === "aprovada") return { ok: true, estado: state };
  if (current.fase.tipo !== "aguardando") return { ok: false, erro: "fase_errada", estado: state };
  return swap(state, id, {
    ...current,
    fase: { tipo: "aprovada", texto: current.fase.texto, creditos: current.fase.creditos, origem: current.fase.origem },
  });
}

export function reject(state: State, id: string): Result {
  const current = find(state, id);
  if (!current) return { ok: false, erro: "nao_encontrada", estado: state };
  if (current.fase.tipo !== "aguardando") return { ok: false, erro: "fase_errada", estado: state };
  return swap(state, id, { ...current, fase: { tipo: "sem_rascunho" } });
}

export function deliver(state: State, id: string, phone: string | null): Result {
  const current = find(state, id);
  if (!current) return { ok: false, erro: "nao_encontrada", estado: state };
  if (current.fase.tipo === "entregue") return { ok: true, estado: state };
  if (current.fase.tipo !== "aprovada") return { ok: false, erro: "fase_errada", estado: state };
  return swap(state, id, {
    ...current,
    respostaGoogle: current.respostaGoogle,
    fase: {
      tipo: "entregue",
      texto: current.fase.texto,
      creditos: current.fase.creditos,
      origem: current.fase.origem,
      link: linkWhatsapp(phone, current.fase.texto),
    },
  });
}

export function publish(state: State, id: string, text: string, em: string): Result {
  const current = find(state, id);
  if (!current) return { ok: false, erro: "nao_encontrada", estado: state };
  if (current.fase.tipo === "publicada" && current.fase.texto === text) return { ok: true, estado: state };
  if (current.fase.tipo !== "aprovada" && current.fase.tipo !== "entregue") return { ok: false, erro: "fase_errada", estado: state };
  if (current.fase.texto !== text) return { ok: false, erro: "fase_errada", estado: state };
  return swap(state, id, {
    ...current,
    respostaGoogle: text,
    fase: { tipo: "publicada", texto: text, creditos: current.fase.creditos, origem: current.fase.origem, em },
  });
}

export function publishableText(a: Review): string | null {
  return a.fase.tipo === "aprovada" || a.fase.tipo === "entregue" ? a.fase.texto : null;
}

export function markSeen(state: State, ids?: readonly string[]): Result {
  const want = ids ? new Set(ids) : null;
  const reviews = state.avaliacoes.map((a) => {
    if (a.sinal === "visto") return a;
    if (want && !want.has(a.id)) return a;
    return { ...a, sinal: "visto" as const };
  });
  return { ok: true, estado: { avaliacoes: reviews, creditos: state.creditos } };
}

export function analyzeState(raw: unknown): State {
  if (!raw || typeof raw !== "object") return EMPTY_STATE;
  const rawCredits = (raw as { creditos?: unknown }).creditos;
  const credits = typeof rawCredits === "number" && rawCredits >= 0 ? Math.floor(rawCredits) : 0;
  const list = (raw as { avaliacoes?: unknown }).avaliacoes;
  if (!Array.isArray(list)) return { avaliacoes: [], creditos: credits };
  const reviews: Review[] = [];
  for (const item of list) {
    if (!item || typeof item !== "object") continue;
    const read = readReview(item as Record<string, unknown>);
    if (read) reviews.push(read);
  }
  return { avaliacoes: reviews, creditos: credits };
}

function readPhase(raw: unknown): Phase | null {
  if (!raw || typeof raw !== "object") return null;
  const kind = (raw as { tipo?: unknown }).tipo;
  if (kind === "sem_rascunho") return { tipo: "sem_rascunho" };
  if (kind !== "aguardando" && kind !== "aprovada" && kind !== "entregue" && kind !== "publicada") return null;
  const text = (raw as { texto?: unknown }).texto;
  const credits = (raw as { creditos?: unknown }).creditos;
  const origin = (raw as { origem?: unknown }).origem;
  if (typeof text !== "string" || (credits !== 0 && credits !== 1)) return null;
  if (origin !== "chave_cliente" && origin !== "nossa") return null;
  if (kind === "entregue") {
    const link = (raw as { link?: unknown }).link;
    if (typeof link !== "string" || !link.startsWith("https://")) return null;
    return { tipo: "entregue", texto: text, creditos: credits, origem: origin, link };
  }
  if (kind === "publicada") {
    const em = (raw as { em?: unknown }).em;
    if (typeof em !== "string" || !em) return null;
    return { tipo: "publicada", texto: text, creditos: credits, origem: origin, em };
  }
  return { tipo: kind, texto: text, creditos: credits, origem: origin };
}

function readReview(raw: Record<string, unknown>): Review | null {
  const stars = starsOf(typeof raw.estrelas === "number" ? raw.estrelas : 0);
  const phase = readPhase(raw.fase);
  if (typeof raw.id !== "string" || !raw.id || !stars || !phase) return null;
  if (raw.sinal !== "nova" && raw.sinal !== "mudou" && raw.sinal !== "visto") return null;
  if (typeof raw.autor !== "string" || typeof raw.texto !== "string" || typeof raw.criadaEm !== "string") return null;
  const googleResponse = typeof raw.respostaGoogle === "string" ? raw.respostaGoogle : null;
  return {
    id: raw.id,
    autor: raw.autor,
    estrelas: stars,
    texto: raw.texto,
    criadaEm: raw.criadaEm,
    respostaGoogle: googleResponse,
    sinal: raw.sinal,
    fase: phase,
  };
}
