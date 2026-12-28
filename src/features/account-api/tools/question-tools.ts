import "server-only";

import { z } from "zod";

import { defineAction, type AccountAction } from "@/features/account-api/action";
import { PRICE_NOTE, priceOf } from "@/features/account-api/price-text";
import { charge, country, idempotencyKey, iso, isoDate, keyOf, profileId, profileOrMain, unwrap, upper } from "@/features/account-api/shared";
import { quote } from "@/features/gbp/prices";
import { searchIntent, SEARCH_INTENTS } from "@/features/keywords/intent";
import { readIntent, SUBJECT_INTENTS } from "@/features/questions/intent";
import { QUESTIONS_COUNTRY_LIST } from "@/features/questions/read";
import { askAccountQuestions, QUESTIONS_ITEM, readQuestionsState, type SavedSearch } from "@/features/questions/store";

const COUNTRIES = QUESTIONS_COUNTRY_LIST.join(", ");
const page = z.object({ domain: z.string(), url: z.string().nullable(), title: z.string().nullable() });

const searched = z.object({
  subject: z.string(),
  country: z.string(),
  readAt: isoDate,
  intent: z.enum([...SUBJECT_INTENTS, "mixed"]).describe("What most people want: buy, visit (a place near them), compare, learn, or mixed when no signal wins. The app works it out from what Google shows for the subject."),
  questions: z.array(z.object({ text: z.string(), intent: z.enum(SEARCH_INTENTS), answer: z.string().nullable(), source: page.nullable().describe("The page the answer comes from.") })).describe("People also ask on Google."),
  relatedSearches: z.array(z.string()),
  aiAnswer: z.object({ text: z.string(), sources: z.array(page) }).nullable().describe("null when Google writes no AI answer."),
  pages: z.array(page).describe("The first organic results, in order."),
});

function searchView({ subject, country, reading, readAt }: SavedSearch) {
  return {
    subject,
    country,
    readAt: iso(readAt),
    intent: readIntent(subject, reading).intent,
    questions: reading.questions.map(({ text, answer, source }) => ({ text, intent: searchIntent(text), answer, source })),
    relatedSearches: reading.searches,
    aiAnswer: reading.answer,
    pages: reading.pages,
  };
}

const text = (value: unknown) => (typeof value === "string" ? value : null);

const getQuestions = defineAction({
  name: "get_questions",
  description: "What people ask Google about a subject, from a search done before: questions with answers, related searches, what people want, the AI answer and the first pages. Omit subject for the latest search. Any subject, not only local business.",
  scope: "read",
  path: "/questions",
  input: z.object({ subject: z.string().min(1).max(200).optional().describe("A subject searched before."), country: country.optional(), profile_id: profileId }),
  output: z.object({
    configured: z.boolean().describe("false when this server cannot run new searches."),
    credits: z.number().describe("What run_question_search costs."),
    current: searched.nullable().describe("null when this subject was not searched yet."),
    recent: z.array(z.object({ subject: z.string(), country: z.string(), readAt: isoDate })),
  }),
  async run({ accountId }, args) {
    const state = await readQuestionsState(accountId, await profileOrMain(accountId, args), { subject: text(args.subject), country: args.country === undefined ? null : upper(args.country) });
    return {
      configured: state.configured,
      credits: quote(QUESTIONS_ITEM),
      current: state.current && searchView(state.current),
      recent: state.recent.map(({ subject, country, readAt }) => ({ subject, country, readAt: iso(readAt) })),
    };
  },
});

const runQuestionSearch = defineAction({
  name: "run_question_search",
  description: `Search Google for any subject and store the questions people ask, related searches, the AI answer and the first pages. Costs ${priceOf(QUESTIONS_ITEM)}. ${PRICE_NOTE} Nothing is charged when Google shows no questions and no related searches. Read the result with get_questions. Countries: ${COUNTRIES}.`,
  scope: "run",
  path: "/questions",
  idempotency: "native",
  input: z.object({ subject: z.string().min(2).max(120).describe("The words people type, for example how to clean a couch."), country, profile_id: profileId, idempotency_key: idempotencyKey }),
  output: z.object({ subject: z.string(), country: z.string(), questions: z.number().describe("How many questions were found."), ...charge }),
  async run({ accountId }, args) {
    const done = unwrap(await askAccountQuestions(accountId, await profileOrMain(accountId, args), { subject: args.subject, country: upper(args.country), key: keyOf(args) }));
    return { subject: done.subject, country: done.country, questions: done.questions, creditsCharged: done.charged, repeated: done.repeated };
  },
});

export const QUESTION_ACTIONS: AccountAction[] = [getQuestions, runQuestionSearch];
