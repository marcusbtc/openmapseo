export function panelLink(base: string, token: string): string {
  return `${base.replace(/\/+$/, "")}/panel/${encodeURIComponent(token)}`;
}

export function placeHref(id: string): string {
  return `?location=${encodeURIComponent(id)}`;
}
