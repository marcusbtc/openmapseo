import { REPLY_LIMIT } from "./ai-draft";

export const REPLY_PROBLEMS = ["short", "long", "markup", "link", "contact"] as const;
export type ReplyProblem = (typeof REPLY_PROBLEMS)[number];

export type OwnContacts = { site: string | null; phone: string | null };

const MIN_CHARS = 10;
const PHONE_DIGITS = 7;
const MARKUP = /<[^>]*>|\]\(/;
const LINK = /(?:https?:\/\/|www\.)\S+|[\p{L}\p{N}-]+(?:\.[\p{L}\p{N}-]+)*\.\p{L}{2,}(?:\/\S*)?/giu;
const SPELLED_LINK = /\b(?:dot|ponto|punto)\s+(?:com|net|org|br|es|me|io)\b|[[(]\s*(?:\.|dot|ponto|punto)\s*[\])]/iu;
const DIGIT_RUN = /\d(?:[\s().\-\u2010-\u2015/]*\d)*/gu;

const digitsOf = (value: string) => value.replace(/\D/g, "");

function hostOf(value: string): string | null {
  try {
    const url = new URL(/^https?:\/\//i.test(value) ? value : `https://${value}`);
    return url.hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return null;
  }
}

function ownLink(link: string, site: string | null): boolean {
  const own = site ? hostOf(site.trim()) : null;
  const host = hostOf(link);
  return own !== null && host !== null && (host === own || host.endsWith(`.${own}`));
}

function ownPhone(digits: string, phone: string | null): boolean {
  const own = digitsOf(phone ?? "");
  return own.length >= PHONE_DIGITS && (own.endsWith(digits) || digits.endsWith(own));
}

export function replyProblem(raw: string, own: OwnContacts): ReplyProblem | null {
  const text = raw.normalize("NFKC").trim();
  if (text.length < MIN_CHARS) return "short";
  if (text.length > REPLY_LIMIT) return "long";
  if (MARKUP.test(text)) return "markup";
  if (text.includes("@")) return "contact";
  if (SPELLED_LINK.test(text)) return "link";
  if ((text.match(LINK) ?? []).some((link) => !ownLink(link, own.site))) return "link";
  const phones = (text.match(DIGIT_RUN) ?? []).map(digitsOf).filter((digits) => digits.length >= PHONE_DIGITS);
  return phones.some((digits) => !ownPhone(digits, own.phone)) ? "contact" : null;
}
