export const KEYWORDS_MIN = 1;

export const KEYWORDS_MAX = 20;

export const KEYWORD_LENGTH_MAX = 80;

export function cleanKeyword(raw: unknown): string {
  if (typeof raw !== "string") return "";
  return [...raw.trim().replace(/\s+/g, " ")].slice(0, KEYWORD_LENGTH_MAX).join("");
}

export function readKeywords(raw: unknown): string[] {
  const list = Array.isArray(raw) ? raw : typeof raw === "string" ? raw.split(/\r?\n/) : [];
  const seen = new Set<string>();
  const keywords: string[] = [];
  for (const item of list) {
    const keyword = cleanKeyword(item);
    const key = keyword.toLocaleLowerCase();
    if (!keyword || seen.has(key)) continue;
    seen.add(key);
    keywords.push(keyword);
  }
  return keywords;
}
