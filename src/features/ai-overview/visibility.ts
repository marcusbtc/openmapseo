import { shareOfVoice, type VoiceShare } from "./mentions";
import { AI_ENGINES, sameSite, type AiReading, type MotorIa, type VerifiedRow } from "./read";

const MAX_FOCUS = 3;
const MAX_FOUND = 2;
const MAX_RIVALS = 2;
const MAX_VOICES = 5;
const MAX_SOURCES = 5;
const MAX_TEXT = 2_500;
const ALL = Number.MAX_SAFE_INTEGER;

export type Mark = "named" | "absent" | "silent";

export type Answer = { search: string; engine: MotorIa; when: Date; reading: AiReading; mark: Mark; citedBefore: boolean | null };

function markOf(reading: AiReading): Mark {
  if (!reading.hasAnswer) return "silent";
  return reading.cited ? "named" : "absent";
}

function shortened(reading: AiReading): AiReading {
  return reading.text.length > MAX_TEXT ? { ...reading, text: `${reading.text.slice(0, MAX_TEXT).trimEnd()}…` } : reading;
}

export function answersOf(rows: readonly VerifiedRow[]): Answer[] {
  return rows.flatMap((row) => (row.ok && row.leitura ? [{ search: row.busca, engine: row.motor, when: row.feitaEm, reading: shortened(row.leitura), mark: markOf(row.leitura), citedBefore: row.citedBefore ?? null }] : []));
}

const named = (answers: readonly Answer[]) => answers.filter((answer) => answer.mark === "named");
const answered = (answers: readonly Answer[]) => answers.filter((answer) => answer.mark !== "silent");

export type Score = { named: number; answered: number };

function scoreOf(answers: readonly Answer[]): Score {
  return { named: named(answers).length, answered: answered(answers).length };
}

export type Question = Score & { search: string; answers: Answer[] };

export function questionsOf(answers: readonly Answer[]): Question[] {
  const groups = new Map<string, Answer[]>();
  for (const answer of answers) {
    const key = answer.search.toLowerCase();
    groups.set(key, [...(groups.get(key) ?? []), answer]);
  }
  return [...groups.values()]
    .map((group) => ({ search: group[0]!.search, answers: group.sort((a, b) => AI_ENGINES.indexOf(a.engine) - AI_ENGINES.indexOf(b.engine)), ...scoreOf(group) }))
    .sort((a, b) => b.named - a.named || b.answered - a.answered || a.search.localeCompare(b.search));
}

export type EngineScore = Score & { engine: MotorIa };

export function engineScores(answers: readonly Answer[]): EngineScore[] {
  return AI_ENGINES.flatMap((engine) => {
    const own = answers.filter((answer) => answer.engine === engine);
    return own.length ? [{ engine, ...scoreOf(own) }] : [];
  });
}

export type Visibility = Score & { silent: number; first: number; fromSite: number; gained: number | null; lastAt: Date };

export function visibilityOf(answers: readonly Answer[]): Visibility {
  const compared = answers.filter((answer) => answer.citedBefore !== null);
  return {
    ...scoreOf(answers),
    silent: answers.filter((answer) => answer.mark === "silent").length,
    first: named(answers).filter((answer) => answer.reading.position === 1).length,
    fromSite: answers.filter((answer) => answer.reading.siteIsSource).length,
    gained: compared.length ? named(compared).length - compared.filter((answer) => answer.citedBefore).length : null,
    lastAt: new Date(Math.max(...answers.map((answer) => answer.when.getTime()))),
  };
}

function voicesOf(answers: readonly Answer[], business: string, limit: number): VoiceShare[] {
  const read = answered(answers).flatMap(({ reading }) => (reading.mentions ? [{ cited: reading.cited, mentions: reading.mentions }] : []));
  return shareOfVoice(read, business, limit);
}

export function leadingVoices(answers: readonly Answer[], business: string): VoiceShare[] {
  const all = voicesOf(answers, business, ALL);
  if (!all.length) return [];
  const you = all.find((voice) => voice.you) ?? { name: business, answers: 0, percent: 0, you: true };
  const leading = all.slice(0, MAX_VOICES);
  return leading.includes(you) ? leading : [...leading.slice(0, MAX_VOICES - 1), you];
}

export type SourceShare = { domain: string; answers: number; yours: boolean };

export function leadingSources(answers: readonly Answer[], site: string | null): SourceShare[] {
  const counts = new Map<string, number>();
  for (const { reading } of answers) for (const { domain } of reading.sources) counts.set(domain, (counts.get(domain) ?? 0) + 1);
  return [...counts]
    .map(([domain, count]) => ({ domain, answers: count, yours: sameSite(domain, site) }))
    .sort((a, b) => b.answers - a.answers || a.domain.localeCompare(b.domain))
    .slice(0, MAX_SOURCES);
}

export const TIPS = ["prices", "words", "reviews", "posts"] as const;
export type Tip = (typeof TIPS)[number];

export type Focus =
  | { kind: "lost"; search: string; engines: MotorIa[]; rivals: string[] }
  | { kind: "absent"; search: string; rivals: string[] }
  | { kind: "site" }
  | { kind: "tip"; tip: Tip };

export function focusOf(answers: readonly Answer[], business: string): Focus[] {
  const questions = questionsOf(answers);
  const rivals = (question: Question) =>
    voicesOf(question.answers, business, ALL)
      .filter((voice) => !voice.you)
      .slice(0, MAX_RIVALS)
      .map((voice) => voice.name);
  const dropped = (question: Question) => question.answers.filter((answer) => answer.mark === "absent" && answer.citedBefore);

  const lost = questions.filter((question) => dropped(question).length).sort((a, b) => dropped(b).length - dropped(a).length)[0];
  const absent = questions.find((question) => question !== lost && question.answered > 0 && question.named === 0);
  const { named: times, fromSite } = visibilityOf(answers);

  const found: Focus[] = [];
  if (lost) found.push({ kind: "lost", search: lost.search, engines: dropped(lost).map((answer) => answer.engine), rivals: rivals(lost) });
  if (absent) found.push({ kind: "absent", search: absent.search, rivals: rivals(absent) });
  if (times > 0 && fromSite === 0) found.push({ kind: "site" });

  const chosen = found.slice(0, MAX_FOUND);
  const tips = TIPS.filter((tip) => tip !== "posts" || !chosen.some((focus) => focus.kind === "absent"));
  return [...chosen, ...tips.map((tip): Focus => ({ kind: "tip", tip }))].slice(0, MAX_FOCUS);
}
