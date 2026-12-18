import { isLocale, type Locale } from "@/platform/i18n/locale";
import { englishTranslator, type Translate } from "@/platform/i18n/translator";

export type AlertKind = "avaliacao_negativa" | "avaliacao_nova" | "ficha" | "posicao" | "suspensao" | "recuperado" | "campaign_balance" | "post_failed" | "protection";
type Severity = "critico" | "alto" | "info";

export type Status = "ok" | "suspensa" | "desativada" | "em_revisao" | "verificar" | "conflito" | "desconhecida";

export const STATUSES: readonly Status[] = ["ok", "suspensa", "desativada", "em_revisao", "verificar", "conflito", "desconhecida"];

export type Listing = {
  title: string | null;
  address: string | null;
  phone: string | null;
  site: string | null;
  category: string | null;
  categories: string[];
  description: string | null;
  hours: string | null;
  openStatus: string | null;
  googleEdited: boolean;
};

type ListingField = Exclude<keyof Listing, "googleEdited">;

const LISTING_FIELDS: readonly ListingField[] = ["title", "address", "phone", "site", "category", "categories", "description", "hours", "openStatus"];

export type ParsedReview = { id: string; author: string; rating: number | null; text: string; date: string | null; answered: boolean };

export type Snapshot = { listing: Listing | null; reviews: ParsedReview[] | null; status: Status };

export type StoredSnapshot = { listing: Listing | null; seenReviews: string[] | null; status: Status };

export type Alert = {
  kind: AlertKind;
  severity: Severity;
  title: string;
  detail: Record<string, unknown>;
  key: string;
};

type EnabledKinds = {
  negativeReview: boolean;
  newReview: boolean;
  listing: boolean;
  rank: boolean;
  suspension: boolean;
};

export type Preferences = {
  email: { enabled: boolean; to: string[] };
  whatsapp: { enabled: boolean; to: string[] };
  kinds: EnabledKinds;
  negativeRating: number;
  rankDrop: number;
  language: Locale | null;
};

export const DEFAULT_PREFERENCES: Preferences = {
  email: { enabled: true, to: [] },
  whatsapp: { enabled: false, to: [] },
  kinds: { negativeReview: true, newReview: false, listing: true, rank: true, suspension: true },
  negativeRating: 3,
  rankDrop: 3,
  language: null,
};

const ingles = () => englishTranslator("alertas");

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

