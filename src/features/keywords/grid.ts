export function startGridHref(input: { palavra: string }): string {
  const q = new URLSearchParams();
  q.set("q", input.palavra);
  return `/app/grid?${q.toString()}`;
}
