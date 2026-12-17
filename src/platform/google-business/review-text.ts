const TRANSLATED = "(Translated by Google)";
const ORIGINAL = "(Original)";

export function originalReviewText(raw: string): string {
  const text = raw.trim();
  const original = text.indexOf(ORIGINAL);
  if (text.startsWith(TRANSLATED) && original > 0) return text.slice(original + ORIGINAL.length).trim();
  const translated = text.indexOf(TRANSLATED);
  return translated >= 0 ? text.slice(0, translated).trim() : text;
}
