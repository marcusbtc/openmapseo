import { normal } from "@/features/ai-overview/read";

export const MAX_PROMPTS = 30;
export const RESEARCH_COUNT = 20;
export const PROMPT_LENGTH = 200;
export const PROMPT_ITEM = "rascunhoIaNossa" as const;
export const RESEARCH_MAX_TOKENS = 1_500;

export type PromptLanguage = "en" | "pt-BR" | "es";

const LANGUAGE_NAMES: Record<PromptLanguage, string> = { en: "English", "pt-BR": "Brazilian Portuguese", es: "Spanish" };

export function promptLanguage(raw: unknown): PromptLanguage {
  return raw === "pt-BR" || raw === "es" ? raw : "en";
}

export function cleanPrompts(input: readonly unknown[]): string[] {
  const seen = new Set<string>();
  const output: string[] = [];
  for (const raw of input) {
    if (typeof raw !== "string") continue;
    const prompt = raw.replace(/\s+/g, " ").trim().slice(0, PROMPT_LENGTH).trim();
    const key = normal(prompt);
    if (key.length < 3 || seen.has(key)) continue;
    seen.add(key);
    output.push(prompt);
    if (output.length >= MAX_PROMPTS) break;
  }
  return output;
}

export function parsePromptAnswer(text: string): string[] {
  const lines = text
    .split("\n")
    .map((line) =>
      line
        .trim()
        .replace(/^(?:\d{1,2}[.)]|[-*•])\s*/, "")
        .replace(/^["'“”‘’]+|["'“”‘’]+$/g, "")
        .trim(),
    )
    .filter((line) => line && !line.startsWith("```") && !/:$/.test(line));
  return cleanPrompts(lines);
}

export type ResearchFacts = { name: string; categories: string[]; services: string[]; city: string | null; keywords: string[]; language: PromptLanguage };

export function researchRequest(facts: ResearchFacts): { system: string; user: string } {
  const system = [
    `You suggest ${RESEARCH_COUNT} questions that real customers type into AI assistants such as ChatGPT, Gemini, Claude, Perplexity or Google's AI Mode when they look for a local business like the one described.`,
    "Mix the intents: best or recommended options, near a neighbourhood or in the city, price, opening hours or urgency, a specific service, comparisons and trust.",
    "Write each question the way a person asks it, in one line, without numbering, quotes or the business name.",
    "Answer with the questions only, one per line.",
  ].join(" ");
  const lines = [
    `Language of the questions: ${LANGUAGE_NAMES[facts.language]}.`,
    facts.categories.length ? `Business categories: ${facts.categories.join(", ")}.` : null,
    facts.city ? `City: ${facts.city}.` : null,
    facts.services.length ? `Services: ${facts.services.slice(0, 12).join(", ")}.` : null,
    facts.keywords.length ? `Searches the business already tracks: ${facts.keywords.slice(0, 15).join(", ")}.` : null,
  ];
  return { system, user: lines.filter(Boolean).join("\n") };
}
