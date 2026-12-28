import { z } from "zod";

import { firstResult, normal, readGoogle } from "@/features/ai-overview/read";
import { countryLanguage, countryLocation } from "@/features/pre-analysis/countries";
import { resultHost } from "@/platform/dataforseo/serp-item";
import { list, objects, str, type Obj } from "@/platform/json";

import { SUBJECT_MAX, SUBJECT_MIN } from "./limits";

export const QUESTIONS_LIVE = "serp/google/organic/live/advanced";
export const QUESTIONS_DEPTH = 10;
export const QUESTION_CLICKS = 2;

const SEARCH_COST_MICRO = 2_000;
const CLICK_COST_MICRO = 150;
const AI_ANSWER_COST_MICRO = 2_000;
export const QUOTED_QUESTIONS_COST_MICRO = SEARCH_COST_MICRO + QUESTION_CLICKS * CLICK_COST_MICRO + AI_ANSWER_COST_MICRO;

export const QUESTIONS_COUNTRY_LIST = ["BR", "PT", "PY", "AR", "UY", "CL", "MX", "CO", "ES", "US"] as const;
export type QuestionsCountry = (typeof QUESTIONS_COUNTRY_LIST)[number];

export function isQuestionsCountry(value: unknown): value is QuestionsCountry {
  return (QUESTIONS_COUNTRY_LIST as readonly unknown[]).includes(value);
}

const SEARCH_OPERATOR = /(^|\s)-?(?:allinanchor|allintext|allintitle|allinurl|cache|define|definition|filetype|id|inanchor|info|intext|intitle|inurl|link|related|site):/giu;

export function cleanSubject(input: unknown): string | null {
  if (typeof input !== "string") return null;
  const subject = input.replace(SEARCH_OPERATOR, "$1").replace(/\s+/g, " ").trim().slice(0, SUBJECT_MAX).trim();
  return subject.length >= SUBJECT_MIN && normal(subject) ? subject : null;
}

export function questionsRequest(subject: string, country: QuestionsCountry): { endpoint: string; corpo: unknown } {
  const keyword = subject.replaceAll("%", "%25").replaceAll("+", "%2B");
  return {
    endpoint: QUESTIONS_LIVE,
    corpo: [{ keyword, location_code: countryLocation(country), language_code: countryLanguage(country), device: "desktop", depth: QUESTIONS_DEPTH, people_also_ask_click_depth: QUESTION_CLICKS, load_async_ai_overview: true }],
  };
}

const page = z.object({ domain: z.string(), url: z.string().nullable(), title: z.string().nullable() });
const question = z.object({ text: z.string(), answer: z.string().nullable(), source: page.nullable() });
const boxes = z.object({ ads: z.number(), products: z.number(), places: z.number(), direct: z.number(), videos: z.number(), forums: z.number() });

const readingShape = z.object({
  questions: z.array(question),
  searches: z.array(z.string()),
  answer: z.object({ text: z.string(), sources: z.array(page) }).nullable(),
  pages: z.array(page),
  boxes,
});

export type Page = z.infer<typeof page>;
export type Question = z.infer<typeof question>;
export type Boxes = z.infer<typeof boxes>;
export type QuestionsReading = z.infer<typeof readingShape>;

export function storedReading(value: unknown): QuestionsReading | null {
  const read = readingShape.safeParse(value);
  return read.success ? read.data : null;
}

const MAX_QUESTIONS = 60;
const MAX_SEARCHES = 24;
const MAX_PAGES = 10;
const MAX_ANSWER = 700;
const NO_BUSINESS = { name: "", site: null };

const BOX_OF_TYPE: Readonly<Record<string, keyof Boxes>> = {
  paid: "ads",
  shopping: "products",
  popular_products: "products",
  commercial_units: "products",
  refine_products: "products",
  local_pack: "places",
  map: "places",
  answer_box: "direct",
  featured_snippet: "direct",
  video: "videos",
  short_videos: "videos",
  discussions_and_forums: "forums",
  perspectives: "forums",
};

const short = (text: string) => (text.length > MAX_ANSWER ? `${text.slice(0, MAX_ANSWER).trimEnd()}…` : text);
const webAddress = (value: unknown): string | null => {
  const url = str(value);
  return url && /^https?:\/\//i.test(url) ? url : null;
};

function pageOf(item: Obj): Page | null {
  const domain = resultHost(item);
  return domain ? { domain, url: webAddress(item.url), title: str(item.title) } : null;
}

function questionOf(element: Obj): Question | null {
  const text = str(element.title);
  if (!text) return null;
  const opened = objects(element.expanded_element)[0] ?? {};
  const parts = objects(opened.items);
  const written = str(opened.description) ?? str(opened.markdown) ?? (parts.flatMap((part) => str(part.text) ?? []).join("\n") || str(opened.featured_title));
  const source = [opened, ...objects(opened.references), ...parts.flatMap((part) => objects(part.references))].map(pageOf).find(Boolean) ?? null;
  return { text, answer: written ? short(written) : null, source };
}

function once<T>(items: readonly T[], textOf: (item: T) => string, most: number): T[] {
  const byText = new Map<string, T>();
  for (const item of items) {
    const key = normal(textOf(item));
    if (key && !byText.has(key)) byText.set(key, item);
  }
  return [...byText.values()].slice(0, most);
}

function boxesIn(items: readonly Obj[]): Boxes {
  const found: Boxes = { ads: 0, products: 0, places: 0, direct: 0, videos: 0, forums: 0 };
  for (const item of items) {
    const box = BOX_OF_TYPE[String(item.type)];
    if (box) found[box] += 1;
  }
  return found;
}

export function readQuestions(body: unknown, subject: string): QuestionsReading | null {
  const result = firstResult(body);
  if (!result) return null;
  const items = objects(result.items);
  const ofType = (type: string) => items.filter((item) => item.type === type);
  const questions = once(ofType("people_also_ask").flatMap((block) => objects(block.items).flatMap((element) => questionOf(element) ?? [])), ({ text }) => text, MAX_QUESTIONS);
  const asked = normal(subject);
  const related = [...ofType("related_searches"), ...ofType("people_also_search")].flatMap((block) => list(block.items).flatMap((item) => str(item) ?? []));
  const searches = once(related.filter((text) => normal(text) !== asked), (text) => text, MAX_SEARCHES);
  if (!questions.length && !searches.length) return null;
  const ai = readGoogle(body, NO_BUSINESS);
  return {
    questions,
    searches,
    answer: ai?.hasAnswer && ai.text ? { text: ai.text, sources: ai.sources } : null,
    pages: ofType("organic").flatMap((item) => pageOf(item) ?? []).slice(0, MAX_PAGES),
    boxes: boxesIn(items),
  };
}
