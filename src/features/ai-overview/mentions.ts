import { normal, type AiReading } from "./read";

export type Sentiment = "positive" | "neutral" | "negative";

export const SENTIMENTS = ["positive", "neutral", "negative"] as const satisfies readonly Sentiment[];

const STOP = new Set(["de", "da", "do", "das", "dos", "e", "the", "of", "and", "y", "del", "la", "el", "los", "las", "em", "in", "a", "o", "an", "at", "en"]);
const GENERIC = new Set([
  "clinica",
  "clinicas",
  "centro",
  "consultorio",
  "dr",
  "dra",
  "doutor",
  "doutora",
  "studio",
  "estudio",
  "loja",
  "store",
  "shop",
  "restaurante",
  "restaurant",
  "cafe",
  "bar",
  "clinic",
  "center",
  "centre",
  "instituto",
  "institute",
  "grupo",
  "group",
]);
const SUFFIX = new Set(["ltda", "me", "eireli", "epp", "sa", "sas", "srl", "inc", "llc", "ltd"]);

function words(text: string): string[] {
  return normal(text).split(" ").filter(Boolean);
}

function distinctive(name: string): string[] {
  return words(name).filter((w) => !STOP.has(w) && !GENERIC.has(w) && !SUFFIX.has(w));
}

export function sameBusiness(a: string, b: string): boolean {
  const ta = distinctive(a);
  const tb = distinctive(b);
  if (!ta.length || !tb.length) return normal(a) === normal(b) && normal(a).length > 0;
  const [small, large] = ta.length <= tb.length ? [ta, tb] : [tb, ta];
  const largeSet = new Set(large);
  const shared = small.filter((w) => largeSet.has(w)).length;
  if (shared === small.length) return small.length >= 2 || (small[0]!.length >= 4 && small[0] === large[0]);
  return shared / new Set([...ta, ...tb]).size >= 0.6;
}

function firstIndex(name: string, tokens: readonly string[]): number {
  const full = words(name).filter((w) => !SUFFIX.has(w));
  const own = distinctive(name);
  if (!full.length) return -1;
  for (let i = 0; i + full.length <= tokens.length; i += 1) if (full.every((w, k) => tokens[i + k] === w)) return i;
  if (!own.length) return -1;
  const generic = new Set(words(name).filter((w) => GENERIC.has(w)));
  for (let i = 0; i < tokens.length; i += 1) {
    if (tokens[i] !== own[0]) continue;
    if (own.length === 1) return own[0]!.length >= 4 ? i : -1;
    const window = tokens.slice(Math.max(0, i - 2), i + 4);
    const hits = own.filter((w) => window.includes(w)).length;
    if (hits >= 2 || (i > 0 && generic.has(tokens[i - 1]!))) return i;
  }
  return -1;
}

export type AnswerAnalysis = { mentions: string[]; position: number | null; sentiment: Sentiment | null; sentence: string | null };

export function analyzeAnswer(input: { text: string; others: readonly string[]; business: string; known: readonly string[] }): AnswerAnalysis {
  const tokens = words(input.text);
  const candidates = [...input.others, ...input.known];
  const found: Array<{ name: string; at: number }> = [];
  for (const [order, raw] of candidates.entries()) {
    const name = raw.replace(/\s+/g, " ").trim();
    if (!name || sameBusiness(name, input.business)) continue;
    const at = firstIndex(name, tokens);
    const fromList = order < input.others.length;
    if (at < 0 && !fromList) continue;
    const position = at < 0 ? Number.MAX_SAFE_INTEGER - (candidates.length - order) : at;
    const same = found.find((f) => sameBusiness(f.name, name));
    if (same) {
      if (!fromList && input.known.some((k) => k === name)) same.name = name;
      same.at = Math.min(same.at, position);
      continue;
    }
    found.push({ name, at: position });
  }
  found.sort((a, b) => a.at - b.at);
  const ours = ownIndex(input.business, input.others, tokens);
  if (ours < 0) return { mentions: found.map((f) => f.name), position: null, sentiment: null, sentence: null };
  const sentence = sentenceWith(input.text, input.business, input.others);
  return {
    mentions: found.map((f) => f.name),
    position: found.filter((f) => f.at < ours).length + 1,
    sentiment: sentence ? sentimentOf(sentence) : "neutral",
    sentence,
  };
}

