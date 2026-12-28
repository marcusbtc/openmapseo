import { searchIntent, type SearchIntent } from "@/features/keywords/intent";

import type { QuestionsReading } from "./read";

export const SUBJECT_INTENTS = ["buy", "visit", "compare", "learn"] as const;
export type SubjectIntent = (typeof SUBJECT_INTENTS)[number];

export type Reason = { kind: "words" | "ads" | "products" | "places" | "direct" | "answer" | "titles" | "questions"; intent: SubjectIntent; count: number };
export type SubjectReading = { intent: SubjectIntent | "mixed"; reasons: Reason[] };

const WEIGHT: Record<Reason["kind"], number> = { words: 4, products: 3, places: 3, ads: 2, direct: 2, titles: 2, questions: 1, answer: 1 };
const TITLES_THAT_AGREE = 3;

const isKnown = (intent: SearchIntent): intent is Exclude<SearchIntent, "broad"> => intent !== "broad";

function reasonsOf(subject: string, { boxes, answer, pages, questions }: QuestionsReading): Reason[] {
  const inWords = searchIntent(subject);
  const titles = pages.map((page) => searchIntent(page.title ?? ""));
  const agreed = (["buy", "compare", "learn"] as const).map((intent): Reason => ({ kind: "titles", intent, count: titles.filter((title) => title === intent).length }));
  const all: Reason[] = [
    ...(isKnown(inWords) ? [{ kind: "words", intent: inWords, count: 1 } as const] : []),
    { kind: "products", intent: "buy", count: boxes.products },
    { kind: "ads", intent: "buy", count: boxes.ads },
    { kind: "places", intent: "visit", count: boxes.places },
    { kind: "direct", intent: "learn", count: boxes.direct },
    ...agreed.filter(({ count }) => count >= TITLES_THAT_AGREE),
    { kind: "questions", intent: "learn", count: questions.length },
    { kind: "answer", intent: "learn", count: answer ? 1 : 0 },
  ];
  return all.filter(({ count }) => count > 0);
}

export function readIntent(subject: string, reading: QuestionsReading): SubjectReading {
  const reasons = reasonsOf(subject, reading);
  const weights = SUBJECT_INTENTS.map((intent) => ({ intent, weight: reasons.filter((reason) => reason.intent === intent).reduce((sum, { kind }) => sum + WEIGHT[kind], 0) }));
  const most = Math.max(...weights.map(({ weight }) => weight));
  const leaders = weights.filter(({ weight }) => weight === most);
  if (most === 0 || leaders.length > 1) return { intent: "mixed", reasons };
  const { intent } = leaders[0]!;
  return { intent, reasons: reasons.filter((reason) => reason.intent === intent) };
}
