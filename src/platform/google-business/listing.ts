import { list, obj, str, type Obj } from "./json";

export const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] as const;
export type Day = (typeof DAYS)[number];

export const DESCRIPTION_MAX = 750;
export const SERVICE_NAME_MAX = 140;
export const SERVICE_DESCRIPTION_MAX = 300;
const SERVICES_MAX = 200;
export const DAY_INTERVALS_MAX = 3;

export type Period = { day: Day; opens: string; closes: string };
export type ServicePrice = { currency: string; value: number };
export type GoogleService = { name: string; description: string; price?: ServicePrice };

export type GoogleListing = {
  title: string;
  description: string;
  hours: Period[];
  services: GoogleService[];
  structuredCount: number;
  category: string | null;
  canServices: boolean;
  linkMaps: string | null;
};

export type Edit = { descricao?: string; horario?: Period[]; servicos?: GoogleService[] };
export type EditPart = keyof Edit;

export type EditError =
  | "nada"
  | "descricao_longa"
  | "horario_invalido"
  | "horario_sobreposto"
  | "intervalos_demais"
  | "servico_vazio"
  | "servico_longo"
  | "servico_descricao_longa"
  | "servico_repetido"
  | "servicos_demais";

const account = (s: string) => [...s].length;
const row = (v: unknown): string => (typeof v === "string" ? v.replace(/\s+/g, " ").trim() : "");
const paragraph = (v: unknown): string => (typeof v === "string" ? v.replace(/\r\n/g, "\n").trim() : "");
const nameKey = (s: string) => s.normalize("NFC").toLocaleLowerCase("pt-BR").replace(/\s+/g, " ").trim();

function isDay(v: unknown): v is Day {
  return typeof v === "string" && (DAYS as readonly string[]).includes(v);
}

const HOUR = /^([01]\d|2[0-3]):([0-5]\d)$|^24:00$/;

function minutes(h: string): number {
  const [a, b] = h.split(":");
  return Number(a) * 60 + Number(b);
}

