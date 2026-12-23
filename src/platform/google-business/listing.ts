export const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"] as const;
export type Day = (typeof DAYS)[number];

export const DESCRIPTION_MAX = 750;
export const SERVICE_NAME_MAX = 140;
export const SERVICE_DESCRIPTION_MAX = 300;
const SERVICES_MAX = 200;
export const DAY_INTERVALS_MAX = 3;

export type Period = { dia: Day; abre: string; fecha: string };
export type ServicePrice = { moeda: string; valor: number };
export type GoogleService = { nome: string; descricao: string; preco?: ServicePrice };

export type GoogleListing = {
  titulo: string;
  descricao: string;
  horario: Period[];
  servicos: GoogleService[];
  estruturados: number;
  categoria: string | null;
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

type Obj = Record<string, unknown>;
const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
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

function tempo(h: string): Obj {
  const [a, b] = h.split(":").map(Number);
  const t: Obj = {};
  if (a) t.hours = a;
  if (b) t.minutes = b;
  return t;
}

const nextDay = (d: Day): Day => DAYS[(DAYS.indexOf(d) + 1) % 7];

const dayRollover = (p: Period) => p.fecha !== "24:00" && minutes(p.fecha) <= minutes(p.abre);

function sortHours(h: readonly Period[]): Period[] {
  return [...h].sort((a, b) => DAYS.indexOf(a.dia) - DAYS.indexOf(b.dia) || minutes(a.abre) - minutes(b.abre) || minutes(a.fecha) - minutes(b.fecha));
}

function readPrice(v: unknown): ServicePrice | null {
  const p = obj(v);
  const currency = str(p.currencyCode);
  if (!currency) return null;
  const units = Number(p.units ?? 0);
  const nanos = typeof p.nanos === "number" ? p.nanos : 0;
  const value = units + nanos / 1e9;
  return Number.isFinite(value) ? { moeda: currency, valor: value } : null;
}

export function readListing(raw: unknown): GoogleListing {
  const l = obj(raw);
  const hours: Period[] = [];
  for (const p of list(obj(l.regularHours).periods).map(obj)) {
    if (!isDay(p.openDay)) continue;
    let closes = hhmm(p.closeTime);
    if (closes === "00:00" && p.closeDay !== p.openDay) closes = "24:00";
    hours.push({ dia: p.openDay, abre: hhmm(p.openTime), fecha: closes });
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
    services.push(price ? { nome: name, descricao: paragraph(label.description), preco: price } : { nome: name, descricao: paragraph(label.description) });
  }
  const meta = obj(l.metadata);
  return {
    titulo: str(l.title) ?? "",
    descricao: paragraph(obj(l.profile).description),
    horario: sortHours(hours),
    servicos: services,
    estruturados: structured,
    categoria: str(obj(obj(l.categories).primaryCategory).name),
    canServices: meta.canModifyServiceList !== false,
    linkMaps: str(meta.mapsUri),
  };
}

function readHours(v: unknown): { ok: true; horario: Period[] } | { ok: false; erro: EditError } {
  if (!Array.isArray(v) || v.length > 7 * DAY_INTERVALS_MAX) return { ok: false, erro: Array.isArray(v) ? "intervalos_demais" : "horario_invalido" };
  const hours: Period[] = [];
  for (const raw of v) {
    const p = obj(raw);
    const opens = typeof p.abre === "string" ? p.abre.trim() : "";
    const closes = typeof p.fecha === "string" ? p.fecha.trim() : "";
    if (!isDay(p.dia) || !HOUR.test(opens) || !HOUR.test(closes) || opens === "24:00" || opens === closes) return { ok: false, erro: "horario_invalido" };
    hours.push({ dia: p.dia, abre: opens, fecha: closes });
  }
  const sorted = sortHours(hours);
  for (const day of DAYS) {
    const ofDay = sorted.filter((p) => p.dia === day);
    if (ofDay.length > DAY_INTERVALS_MAX) return { ok: false, erro: "intervalos_demais" };
    for (let i = 0; i < ofDay.length; i++) {
      const p = ofDay[i];
      const end = dayRollover(p) || p.fecha === "24:00" ? 24 * 60 : minutes(p.fecha);
      if (dayRollover(p) && i < ofDay.length - 1) return { ok: false, erro: "horario_sobreposto" };
      const prox = ofDay[i + 1];
      if (prox && minutes(prox.abre) < end) return { ok: false, erro: "horario_sobreposto" };
    }
  }
  return { ok: true, horario: sorted };
}

function readServices(v: unknown): { ok: true; servicos: GoogleService[] } | { ok: false; erro: EditError } {
  if (!Array.isArray(v)) return { ok: false, erro: "servico_vazio" };
  if (v.length > SERVICES_MAX) return { ok: false, erro: "servicos_demais" };
  const services: GoogleService[] = [];
  const seenItems = new Set<string>();
  for (const raw of v) {
    const s = obj(raw);
    const name = row(s.nome);
    const description = paragraph(s.descricao);
    if (!name) return { ok: false, erro: "servico_vazio" };
    if (account(name) > SERVICE_NAME_MAX) return { ok: false, erro: "servico_longo" };
    if (account(description) > SERVICE_DESCRIPTION_MAX) return { ok: false, erro: "servico_descricao_longa" };
    const key = nameKey(name);
    if (seenItems.has(key)) return { ok: false, erro: "servico_repetido" };
    seenItems.add(key);
    services.push({ nome: name, descricao: description });
  }
  return { ok: true, servicos: services };
}

export function readEdit(input: unknown): { ok: true; edit: Edit } | { ok: false; erro: EditError } {
  const e = obj(input);
  const edit: Edit = {};
  if (e.descricao !== undefined) {
    const d = paragraph(e.descricao);
    if (account(d) > DESCRIPTION_MAX) return { ok: false, erro: "descricao_longa" };
    edit.descricao = d;
  }
  if (e.horario !== undefined) {
    const h = readHours(e.horario);
    if (!h.ok) return h;
    edit.horario = h.horario;
  }
  if (e.servicos !== undefined) {
    const s = readServices(e.servicos);
    if (!s.ok) return s;
    edit.servicos = s.servicos;
  }
  if (!Object.keys(edit).length) return { ok: false, erro: "nada" };
  return { ok: true, edit };
}

export function googlePeriod(p: Period): Obj {
  if (p.fecha === "24:00") return { openDay: p.dia, openTime: tempo(p.abre), closeDay: p.dia, closeTime: { hours: 24 } };
  return { openDay: p.dia, openTime: tempo(p.abre), closeDay: dayRollover(p) ? nextDay(p.dia) : p.dia, closeTime: tempo(p.fecha) };
}

const sameHours = (a: readonly Period[], b: readonly Period[]) => JSON.stringify(sortHours(a)) === JSON.stringify(sortHours(b));
const serviceTexts = (l: readonly GoogleService[]) => JSON.stringify(l.map((s) => [s.nome, s.descricao]));
const sameServices = (a: readonly GoogleService[], b: readonly GoogleService[]) => serviceTexts(a) === serviceTexts(b);

export type BodyError = "sem_categoria" | "servicos_bloqueados";

export function listingBody(raw: unknown, edit: Edit, language: string): { ok: true; mascara: string[]; corpo: Obj } | { ok: false; erro: BodyError } {
  const current = readListing(raw);
  const mascara: string[] = [];
  const body: Obj = {};
  if (edit.descricao !== undefined && edit.descricao !== current.descricao) {
    mascara.push("profile.description");
    body.profile = { description: edit.descricao };
  }
  if (edit.horario !== undefined && !sameHours(edit.horario, current.horario)) {
    mascara.push("regularHours");
    if (edit.horario.length) body.regularHours = { periods: sortHours(edit.horario).map(googlePeriod) };
  }
  if (edit.servicos !== undefined && !sameServices(edit.servicos, current.servicos)) {
    if (!current.canServices) return { ok: false, erro: "servicos_bloqueados" };
    const items = list(obj(raw).serviceItems).map(obj);
    const newItems = edit.servicos.filter((s) => !current.servicos.some((a) => nameKey(a.nome) === nameKey(s.nome)));
    if (newItems.length && !current.categoria) return { ok: false, erro: "sem_categoria" };
    const free = new Map<string, Obj>();
    for (const item of items) {
      const name = row(obj(obj(item.freeFormServiceItem).label).displayName);
      if (!item.structuredServiceItem && name && !free.has(nameKey(name))) free.set(nameKey(name), item);
    }
    const output: Obj[] = items.filter((i) => i.structuredServiceItem);
    for (const s of edit.servicos) {
      const before = free.get(nameKey(s.nome));
      const previousLabel = obj(obj(before?.freeFormServiceItem).label);
      const label: Obj = { ...previousLabel, displayName: s.nome };
      if (s.descricao) label.description = s.descricao;
      else delete label.description;
      if (!label.languageCode) label.languageCode = language;
      if (before) output.push({ ...before, freeFormServiceItem: { ...obj(before.freeFormServiceItem), label } });
      else output.push({ freeFormServiceItem: { category: current.categoria, label } });
    }
    mascara.push("serviceItems");
    body.serviceItems = output;
  }
  return { ok: true, mascara, corpo: body };
}

export function mergeServices(noGoogle: readonly GoogleService[], fromApp: readonly { name: string; description: string }[]): { servicos: GoogleService[]; novos: GoogleService[] } {
  const seenItems = new Set(noGoogle.map((s) => nameKey(s.nome)));
  const newItems: GoogleService[] = [];
  for (const s of fromApp) {
    const name = row(s.name);
    if (!name || seenItems.has(nameKey(name))) continue;
    seenItems.add(nameKey(name));
    newItems.push({ nome: [...name].slice(0, SERVICE_NAME_MAX).join(""), descricao: [...paragraph(s.description)].slice(0, SERVICE_DESCRIPTION_MAX).join("") });
  }
  return { servicos: [...noGoogle, ...newItems], novos: newItems };
}

export function isOnGoogle(name: string, noGoogle: readonly GoogleService[]): boolean {
  const k = nameKey(name);
  return noGoogle.some((s) => nameKey(s.nome) === k);
}

export type ServiceChange = { tipo: "novo" | "alterado" | "removido"; antes: GoogleService | null; depois: GoogleService | null };

export function serviceChanges(before: readonly GoogleService[], after: readonly GoogleService[]): { mudancas: ServiceChange[]; iguais: number } {
  const old = new Map(before.map((s) => [nameKey(s.nome), s]));
  const kept = new Set<string>();
  const changes: ServiceChange[] = [];
  let same = 0;
  for (const s of after) {
    const key = nameKey(s.nome);
    const previous = old.get(key);
    kept.add(key);
    if (!previous) changes.push({ tipo: "novo", antes: null, depois: s });
    else if (previous.nome !== s.nome || previous.descricao !== s.descricao) changes.push({ tipo: "alterado", antes: previous, depois: { ...s, ...(previous.preco ? { preco: previous.preco } : {}) } });
    else same += 1;
  }
  for (const s of before) if (!kept.has(nameKey(s.nome))) changes.push({ tipo: "removido", antes: s, depois: null });
  return { mudancas: changes, iguais: same };
}