function ownIndex(business: string, others: readonly string[], tokens: readonly string[]): number {
  const direct = firstIndex(business, tokens);
  if (direct >= 0) return direct;
  const forms = [business.split(/\s[-–—|·:]\s|\s\(/)[0] ?? business];
  for (const form of forms) {
    const at = firstIndex(form, tokens);
    if (at >= 0) return at;
  }
  for (let i = 0; i < tokens.length; i += 1) {
    for (const span of [1, 2, 3, 4]) {
      const piece = tokens.slice(i, i + span).join(" ");
      if (piece && sameBusiness(piece, business) && distinctive(piece).length > 0) return i;
    }
  }
  return others.some((o) => sameBusiness(o, business)) ? Number.MAX_SAFE_INTEGER : -1;
}

function sentenceWith(text: string, business: string, others: readonly string[]): string | null {
  const sentences = text
    .replace(/\*\*/g, "")
    .split(/(?<=[.!?])\s+|\n+/)
    .map((s) => s.trim())
    .filter(Boolean);
  const hit = sentences.find((s) => ownIndex(business, [], words(s)) >= 0) ?? sentences.find((s) => others.some((o) => sameBusiness(o, business) && normal(s).includes(normal(o))));
  return hit ? hit.slice(0, 400) : null;
}

const POSITIVE = [
  "best",
  "top",
  "excellent",
  "great",
  "recommended",
  "recommend",
  "trusted",
  "reliable",
  "renowned",
  "praised",
  "popular",
  "leading",
  "highly rated",
  "well rated",
  "well reviewed",
  "melhor",
  "melhores",
  "excelente",
  "otima",
  "otimo",
  "recomendada",
  "recomendado",
  "recomendo",
  "bem avaliada",
  "bem avaliado",
  "referencia",
  "confiavel",
  "renomada",
  "renomado",
  "destaque",
  "mejor",
  "mejores",
  "recomendable",
  "bien valorada",
  "bien valorado",
  "confiable",
  "destacada",
  "destacado",
  "fuerte",
  "fortes",
  "forte",
  "strong",
];

const NEGATIVE = [
  "complaint",
  "complaints",
  "poor",
  "bad",
  "worst",
  "avoid",
  "slow",
  "delay",
  "delays",
  "rude",
  "problem",
  "problems",
  "issues",
  "negative",
  "reclamacao",
  "reclamacoes",
  "ruim",
  "pior",
  "evite",
  "evitar",
  "demora",
  "atraso",
  "atrasos",
  "problema",
  "problemas",
  "negativas",
  "mal avaliada",
  "mal avaliado",
  "queja",
  "quejas",
  "mala",
  "malo",
  "peor",
  "retraso",
  "retrasos",
  "mala atencion",
];

const NEGATORS = new Set(["nao", "not", "no", "nunca", "never", "sem", "without", "sin", "nem", "isnt", "aren"]);

function hits(tokens: readonly string[], phrases: readonly string[]): number[] {
  const at: number[] = [];
  for (const phrase of phrases) {
    const parts = phrase.split(" ");
    for (let i = 0; i + parts.length <= tokens.length; i += 1) if (parts.every((p, k) => tokens[i + k] === p)) at.push(i);
  }
  return at;
}

export function sentimentOf(sentence: string): Sentiment {
  const tokens = words(sentence);
  const negated = (i: number) => tokens.slice(Math.max(0, i - 3), i).some((w) => NEGATORS.has(w));
  let score = 0;
  for (const i of hits(tokens, POSITIVE)) score += negated(i) ? -1 : 1;
  for (const i of hits(tokens, NEGATIVE)) score += negated(i) ? 1 : -1;
  if (score > 0) return "positive";
  if (score < 0) return "negative";
  return "neutral";
}

export type VoiceShare = { name: string; answers: number; percent: number; you: boolean };

export function shareOfVoice(answers: ReadonlyArray<{ cited: boolean; mentions: readonly string[] }>, business: string, limit = 10): VoiceShare[] {
  if (!answers.length) return [];
  const rows: VoiceShare[] = [{ name: business, answers: answers.filter((a) => a.cited).length, percent: 0, you: true }];
  for (const answer of answers) {
    const seen: VoiceShare[] = [];
    for (const name of answer.mentions) {
      const row = rows.find((r) => !r.you && sameBusiness(r.name, name)) ?? null;
      if (row && seen.includes(row)) continue;
      if (row) {
        row.answers += 1;
        seen.push(row);
        continue;
      }
      const added = { name, answers: 1, percent: 0, you: false };
      rows.push(added);
      seen.push(added);
    }
  }
  for (const row of rows) row.percent = Math.round((row.answers / answers.length) * 100);
  return rows
    .filter((r) => r.answers > 0)
    .sort((a, b) => b.answers - a.answers || Number(b.you) - Number(a.you) || a.name.localeCompare(b.name))
    .slice(0, limit);
}

export function withAnalysis(reading: AiReading, business: string, known: readonly string[]): AiReading {
  if (!reading.hasAnswer) return { ...reading, mentions: [], position: null, sentiment: null, sentence: null };
  const found = analyzeAnswer({ text: reading.text, others: reading.others, business, known });
  const cited = reading.cited || found.position !== null;
  const position = found.position ?? (cited ? found.mentions.length + 1 : null);
  const sentiment = found.sentiment ?? (cited ? "neutral" : null);
  const others = reading.others.filter((name) => !sameBusiness(name, business));
  return { ...reading, others, cited, mentions: found.mentions, position, sentiment, sentence: found.sentence };
}