function hhmm(v: unknown): string {
  const t = obj(v);
  const h = typeof t.hours === "number" && Number.isInteger(t.hours) ? t.hours : 0;
  const m = typeof t.minutes === "number" && Number.isInteger(t.minutes) ? t.minutes : 0;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

function time(h: string): Obj {
  const [a, b] = h.split(":").map(Number);
  const t: Obj = {};
  if (a) t.hours = a;
  if (b) t.minutes = b;
  return t;
}

const nextDay = (d: Day): Day => DAYS[(DAYS.indexOf(d) + 1) % 7];

const dayRollover = (p: Period) => p.closes !== "24:00" && minutes(p.closes) <= minutes(p.opens);

function sortHours(h: readonly Period[]): Period[] {
  return [...h].sort((a, b) => DAYS.indexOf(a.day) - DAYS.indexOf(b.day) || minutes(a.opens) - minutes(b.opens) || minutes(a.closes) - minutes(b.closes));
}

function readPrice(v: unknown): ServicePrice | null {
  const p = obj(v);
  const currency = str(p.currencyCode);
  if (!currency) return null;
  const units = Number(p.units ?? 0);
  const nanos = typeof p.nanos === "number" ? p.nanos : 0;
  const value = units + nanos / 1e9;
  return Number.isFinite(value) ? { currency: currency, value: value } : null;
}

export function readListing(raw: unknown): GoogleListing {
  const l = obj(raw);
  const hours: Period[] = [];
  for (const p of list(obj(l.regularHours).periods).map(obj)) {
    if (!isDay(p.openDay)) continue;
    let closes = hhmm(p.closeTime);
    if (closes === "00:00" && p.closeDay !== p.openDay) closes = "24:00";
    hours.push({ day: p.openDay, opens: hhmm(p.openTime), closes: closes });
  }
  const services: GoogleService[] = [];
  let structured = 0;
  for (const item of list(l.serviceItems).map(obj)) {
    if (item.structuredServiceItem) {
      structured += 1;
      continue;
    }
    const label = obj(obj(item.freeFormServiceItem).label);
    const name = row(label.displayName);
    if (!name) continue;
    const price = readPrice(item.price);
    services.push(price ? { name: name, description: paragraph(label.description), price: price } : { name: name, description: paragraph(label.description) });
  }
  const meta = obj(l.metadata);
  return {
    title: str(l.title) ?? "",
    description: paragraph(obj(l.profile).description),
    hours: sortHours(hours),
    services: services,
    structuredCount: structured,
    category: str(obj(obj(l.categories).primaryCategory).name),
    canServices: meta.canModifyServiceList !== false,
    linkMaps: str(meta.mapsUri),
  };
}

function readHours(v: unknown): { ok: true; hours: Period[] } | { ok: false; error: EditError } {
  if (!Array.isArray(v) || v.length > 7 * DAY_INTERVALS_MAX) return { ok: false, error: Array.isArray(v) ? "intervalos_demais" : "horario_invalido" };
  const hours: Period[] = [];
  for (const raw of v) {
    const p = obj(raw);
    const opens = typeof p.abre === "string" ? p.abre.trim() : "";
    const closes = typeof p.fecha === "string" ? p.fecha.trim() : "";
    if (!isDay(p.dia) || !HOUR.test(opens) || !HOUR.test(closes) || opens === "24:00" || opens === closes) return { ok: false, error: "horario_invalido" };
    hours.push({ day: p.dia, opens: opens, closes: closes });
  }
  const sorted = sortHours(hours);
  for (const day of DAYS) {
    const ofDay = sorted.filter((p) => p.day === day);
    if (ofDay.length > DAY_INTERVALS_MAX) return { ok: false, error: "intervalos_demais" };
    for (let i = 0; i < ofDay.length; i++) {
      const p = ofDay[i];
      const end = dayRollover(p) || p.closes === "24:00" ? 24 * 60 : minutes(p.closes);
      if (dayRollover(p) && i < ofDay.length - 1) return { ok: false, error: "horario_sobreposto" };
      const next = ofDay[i + 1];
      if (next && minutes(next.opens) < end) return { ok: false, error: "horario_sobreposto" };
    }
  }
  return { ok: true, hours: sorted };
}

function readServices(v: unknown): { ok: true; services: GoogleService[] } | { ok: false; error: EditError } {
  if (!Array.isArray(v)) return { ok: false, error: "servico_vazio" };
  if (v.length > SERVICES_MAX) return { ok: false, error: "servicos_demais" };
  const services: GoogleService[] = [];
  const seenItems = new Set<string>();
  for (const raw of v) {
    const s = obj(raw);
    const name = row(s.nome);
    const description = paragraph(s.descricao);
    if (!name) return { ok: false, error: "servico_vazio" };
    if (account(name) > SERVICE_NAME_MAX) return { ok: false, error: "servico_longo" };
    if (account(description) > SERVICE_DESCRIPTION_MAX) return { ok: false, error: "servico_descricao_longa" };
    const key = nameKey(name);
    if (seenItems.has(key)) return { ok: false, error: "servico_repetido" };
    seenItems.add(key);
    services.push({ name: name, description: description });
  }
  return { ok: true, services: services };
}

export function readEdit(input: unknown): { ok: true; edit: Edit } | { ok: false; error: EditError } {
  const e = obj(input);
  const edit: Edit = {};
  if (e.descricao !== undefined) {
    const d = paragraph(e.descricao);
    if (account(d) > DESCRIPTION_MAX) return { ok: false, error: "descricao_longa" };
    edit.descricao = d;
  }
  if (e.hours !== undefined) {
    const h = readHours(e.hours);
    if (!h.ok) return h;
    edit.horario = h.hours;
  }
  if (e.services !== undefined) {
    const s = readServices(e.services);
    if (!s.ok) return s;
    edit.servicos = s.services;
  }
  if (!Object.keys(edit).length) return { ok: false, error: "nada" };
  return { ok: true, edit };
}

export function googlePeriod(p: Period): Obj {
  if (p.closes === "24:00") return { openDay: p.day, openTime: time(p.opens), closeDay: p.day, closeTime: { hours: 24 } };
  return { openDay: p.day, openTime: time(p.opens), closeDay: dayRollover(p) ? nextDay(p.day) : p.day, closeTime: time(p.closes) };
}

const sameHours = (a: readonly Period[], b: readonly Period[]) => JSON.stringify(sortHours(a)) === JSON.stringify(sortHours(b));
const serviceTexts = (l: readonly GoogleService[]) => JSON.stringify(l.map((s) => [s.name, s.description]));
const sameServices = (a: readonly GoogleService[], b: readonly GoogleService[]) => serviceTexts(a) === serviceTexts(b);

export type BodyError = "sem_categoria" | "servicos_bloqueados";

export function listingBody(raw: unknown, edit: Edit, language: string): { ok: true; mascara: string[]; body: Obj } | { ok: false; error: BodyError } {
  const current = readListing(raw);
  const mascara: string[] = [];
  const body: Obj = {};
  if (edit.descricao !== undefined && edit.descricao !== current.description) {
    mascara.push("profile.description");
    body.profile = { description: edit.descricao };
  }
  if (edit.horario !== undefined && !sameHours(edit.horario, current.hours)) {
    mascara.push("regularHours");
    if (edit.horario.length) body.regularHours = { periods: sortHours(edit.horario).map(googlePeriod) };
  }
  if (edit.servicos !== undefined && !sameServices(edit.servicos, current.services)) {
    if (!current.canServices) return { ok: false, error: "servicos_bloqueados" };
    const items = list(obj(raw).serviceItems).map(obj);
    const newItems = edit.servicos.filter((s) => !current.services.some((a) => nameKey(a.name) === nameKey(s.name)));
    if (newItems.length && !current.category) return { ok: false, error: "sem_categoria" };
    const free = new Map<string, Obj>();
    for (const item of items) {
      const name = row(obj(obj(item.freeFormServiceItem).label).displayName);
      if (!item.structuredServiceItem && name && !free.has(nameKey(name))) free.set(nameKey(name), item);
    }
    const output: Obj[] = items.filter((i) => i.structuredServiceItem);
    for (const s of edit.servicos) {
      const before = free.get(nameKey(s.name));
      const previousLabel = obj(obj(before?.freeFormServiceItem).label);
      const label: Obj = { ...previousLabel, displayName: s.name };
      if (s.description) label.description = s.description;
      else delete label.description;
      if (!label.languageCode) label.languageCode = language;
      if (before) output.push({ ...before, freeFormServiceItem: { ...obj(before.freeFormServiceItem), label } });
      else output.push({ freeFormServiceItem: { category: current.category, label } });
    }
    mascara.push("serviceItems");
    body.serviceItems = output;
  }
  return { ok: true, mascara, body: body };
}

export function mergeServices(noGoogle: readonly GoogleService[], fromApp: readonly { name: string; description: string }[]): { services: GoogleService[]; created: GoogleService[] } {
  const seenItems = new Set(noGoogle.map((s) => nameKey(s.name)));
  const newItems: GoogleService[] = [];
  for (const s of fromApp) {
    const name = row(s.name);
    if (!name || seenItems.has(nameKey(name))) continue;
    seenItems.add(nameKey(name));
    newItems.push({ name: [...name].slice(0, SERVICE_NAME_MAX).join(""), description: [...paragraph(s.description)].slice(0, SERVICE_DESCRIPTION_MAX).join("") });
  }
  return { services: [...noGoogle, ...newItems], created: newItems };
}

export function isOnGoogle(name: string, noGoogle: readonly GoogleService[]): boolean {
  const k = nameKey(name);
  return noGoogle.some((s) => nameKey(s.name) === k);
}

export type ServiceChange = { type: "novo" | "alterado" | "removido"; before: GoogleService | null; after: GoogleService | null };

export function serviceChanges(before: readonly GoogleService[], after: readonly GoogleService[]): { changes: ServiceChange[]; unchanged: number } {
  const old = new Map(before.map((s) => [nameKey(s.name), s]));
  const kept = new Set<string>();
  const changes: ServiceChange[] = [];
  let same = 0;
  for (const s of after) {
    const key = nameKey(s.name);
    const previous = old.get(key);
    kept.add(key);
    if (!previous) changes.push({ type: "novo", before: null, after: s });
    else if (previous.name !== s.name || previous.description !== s.description) changes.push({ type: "alterado", before: previous, after: { ...s, ...(previous.price ? { price: previous.price } : {}) } });
    else same += 1;
  }
  for (const s of before) if (!kept.has(nameKey(s.name))) changes.push({ type: "removido", before: s, after: null });
  return { changes: changes, unchanged: same };
}
