export const IMAGE_PROMPT_MAX = 1600;
const PROMPT_MIN = 10;
const SUBJECT_MAX = 400;
const FIELD_MAX = 80;

export type ImagePromptProblem = "short" | "long" | "person" | "brand" | "text";

export type ImagePromptParts = { lead: string; scene: string; style: string };

export type ImageFacts = { name: string; category: string | null; city: string | null; colors?: readonly string[]; look?: string | null };

type Translate = (key: string, values?: Record<string, string | number>) => string;

const PERSON = [
  /\bcelebrit(y|ies)\b/,
  /\bcelebridad(e|es)?\b/,
  /\bfamous (person|people|actor|actress|singer|athlete|footballer|player|star|celebrity|politician|influencer)s?\b/,
  /\b(pessoa|ator|atriz|cantor|cantora|jogador|jogadora|celebridade|influenciador|influenciadora)s? famos[oa]s?\b/,
  /\b(persona|actor|actriz|cantante|futbolista|jugador|jugadora|celebridad|influencer)(es|s)? famos[oa]s?\b/,
  /\b(president|presidente|politician|politico|prime minister|primeiro-ministro|primer ministro|pope|papa francisco)\b/,
  /\b(real|actual|identifiable) (person|people)\b/,
  /\bpessoas? rea(l|is)\b/,
  /\bpersonas? reales?\b/,
  /\b(taylor swift|elon musk|bolsonaro|donald trump|joe biden|barack obama|lionel messi|neymar|cristiano ronaldo|beyonce|shakira|kim kardashian|pope francis)\b/,
];

const BRAND = [
  /\blogos\b/,
  /\blogo(tipo|tipos|marca|marcas)\b/,
  /\b(the|a|an|their|its|with|of|o|um|seu|sua|com|el|un|su|con) logo\b/,
  /\blogo (of|da|do|de|del)\b/,
  /\btrademarks?\b/,
  /\bbrand(s|ed)?\b(?![ -]new)/,
  /\bmarcas?\b/,
  /\b(coca-cola|coca cola|pepsi|nike|adidas|mcdonald'?s|starbucks|disney|burger king|heineken|red bull|ifood|kfc)\b/,
];

const TEXT = [
  /\b(with|containing|showing|has|having) (the |some |a )?(text|words|caption|headline|slogan|quote)\b/,
  /\b(text|sign|banner|poster|board|label) (that )?(says|saying|reads|reading)\b/,
  /\b(typography|lettering|headline|caption|slogan)s?\b/,
  /\bwrit(e|ten|ing) (the |a )?(words?|text|name|price|prices)\b/,
  /\bescrit[oa]s?\b/,
  /\b(com|contendo) (o|um) texto\b/,
  /\b(com|contendo) (a|uma) frase\b/,
  /\bque (diz|diga|dice)\b/,
  /\btipografia\b/,
  /\bletreiro com\b/,
  /\blegenda\b/,
  /\b(con|que tenga) (el|un) texto\b/,
  /\bcon (la|una) frase\b/,
  /\bletrero con\b/,
  /\bleyenda\b/,
  /["“”«»][^"“”«»]*\s[^"“”«»]*\s[^"“”«»]*["“”«»]/,
];

const NEGATED_SENTENCE = /\b(without|sem|sin|nao|nunca|never|avoid|evite|evitar|evita)\b[^.!?;\n]*/g;
const NEGATED_ITEM = /\bno (text|logos?|brands?|brand marks|faces|people|persons?|words|letters|lettering|writing|celebrit(y|ies)|signs?)\b[^.!?;\n]*/g;

function plain(value: string): string {
  return value
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase();
}

function escapeRegExp(value: string): string {
  return value.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}

function withoutNegations(value: string): string {
  return value.replace(NEGATED_SENTENCE, " ").replace(NEGATED_ITEM, " ");
}

export function checkImagePrompt(raw: string, businessName = ""): { ok: true; prompt: string } | { ok: false; error: ImagePromptProblem } {
  const prompt = raw.replace(/[ \t]+/g, " ").trim();
  const length = [...prompt].length;
  if (length > IMAGE_PROMPT_MAX) return { ok: false, error: "long" };
  const words = prompt.match(/\p{L}{2,}/gu) ?? [];
  if (length < PROMPT_MIN || words.length < 2) return { ok: false, error: "short" };
  const own = plain(businessName.trim());
  let text = plain(prompt);
  if (own.length >= 2) text = text.replace(new RegExp(escapeRegExp(own), "g"), " ");
  text = withoutNegations(text);
  if (PERSON.some((pattern) => pattern.test(text))) return { ok: false, error: "person" };
  if (BRAND.some((pattern) => pattern.test(text))) return { ok: false, error: "brand" };
  if (TEXT.some((pattern) => pattern.test(text))) return { ok: false, error: "text" };
  return { ok: true, prompt };
}

function short(value: string | null, max = FIELD_MAX): string {
  return (value ?? "").replace(/\s+/g, " ").trim().slice(0, max);
}

function sentence(value: string | null | undefined): string {
  const text = (value ?? "").trim().replace(/[.!?]+$/, "");
  return text ? `${text}.` : "";
}

export function imagePromptParts(t: Translate, facts: ImageFacts): ImagePromptParts {
  const category = short(facts.category);
  const city = short(facts.city);
  return {
    lead: t("lead", { business: short(facts.name, 120) || "-", category: category || "none", city: city || "none" }),
    scene: t("scene"),
    style: [facts.colors?.length ? t("colors", { colors: facts.colors.join(", ") }) : "", sentence(facts.look), t("style")].filter(Boolean).join(" "),
  };
}

function firstSentence(text: string): string {
  const flat = text.replace(/\s+/g, " ").trim();
  const end = flat.search(/[.!?](\s|$)/);
  return end >= 0 ? flat.slice(0, end + 1) : flat;
}

export function imageSubject(title: string, text: string): string {
  const head = title.replace(/\s+/g, " ").trim().replace(/[.!?]+$/, "");
  const sentence = firstSentence(text);
  const joined = [head, sentence].filter(Boolean).join(". ");
  const chars = [...joined];
  return chars.length <= SUBJECT_MAX ? joined : `${chars.slice(0, SUBJECT_MAX - 1).join("").trim()}…`;
}

export function composeImagePrompt(parts: ImagePromptParts, subject: string): string {
  const scene = subject.trim() ? `${parts.scene}: ${subject.trim().replace(/[.!?…]*$/, "")}.` : "";
  const room = IMAGE_PROMPT_MAX - [...parts.lead].length - [...parts.style].length - 2;
  const fitted = [...scene].length <= room ? scene : `${[...scene].slice(0, Math.max(0, room - 1)).join("").trim()}…`;
  return [parts.lead, fitted, parts.style].filter(Boolean).join(" ");
}
