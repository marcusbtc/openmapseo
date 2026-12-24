import { auditProfile, parseProfile, profileShape, type IdItem, type ItemState, type PublicProfile } from "./health";

export const HISTORY_PAGE_SIZE = 20;
export const CHART_LIMIT = 24;
export const COMPARE_LIMIT = 60;

export type HistoryRow = { id: string; readAt: Date; score: number; delta: number | null; changed: IdItem[] | null; older: boolean };

export type HistoryPage = { total: number; page: number; pages: number; rows: HistoryRow[] };

export type ReadingPoint = { id: string; readAt: Date; score: number };

export type CheckState = ItemState | "unknown";

type ProfileField = keyof typeof profileShape;

export const CHECK_FIELDS: Readonly<Record<IdItem, readonly ProfileField[]>> = {
  reivindicado: ["claimed"],
  categoria: ["primaryCategory", "additionalCategories"],
  descricao: ["description"],
  telefone: ["phone"],
  site: ["site"],
  horario: ["daysWithHours"],
  endereco: ["fullAddress"],
  capa: ["hasCover"],
  fotos: ["photoCount"],
  servicos: ["services"],
  atributos: ["attributes"],
};

export const CHECKS = Object.keys(CHECK_FIELDS) as IdItem[];

export type StoredRow = { id: string; readAt: Date; score: number; profileJson: string };

export type StoredReading = {
  id: string;
  readAt: Date;
  score: number;
  profile: PublicProfile | null;
  checks: Partial<Record<IdItem, CheckState>>;
  lost: Partial<Record<IdItem, number>>;
  missing: IdItem[];
  unreadable: boolean;
};

const FILLER: PublicProfile = {
  placeId: "stored" as PublicProfile["placeId"],
  name: "stored",
  claimed: null,
  primaryCategory: null,
  additionalCategories: [],
  description: null,
  phone: null,
  site: null,
  daysWithHours: 0,
  fullAddress: false,
  photoCount: 0,
  hasCover: false,
  googleRating: null,
  reviewCount: 0,
  attributes: [],
  services: [],
};

function parseJson(text: string): unknown {
  try {
    return JSON.parse(text);
  } catch {
    return undefined;
  }
}

function checkStates(profile: PublicProfile, only: readonly IdItem[]): Partial<Record<IdItem, CheckState>> {
  const audit = auditProfile(profile);
  const states: Partial<Record<IdItem, CheckState>> = {};
  for (const item of audit.items) if (only.includes(item.id)) states[item.id] = item.estado;
  for (const id of audit.semDado) if (only.includes(id)) states[id] = "unknown";
  return states;
}

function validFields(raw: Record<string, unknown>): Set<ProfileField> {
  const valid = new Set<ProfileField>();
  for (const field of Object.keys(profileShape) as ProfileField[]) if (field in raw && profileShape[field].safeParse(raw[field]).success) valid.add(field);
  return valid;
}

function olderShape(row: StoredRow, raw: Record<string, unknown>): StoredReading {
  const valid = validFields(raw);
  const known = CHECKS.filter((id) => CHECK_FIELDS[id].every((field) => valid.has(field)));
  const filled = { ...FILLER, ...Object.fromEntries([...valid].filter((field) => field !== "placeId").map((field) => [field, raw[field]])) } as PublicProfile;
  return { id: row.id, readAt: row.readAt, score: row.score, profile: null, checks: checkStates(filled, known), lost: {}, missing: CHECKS.filter((id) => !known.includes(id)), unreadable: false };
}

export function storedReading(row: StoredRow): StoredReading {
  const raw = parseJson(row.profileJson);
  const parsed = parseProfile(raw);
  if (parsed.ok) {
    const audit = auditProfile(parsed.profile);
    const lost = Object.fromEntries(audit.items.map((item) => [item.id, item.pointsLost]));
    return { id: row.id, readAt: row.readAt, score: audit.nota, profile: parsed.profile, checks: checkStates(parsed.profile, CHECKS), lost, missing: [], unreadable: false };
  }
  if (raw && typeof raw === "object" && !Array.isArray(raw)) return olderShape(row, raw as Record<string, unknown>);
  return { id: row.id, readAt: row.readAt, score: row.score, profile: null, checks: {}, lost: {}, missing: [...CHECKS], unreadable: true };
}

export type CheckChange = { id: IdItem; before: CheckState; after: CheckState };

export type Comparison = {
  from: StoredReading;
  to: StoredReading;
  delta: number;
  gained: number | null;
  lost: number | null;
  changed: CheckChange[];
  unchanged: IdItem[];
  notCompared: IdItem[];
};

export function compareReadings(from: StoredReading, to: StoredReading): Comparison {
  const changed: CheckChange[] = [];
  const unchanged: IdItem[] = [];
  const notCompared: IdItem[] = [];
  for (const id of CHECKS) {
    const before = from.checks[id];
    const after = to.checks[id];
    if (before === undefined || after === undefined) notCompared.push(id);
    else if (before === after) unchanged.push(id);
    else changed.push({ id, before, after });
  }
  const withPoints = from.profile !== null && to.profile !== null;
  const shift = (id: IdItem) => (from.lost[id] ?? 0) - (to.lost[id] ?? 0);
  const gained = withPoints ? CHECKS.reduce((sum, id) => sum + Math.max(0, shift(id)), 0) : null;
  const lost = withPoints ? CHECKS.reduce((sum, id) => sum + Math.max(0, -shift(id)), 0) : null;
  const delta = to.score - from.score;
  const balanced = gained !== null && lost !== null && gained - lost !== delta ? { gained: Math.max(0, delta + lost), lost: Math.max(lost, -delta) } : { gained, lost };
  return { from, to, delta, ...balanced, changed, unchanged, notCompared };
}

export function historyChange(current: StoredReading, previous: StoredReading | null): { delta: number | null; changed: IdItem[] | null } {
  if (!previous) return { delta: null, changed: null };
  const comparison = compareReadings(previous, current);
  return { delta: comparison.delta, changed: comparison.notCompared.length > 0 ? null : comparison.changed.map((change) => change.id) };
}

export function readingParam(value: string | string[] | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  return typeof value === "string" && value.length > 0 && value.length <= 64 ? value : null;
}

export type HealthAddress = { business?: string; reading?: string; from?: string; to?: string; page?: number };

export function healthHref(address: HealthAddress): string {
  const query = new URLSearchParams();
  if (address.business) query.set("business", address.business);
  if (address.reading) query.set("reading", address.reading);
  if (address.from) query.set("from", address.from);
  if (address.to) query.set("to", address.to);
  if (address.page && address.page > 1) query.set("page", String(address.page));
  const text = query.toString();
  return text ? `/app/health?${text}` : "/app/health";
}

export function pageParam(value: string | string[] | undefined): number {
  const n = typeof value === "string" ? Number(value) : NaN;
  return Number.isInteger(n) && n > 0 ? n : 1;
}
