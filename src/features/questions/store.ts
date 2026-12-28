import "server-only";

import { knownCountry } from "@/features/citations/nap";
import { taskStatus } from "@/features/domain/read";
import { chargedWork } from "@/features/gbp/charged-work";
import { readBalance } from "@/features/gbp/balance";
import { creditCharge } from "@/features/gbp/credit-charge";
import { quote } from "@/features/gbp/prices";
import { foldKey } from "@/features/keywords/types";
import { dataForSeoCredentials } from "@/platform/dataforseo/client";
import { callDataForSeoLogged } from "@/platform/dataforseo/logged-call";
import { NO_RESULTS, TASK_READY } from "@/platform/dataforseo/queue";
import { db } from "@/platform/db/db";
import { parseJson } from "@/platform/json";

import { cleanSubject, isQuestionsCountry, questionsRequest, QUOTED_QUESTIONS_COST_MICRO, readQuestions, storedReading, type QuestionsCountry, type QuestionsReading } from "./read";

export const QUESTIONS_ITEM = "questionSearch";
const KEY = /^[A-Za-z0-9_-]{8,64}$/;
const ANSWERED: ReadonlySet<number | null> = new Set([TASK_READY, NO_RESULTS]);
const RECENT = 12;
const ROWS_READ = 60;

export type SavedSearch = { subject: string; country: QuestionsCountry; reading: QuestionsReading; readAt: Date };
export type RecentSearch = Pick<SavedSearch, "subject" | "country" | "readAt">;
export type QuestionsState = { configured: boolean; balance: number; homeCountry: QuestionsCountry | null; current: SavedSearch | null; recent: RecentSearch[] };

export type AskResult =
  | { ok: true; subject: string; country: QuestionsCountry; questions: number; charged: number; repeated: boolean }
  | { ok: false; codigo: "saldo"; balance: number; cost: number }
  | { ok: false; codigo: "assunto" | "invalido" | "sem_acesso" | "em_andamento" | "vazio" | "api" };

export type Wanted = { subject: string | null; country: string | null };

type Row = { subject: string; country: string; readingJson: string; doneAt: Date };

function saved(row: Row): SavedSearch | null {
  const reading = storedReading(parseJson(row.readingJson));
  return reading && isQuestionsCountry(row.country) ? { subject: row.subject, country: row.country, reading, readAt: row.doneAt } : null;
}

async function currentSearch(owner: { accountId: string; profileId: string | null }, { subject, country }: Wanted): Promise<SavedSearch | null> {
  const wanted = cleanSubject(subject);
  const about = wanted ? { subjectKey: foldKey(wanted), ...(isQuestionsCountry(country) ? { country } : {}) } : {};
  const row = await db.questionSearch.findFirst({ where: { ...owner, ...about }, orderBy: { doneAt: "desc" } });
  return row && saved(row);
}

export async function readQuestionsState(accountId: string, profileId: string | null, wanted: Wanted): Promise<QuestionsState> {
  const owner = { accountId, profileId };
  const [profile, balance, current, rows] = await Promise.all([
    profileId ? db.googleProfile.findFirst({ where: { accountId, id: profileId }, select: { phone: true, address: true } }) : null,
    readBalance(accountId),
    currentSearch(owner, wanted),
    db.questionSearch.findMany({ where: owner, orderBy: { doneAt: "desc" }, take: ROWS_READ, select: { subject: true, subjectKey: true, country: true, doneAt: true } }),
  ]);
  const latest = new Map<string, RecentSearch>();
  for (const { subject, subjectKey, country, doneAt } of rows) {
    const key = `${country}:${subjectKey}`;
    if (isQuestionsCountry(country) && !latest.has(key)) latest.set(key, { subject, country, readAt: doneAt });
  }
  const home = knownCountry(profile?.phone ?? null, profile?.address ?? null);
  return { configured: dataForSeoCredentials() !== null, balance, homeCountry: isQuestionsCountry(home) ? home : null, current, recent: [...latest.values()].slice(0, RECENT) };
}

async function search(accountId: string, subject: string, country: QuestionsCountry) {
  const called = await callDataForSeoLogged(accountId, questionsRequest(subject, country), QUOTED_QUESTIONS_COST_MICRO, { ignoreLogFailure: true });
  return { ...called, reading: called.ok ? readQuestions(called.corpo, subject) : null };
}

export async function askAccountQuestions(accountId: string, profileId: string | null, asked: { subject: unknown; country: unknown; key: string }): Promise<AskResult> {
  const { country, key } = asked;
  if (!KEY.test(key) || !isQuestionsCountry(country)) return { ok: false, codigo: "invalido" };
  const subject = cleanSubject(asked.subject);
  if (!subject) return { ok: false, codigo: "assunto" };
  const reference = `questions:${key}` as const;
  const before = await db.questionSearch.findUnique({ where: { accountId_reference: { accountId, reference } } });
  const known = before && saved(before);
  if (known) return { ok: true, subject: known.subject, country: known.country, questions: known.reading.questions.length, charged: 0, repeated: true };
  if (!dataForSeoCredentials()) return { ok: false, codigo: "sem_acesso" };

  return chargedWork(
    creditCharge({ accountId, item: QUESTIONS_ITEM, reference, source: "real" }),
    (refused): AskResult => (refused.code === "repeat" ? { ok: false, codigo: "em_andamento" } : { ok: false, codigo: "saldo", balance: refused.balance, cost: quote(QUESTIONS_ITEM) }),
    async ({ charged }): Promise<AskResult> => {
      const { ok, corpo, costMicroUsd, reading } = await search(accountId, subject, country);
      if (!reading) return { ok: false, codigo: ok && ANSWERED.has(taskStatus(corpo)) ? "vazio" : "api" };
      await db.questionSearch.create({ data: { accountId, profileId, reference, subject, subjectKey: foldKey(subject), country, readingJson: JSON.stringify(reading), credits: charged, costMicroUsd } });
      return { ok: true, subject, country, questions: reading.questions.length, charged, repeated: false };
    },
  ).catch((): AskResult => ({ ok: false, codigo: "api" }));
}
