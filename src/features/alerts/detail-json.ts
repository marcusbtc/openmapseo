const DETAIL_MAX = 8000;

export function detailJson(detail: Record<string, unknown>): string {
  for (let longest = DETAIL_MAX; longest > 0; longest = Math.floor(longest / 2)) {
    const text = JSON.stringify(detail, (_key, value: unknown) => (typeof value === "string" ? value.slice(0, longest) : value));
    if (text.length <= DETAIL_MAX) return text;
  }
  return "{}";
}

export function readDetail(json: string): Record<string, unknown> {
  try {
    return JSON.parse(json) as Record<string, unknown>;
  } catch {
    return {};
  }
}
