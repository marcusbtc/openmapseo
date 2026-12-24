export function startGridHref(input: { palavra: string }): string {
  const q = new URLSearchParams();
  q.set("q", input.palavra);
  return `/app/grid?${q.toString()}`;
}

export function trackRankHref(input: { keyword: string }): string {
  return `/app/rankings?${new URLSearchParams({ q: input.keyword }).toString()}`;
}
