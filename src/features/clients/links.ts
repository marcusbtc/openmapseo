export function panelLink(base: string, token: string): string {
  return `${base.replace(/\/+$/, "")}/panel/${encodeURIComponent(token)}`;
}