export function readPhones(v: unknown): string[] {
  const raw = Array.isArray(v) ? v.join(",") : typeof v === "string" ? v : "";
  const seenItems = new Set<string>();
  for (const part of raw.split(/[,;\n]+/)) {
    const n = part.replace(/\D/g, "");
    if (n.length >= 10 && n.length <= 15) seenItems.add(n);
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
  const whats = obj(p.whatsapp);
  const kinds = obj(p.kinds);
  const d = DEFAULT_PREFERENCES;
  return {
    email: { enabled: bool(email.enabled, d.email.enabled), to: readEmails(email.to) },
    whatsapp: { enabled: bool(whats.enabled, d.whatsapp.enabled), to: readPhones(whats.to) },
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

export function formPreferences(f: { get(name: string): unknown }): Preferences {
  const marked = (n: string) => f.get(n) === "on" || f.get(n) === "true";
  return readPreferences({
    email: { enabled: marked("emailEnabled"), to: f.get("emailTo") },
    whatsapp: { enabled: marked("whatsappEnabled"), to: f.get("whatsappTo") },
    kinds: {
      negativeReview: marked("negativeReview"),
      newReview: marked("newReview"),
      listing: marked("listing"),
      rank: marked("rank"),
      suspension: marked("suspension"),
    },
    negativeRating: f.get("negativeRating"),
    rankDrop: f.get("rankDrop"),
    language: f.get("language"),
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

const fieldLabel = (c: ListingField, t: Translate = ingles()) => t(`field.${c}`);

function normal(v: string | string[] | null): string {
  if (Array.isArray(v)) return [...v].map((x) => x.trim().toLowerCase()).sort().join("|");
  return (v ?? "").replace(/\s+/g, " ").trim().toLowerCase();
}

export type Change = { field: ListingField; before: string | null; after: string | null };

const show = (v: string | string[] | null): string | null => (Array.isArray(v) ? (v.length ? v.join(", ") : null) : v);

export function listingChanges(before: Listing, after: Listing): Change[] {
  const output: Change[] = [];
  for (const c of LISTING_FIELDS) {
    if (normal(before[c]) !== normal(after[c])) output.push({ field: c, before: show(before[c]), after: show(after[c]) });
  }
  return output;
}

function shortHash(s: string): string {
  let h = 0x811c9dc5;
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193);
  }
  return (h >>> 0).toString(36);
}

const RUINS: ReadonlySet<Status> = new Set(["suspensa", "desativada", "conflito", "verificar"]);

const statusTitle = (s: Status, t: Translate = ingles()) => t(`situacao.${s}`);

const MAX_VIEWS = 300;
const cutoff = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

function brandView(a: Pick<ParsedReview, "id" | "rating">): string {
  return `${a.id}#${a.rating ?? ""}`;
}

function ratingViews(views: string[]): Map<string, number | null> {
  const m = new Map<string, number | null>();
  for (const v of views) {
    const i = v.lastIndexOf("#");
    const id = i >= 0 ? v.slice(0, i) : v;
    const n = i >= 0 ? Number(v.slice(i + 1)) : NaN;
    if (!m.has(id)) m.set(id, i >= 0 && v.slice(i + 1) !== "" && Number.isFinite(n) ? n : null);
  }
  return m;
}

const stars = (t: Translate, n: number | null) => (n === null ? t("noRating") : t("stars", { n }));

function newReviewAlert(name: string, profileId: string, a: ParsedReview, p: Pick<Preferences, "negativeRating">, t: Translate): Alert {
  const negative = a.rating !== null && a.rating <= p.negativeRating;
  return {
    kind: negative ? "avaliacao_negativa" : "avaliacao_nova",
    severity: negative ? "alto" : "info",
    title: t(negative ? "reviewNegative" : "reviewNew", { name: name, stars: stars(t, a.rating), author: a.author }),
    detail: { author: a.author, rating: a.rating, text: cutoff(a.text, 400), date: a.date, answered: a.answered },
    key: `avaliacao:${profileId}:${a.id}`,
  };
}

export function newReviewAlerts(name: string, profileId: string, reviews: readonly ParsedReview[], p: Pick<Preferences, "negativeRating">, t: Translate = ingles()): Alert[] {
  return reviews.map((a) => newReviewAlert(name, profileId, a, p, t));
}

export function reviewIdOf(name: string): string {
  return (name.split("/").at(-1) || name).slice(-200);
}

export function compareSnapshots(
  name: string,
  profileId: string,
  before: StoredSnapshot | null,
  now: Snapshot,
  p: Pick<Preferences, "negativeRating">,
  day: string,
  t: Translate = ingles(),
): Alert[] {
  const alerts: Alert[] = [];

  if (now.status !== "desconhecida") {
    const previous = before?.status ?? "desconhecida";
    if (RUINS.has(now.status) && previous !== now.status) {
      alerts.push({
        kind: "suspensao",
        severity: now.status === "suspensa" || now.status === "desativada" ? "critico" : "alto",
        title: t("statusTitle", { name: name, status: statusTitle(now.status, t) }),
        detail: { before: previous, after: now.status },
        key: `situacao:${profileId}:${now.status}:${previous}:${day}`,
      });
    } else if (now.status === "ok" && RUINS.has(previous)) {
      alerts.push({
        kind: "recuperado",
        severity: "info",
        title: t("statusTitle", { name: name, status: statusTitle("ok", t) }),
        detail: { before: previous, after: "ok" },
        key: `situacao:${profileId}:ok:${previous}:${day}`,
      });
    }
  }

  if (!before) return alerts;

  if (before.seenReviews && now.reviews) {
    const views = ratingViews(before.seenReviews);
    for (const a of now.reviews) {
      const negative = a.rating !== null && a.rating <= p.negativeRating;
      if (views.has(a.id)) {
        const rating = views.get(a.id) ?? null;
        if (negative && rating !== null && rating > p.negativeRating) {
          alerts.push({
            kind: "avaliacao_negativa",
            severity: "alto",
            title: t("reviewWorse", { name: name, author: a.author, before: stars(t, rating), after: stars(t, a.rating) }),
            detail: { author: a.author, rating: a.rating, ratingBefore: rating, text: cutoff(a.text, 400), date: a.date, answered: a.answered },
            key: `avaliacao-editada:${profileId}:${a.id}:${a.rating}`,
          });
        }
        continue;
      }
      alerts.push(newReviewAlert(name, profileId, a, p, t));
    }
  }

  if (before.listing && now.listing) {
    const changes = listingChanges(before.listing, now.listing);
    if (changes.length) {
      const fields = changes.map((m) => fieldLabel(m.field, t)).join(", ");
      alerts.push({
        kind: "ficha",
        severity: changes.some((m) => m.field === "title" || m.field === "address" || m.field === "phone" || m.field === "category" || m.field === "openStatus") ? "alto" : "info",
        title: t("profileChanged", { name: name, fields: fields }),
        detail: { changes, googleEdited: now.listing.googleEdited },
        key: `ficha:${profileId}:${shortHash(JSON.stringify(changes))}:${day}`,
      });
    }
    if (now.listing.googleEdited && !before.listing.googleEdited) {
      alerts.push({
        kind: "ficha",
        severity: "alto",
        title: t("googleEdited", { name }),
        detail: { googleEdited: true },
        key: `ficha-google:${profileId}:${shortHash(JSON.stringify(now.listing))}:${day}`,
      });
    }
  }
  return alerts;
}

export function nextSnapshot(before: StoredSnapshot | null, now: Snapshot): StoredSnapshot {
  let views: string[] | null = before?.seenReviews ?? null;
  if (now.reviews) {
    const current = now.reviews.map(brandView);
    const ids = new Set(now.reviews.map((a) => a.id));
    const oldOnes = (before?.seenReviews ?? []).filter((v) => {
      const i = v.lastIndexOf("#");
      return !ids.has(i >= 0 ? v.slice(0, i) : v);
    });
    views = [...new Set([...current, ...oldOnes])].slice(0, MAX_VIEWS);
  }
  return {
    listing: now.listing ?? before?.listing ?? null,
    seenReviews: views,
    status: now.status === "desconhecida" ? (before?.status ?? "desconhecida") : now.status,
  };
}

export type CampaignBalanceNotice = { campaignId: string; profileId: string; keywords: string[]; needed: number; balance: number; slotAt: Date };

export function campaignBalanceAlert(name: string, notice: CampaignBalanceNotice, t: Translate = ingles()): Alert {
  return {
    kind: "campaign_balance",
    severity: "alto",
    title: t("campaignBalance", { name, n: notice.keywords.length, needed: notice.needed, balance: notice.balance }),
    detail: { campaignId: notice.campaignId, keywords: notice.keywords.slice(0, 20), needed: notice.needed, balance: notice.balance, slotAt: notice.slotAt.toISOString() },
    key: `campaign_balance:${notice.campaignId}:${notice.slotAt.getTime().toString(36)}`,
  };
}

export type PostFailure = { postId: string; title: string; code: string; detail: string | null };

export function postFailedAlert(failure: PostFailure, reason: string, t: Translate = ingles(), now = new Date()): Alert {
  return {
    kind: "post_failed",
    severity: "alto",
    title: t("postFailed", { title: failure.title.slice(0, 80), reason }),
    detail: { postId: failure.postId, code: failure.code, ...(failure.detail ? { text: failure.detail } : {}) },
    key: `post-failed:${failure.postId}:${now.getTime()}`,
  };
}

export type RankReading = { keyword: string; before: number | null; now: number | null };

const OUTSIDE = 21;
const pos = (n: number | null) => (n === null || !Number.isFinite(n) || n <= 0 ? OUTSIDE : Math.min(OUTSIDE, n));

export function rankDropAlerts(name: string, profileId: string, readings: RankReading[], threshold: number, day: string, t: Translate = ingles()): Alert[] {
  const output: Alert[] = [];
  for (const l of readings) {
    const keyword = l.keyword.trim().slice(0, 80);
    if (!keyword || l.before === null) continue;
    const a = pos(l.before);
    const d = pos(l.now);
    const lost = d - a;
    if (lost <= 0) continue;
    const leftTop3 = a <= 3 && d > 3;
    if (lost < threshold && !leftTop3) continue;
    const fmt = (n: number) => (n >= OUTSIDE ? t("outOfTop20") : t("position", { n: Math.round(n * 10) / 10 }));
    output.push({
      kind: "posicao",
      severity: leftTop3 || lost >= threshold * 2 ? "alto" : "info",
      title: t("rankDrop", { name: name, keyword: keyword, before: fmt(a), after: fmt(d) }),
      detail: { keyword, before: l.before, now: l.now, lost: Math.round(lost * 10) / 10, leftTop3 },
      key: `posicao:${profileId}:${shortHash(keyword.toLowerCase())}:${day}`,
    });
  }
  return output;
}

const ORDER: Record<Severity, number> = { critico: 0, alto: 1, info: 2 };
const SYMBOL: Record<Severity, string> = { critico: "🚨", alto: "⚠️", info: "•" };

function sort(alerts: Alert[]): Alert[] {
  return [...alerts].sort((a, b) => ORDER[a.severity] - ORDER[b.severity]);
}

function extraRow(a: Alert, t: Translate): string | null {
  if ((a.kind === "avaliacao_negativa" || a.kind === "avaliacao_nova" || a.kind === "post_failed") && typeof a.detail.text === "string" && a.detail.text) return `"${cutoff(a.detail.text, 200)}"`;
  if (a.kind === "ficha" && Array.isArray(a.detail.changes)) {
    return (a.detail.changes as Change[])
      .slice(0, 4)
      .map((m) => `${fieldLabel(m.field, t)}: ${cutoff(m.before ?? t("empty"), 60)} → ${cutoff(m.after ?? t("empty"), 60)}`)
      .join("\n");
  }
  return null;
}

export function whatsappMessage(system: string, alerts: Alert[], link: string | null, t: Translate = ingles()): string {
  const rows = [`*${t("whatsappTitle", { system: system })}*`, ""];
  for (const a of sort(alerts).slice(0, 10)) {
    rows.push(`${SYMBOL[a.severity]} ${a.title}`);
    const extra = extraRow(a, t);
    if (extra) rows.push(extra);
    rows.push("");
  }
  if (alerts.length > 10) rows.push(t("more", { n: alerts.length - 10 }));
  if (link) rows.push(link);
  return rows.join("\n").trim();
}

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

export function emailSubject(alerts: Alert[], t: Translate = ingles()): string {
  const o = sort(alerts);
  if (o.length === 1) return cutoff(o[0].title, 140);
  return cutoff(t("subjectMany", { n: o.length, title: o[0].title }), 140);
}

export function htmlEmail(alerts: Alert[], link: string | null, t: Translate = ingles()): string {
  const items = sort(alerts)
    .slice(0, 30)
    .map((a) => {
      const extra = extraRow(a, t);
      return `<li style="margin:0 0 14px"><strong>${SYMBOL[a.severity]} ${esc(a.title)}</strong>${extra ? `<br><span style="color:#555;white-space:pre-line">${esc(extra)}</span>` : ""}</li>`;
    })
    .join("");
  const button = link ? `<p><a href="${esc(link)}" style="color:#1a56db">${esc(t("openApp"))}</a></p>` : "";
  return `<p>${esc(t("emailIntro"))}</p><ul style="padding-left:18px">${items}</ul>${button}`;
}
