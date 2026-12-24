import { isLocale, type Locale } from "@/platform/i18n/locale";
import type { AlertKind } from "./rules";

type EnabledKinds = {
  negativeReview: boolean;
  newReview: boolean;
  listing: boolean;
  rank: boolean;
  suspension: boolean;
};

export type Preferences = {
  email: { enabled: boolean; to: string[] };
  kinds: EnabledKinds;
  negativeRating: number;
  rankDrop: number;
  language: Locale | null;
};

export const DEFAULT_PREFERENCES: Preferences = {
  email: { enabled: true, to: [] },
  kinds: { negativeReview: true, newReview: false, listing: true, rank: true, suspension: true },
  negativeRating: 3,
  rankDrop: 3,
  language: null,
};

const MAX_DESTINATIONS = 5;
const EMAIL = /^[^\s@<>"',;]+@[^\s@<>"',;]+\.[^\s@<>"',;]{2,}$/;

export function readEmails(v: unknown): string[] {
  const raw = Array.isArray(v) ? v.join(",") : typeof v === "string" ? v : "";
  const seenItems = new Set<string>();
  for (const part of raw.split(/[,;\n]+/)) {
    const e = part.trim().toLowerCase();
    if (e.length <= 200 && EMAIL.test(e)) seenItems.add(e);
  }
  return [...seenItems].slice(0, MAX_DESTINATIONS);
}

const integer = (v: unknown, min: number, max: number, defaultValue: number): number => {
  const n = typeof v === "number" ? v : typeof v === "string" && v.trim() ? Number(v) : NaN;
  return Number.isInteger(n) && n >= min && n <= max ? n : defaultValue;
};

const obj = (v: unknown): Record<string, unknown> => (v && typeof v === "object" && !Array.isArray(v) ? (v as Record<string, unknown>) : {});
const bool = (v: unknown, defaultValue: boolean): boolean => (typeof v === "boolean" ? v : defaultValue);

export function readPreferences(raw: unknown): Preferences {
  const p = obj(raw);
  const email = obj(p.email);
  const kinds = obj(p.kinds);
  const d = DEFAULT_PREFERENCES;
  return {
    email: { enabled: bool(email.enabled, d.email.enabled), to: readEmails(email.to) },
    kinds: {
      negativeReview: bool(kinds.negativeReview, d.kinds.negativeReview),
      newReview: bool(kinds.newReview, d.kinds.newReview),
      listing: bool(kinds.listing, d.kinds.listing),
      rank: bool(kinds.rank, d.kinds.rank),
      suspension: bool(kinds.suspension, d.kinds.suspension),
    },
    negativeRating: integer(p.negativeRating, 1, 4, d.negativeRating),
    rankDrop: integer(p.rankDrop, 1, 20, d.rankDrop),
    language: isLocale(p.language) ? p.language : null,
  };
}

type FormFields = { get(name: string): unknown };

const marked = (form: FormFields, name: string) => form.get(name) === "on" || form.get(name) === "true";

export function withEmailForm(current: Preferences, form: FormFields): Preferences {
  return readPreferences({ ...current, email: { enabled: marked(form, "emailEnabled"), to: form.get("emailTo") } });
}

export function withTriggersForm(current: Preferences, form: FormFields): Preferences {
  return readPreferences({
    ...current,
    kinds: {
      negativeReview: marked(form, "negativeReview"),
      newReview: marked(form, "newReview"),
      listing: marked(form, "listing"),
      rank: marked(form, "rank"),
      suspension: marked(form, "suspension"),
    },
    negativeRating: form.get("negativeRating"),
    rankDrop: form.get("rankDrop"),
    language: form.get("language"),
  });
}

export function enabledKind(p: Preferences, kind: AlertKind): boolean {
  switch (kind) {
    case "avaliacao_negativa":
      return p.kinds.negativeReview;
    case "avaliacao_nova":
      return p.kinds.newReview;
    case "ficha":
      return p.kinds.listing;
    case "posicao":
      return p.kinds.rank;
    case "suspensao":
    case "recuperado":
      return p.kinds.suspension;
    case "campaign_balance":
    case "post_failed":
    case "protection":
      return true;
  }
}
