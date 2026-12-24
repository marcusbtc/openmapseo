import type { InboxSearch } from "./inbox";

const GOOGLE_REASONS = ["token", "permissao", "api_desligada", "limite", "recusado", "nao_encontrado", "indisponivel", "interrompido"] as const;
const INBOX_ERRORS = ["dono", "sem_perfil", "vazio", "muitos", "confirmar"] as const;

export function reasonKey(code: string | null | undefined): string {
  const bare = (code ?? "").replace(/^g_/, "");
  return (GOOGLE_REASONS as readonly string[]).includes(bare) ? bare : "other";
}

export function inboxErrorKey(code: string | undefined): string | null {
  if (!code) return null;
  if ((INBOX_ERRORS as readonly string[]).includes(code)) return code;
  return code.startsWith("g_") ? `g.${reasonKey(code)}` : "other";
}

function one(value: string | string[] | undefined): string | undefined {
  return Array.isArray(value) ? value[0] : value;
}

export function countParam(sp: InboxSearch, key: string): number | null {
  const raw = one(sp[key]);
  if (raw === undefined) return null;
  const n = Number(raw);
  return Number.isInteger(n) && n >= 0 && n <= 100_000 ? n : null;
}

const KEPT = ["p", "e", "r", "s", "from", "to", "page"] as const;

export function inboxHref(sp: InboxSearch, changes: Partial<Record<(typeof KEPT)[number], string | null>>, path = "/app/reviews/all"): string {
  const q = new URLSearchParams();
  for (const key of KEPT) {
    const value = key in changes ? changes[key] : one(sp[key]);
    if (value) q.set(key, value);
  }
  const text = q.toString();
  return text ? `${path}?${text}` : path;
}
