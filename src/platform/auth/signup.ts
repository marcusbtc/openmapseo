const CLOSED_VALUES = new Set(["", "0", "false", "no", "não", "nao", "off"]);

export function signupOpen(value: string | undefined = process.env.OPEN_SIGNUP): boolean {
  return !CLOSED_VALUES.has(value?.trim().toLowerCase() ?? "");
}

export function requestIp(h: { get(name: string): string | null }): string | null {
  const cf = h.get("cf-connecting-ip")?.trim();
  if (cf) return cf;
  const real = h.get("x-real-ip")?.trim();
  if (real) return real;
  const last = h.get("x-forwarded-for")?.split(",").map((x) => x.trim()).filter(Boolean).at(-1);
  return last || null;
}

const escapes: Record<string, string> = { "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" };

export function escapeHtml(text: string): string {
  return text.replace(/[&<>"']/g, (c) => escapes[c]);
}
