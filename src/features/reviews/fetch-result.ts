const PARAM = "fetched";

export function fetchedDestination(back: string, total: number): string {
  const [path, query = ""] = back.split("?");
  const params = new URLSearchParams(query);
  params.set(PARAM, String(total));
  return `${path}?${params.toString()}`;
}

export function fetchedCount(sp: Record<string, string | string[] | undefined>): number | null {
  const raw = sp[PARAM];
  const value = Number(Array.isArray(raw) ? raw[0] : raw);
  return raw !== undefined && Number.isInteger(value) && value >= 0 ? value : null;
}
