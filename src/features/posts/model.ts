declare const dayMark: unique symbol;
export type Day = string & { readonly [dayMark]: "Dia" };

const POST_KINDS = ["novidade", "oferta", "evento"] as const;
export type PostKind = (typeof POST_KINDS)[number];

export const POST_KIND_ATTR: Record<PostKind, string> = { novidade: "update", oferta: "offer", evento: "event" };

export const TITLE_LIMIT = 58;
export const TEXT_LIMIT = 1500;

const SAMPLE_PHONE = "+5545998887766";
export const SAMPLE_BUSINESS = "Pet do Iguaçu";

type Cta =
  | { tipo: "nenhum" }
  | { tipo: "ligar" }
  | { tipo: "saber_mais"; url: string }
  | { tipo: "reservar"; url: string }
  | { tipo: "pedir"; url: string };

export type PostTexts = {
  locale: string;
  tipo: Record<PostKind, string>;
  cta: Record<Cta["tipo"], string>;
  aprovado: string;
  rascunho: string;
  postGoogle: string;
  botao: string;
  rodape: string;
};

export const POST_TEXTS_EN: PostTexts = {
  locale: "en",
  tipo: { novidade: "Update", oferta: "Offer", evento: "Event" },
  cta: { nenhum: "No button", ligar: "Call", saber_mais: "Learn more", reservar: "Book", pedir: "Order" },
  aprovado: "approved",
  rascunho: "draft",
  postGoogle: "Google post",
  botao: "Button",
  rodape: "Paste this into the Google post. Open Map SEO does not publish to Google.",
};

type SampleText = { titulo: string; texto: string };
export type PostSample = { banho: SampleText; tosa: SampleText; adoption: SampleText };

const SAMPLE_POSTS_EN: PostSample = {
  banho: {
    titulo: "Bath and groom hours",
    texto: "This week's bath and groom slots open Wednesday at 2pm and 4pm, and Thursday at 10am. The button books the time.",
  },
  tosa: {
    titulo: "Tuesday grooming, 20% off",
    texto: "Every Tuesday, grooming for small dogs is 20% off. Book by Friday.",
  },
  adoption: {
    titulo: "Adoption fair in the yard",
    texto: "Saturday, 9am to 1pm, the adoption fair takes the shop yard. Bring proof of address if you want to adopt.",
  },
};

type Body = {
  id: string;
  tipo: PostKind;
  titulo: string;
  texto: string;
  dia: Day;
  cta: Cta;
  profileId?: string;
  imageUrl?: string;
};

export type Post = (Body & { fase: "rascunho" }) | (Body & { fase: "aprovado"; aprovadoEm: string });

export type Agenda = {
  telefone: string;
  posts: Post[];
  timeZone?: string;
};

export type PostInput = {
  id: string;
  tipo: string;
  titulo: string;
  texto: string;
  dia: string;
  cta: { tipo: string; url?: string };
  profileId?: string;
  imageUrl?: string;
};

export type Command =
  | ({ tipo: "criar"; postType: string } & Omit<PostInput, "tipo">)
  | { tipo: "editar"; id: string; postType?: string; titulo?: string; texto?: string; dia?: string; cta?: PostInput["cta"]; imageUrl?: string | null }
  | { tipo: "mover"; id: string; dia: string }
  | { tipo: "aprovar"; id: string; agora: string }
  | { tipo: "reabrir"; id: string }
  | { tipo: "telefone"; telefone: string }
  | { tipo: "fuso"; timeZone: string }
  | { tipo: "apagar"; id: string };

export type Ok<T> = { ok: true; valor: T };
export const POST_ERRORS = ["id", "tipo", "titulo", "texto", "dia", "cta", "aprovarAntes", "telefone", "idRepetido", "fora", "hora", "reabrirAntes", "fuso", "image"] as const;
export type PostErrorCode = (typeof POST_ERRORS)[number];
export type PostError = { ok: false; erro: PostErrorCode };
export type AgendaOk = { ok: true; agenda: Agenda };

const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MES = /^\d{4}-(0[1-9]|1[0-2])$/;
const ID = /^[a-z0-9][a-z0-9-]{1,39}$/;
const HOUR = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const URL = /^https:\/\/\S{3,300}$/;
const IMAGE_URL = /^https:\/\/\S{3,2000}$/;
const PROFILE_ID = /^[A-Za-z0-9_-]{1,64}$/;

export function isProfileId(value: unknown): value is string {
  return typeof value === "string" && PROFILE_ID.test(value);
}

export function validTimeZone(value: unknown): value is string {
  if (typeof value !== "string" || !value || value.length > 64) return false;
  try {
    new Intl.DateTimeFormat("en-US", { timeZone: value });
    return true;
  } catch {
    return false;
  }
}

function isDay(value: string): value is Day {
  if (!DAY.test(value)) return false;
  const [year, mes, day] = value.split("-").map(Number);
  const data = new Date(Date.UTC(year, mes - 1, day));
  return data.getUTCFullYear() === year && data.getUTCMonth() === mes - 1 && data.getUTCDate() === day;
}

export function dayOf(raw: string): Day | null {
  return isDay(raw) ? raw : null;
}

function isKind(value: string): value is PostKind {
  return value === "novidade" || value === "oferta" || value === "evento";
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === "object" && value !== null && !Array.isArray(value);
}

function ctaDe(raw: { tipo: string; url?: string }): Cta | null {
  if (raw.tipo === "nenhum" || raw.tipo === "ligar") return { tipo: raw.tipo };
  if (raw.tipo !== "saber_mais" && raw.tipo !== "reservar" && raw.tipo !== "pedir") return null;
  const url = (raw.url ?? "").trim();
  if (!URL.test(url)) return null;
  return { tipo: raw.tipo, url };
}

function bodyOf(input: PostInput): Ok<Body> | PostError {
  const id = input.id.trim();
  if (!ID.test(id)) return { ok: false, erro: "id" };
  if (!isKind(input.tipo)) return { ok: false, erro: "tipo" };
  const title = input.titulo.trim();
  const text = input.texto.trim();
  if (!title || title.length > TITLE_LIMIT) return { ok: false, erro: "titulo" };
  if (!text || text.length > TEXT_LIMIT) return { ok: false, erro: "texto" };
  const day = dayOf(input.dia);
  if (!day) return { ok: false, erro: "dia" };
  const cta = ctaDe(input.cta);
  if (!cta) return { ok: false, erro: "cta" };
  if (input.profileId !== undefined && !isProfileId(input.profileId)) return { ok: false, erro: "id" };
  const imageUrl = input.imageUrl?.trim();
  if (imageUrl !== undefined && imageUrl !== "" && !isImageUrl(imageUrl)) return { ok: false, erro: "image" };
  return { ok: true, valor: { id, tipo: input.tipo, titulo: title, texto: text, dia: day, cta, ...(input.profileId ? { profileId: input.profileId } : {}), ...(imageUrl ? { imageUrl } : {}) } };
}

export function isImageUrl(value: unknown): value is string {
  if (typeof value !== "string" || !IMAGE_URL.test(value)) return false;
  try {
    return new globalThis.URL(value).protocol === "https:";
  } catch {
    return false;
  }
}

export function createDraft(input: PostInput): Ok<Post> | PostError {
  const body = bodyOf(input);
  if (!body.ok) return body;
  return { ok: true, valor: { ...body.valor, fase: "rascunho" } };
}

export function approve(post: Post, nowIso: string): Post {
  if (post.fase === "aprovado") return post;
  return { ...post, fase: "aprovado", aprovadoEm: nowIso };
}

export function reopen(post: Post): Post {
  if (post.fase === "rascunho") return post;
  return {
    id: post.id,
    tipo: post.tipo,
    titulo: post.titulo,
    texto: post.texto,
    dia: post.dia,
    cta: post.cta,
    ...(post.profileId ? { profileId: post.profileId } : {}),
    ...(post.imageUrl ? { imageUrl: post.imageUrl } : {}),
    fase: "rascunho",
  };
}

function whatsappPhone(raw: string): string | null {
  const text = raw.trim();
  const digits = text.replace(/\D/g, "");
  const complete = (number: string) => (number.length >= 8 && number.length <= 15 ? `+${number}` : null);
  if (text.startsWith("+")) return complete(digits);
  if (text.startsWith("00")) return complete(digits.slice(2));
  if (digits.length === 10 || digits.length === 11) return `+55${digits}`;
  return digits.length >= 12 ? complete(digits) : null;
}

function formatDay(day: Day, locale: string): string {
  const [year, mes, dayOfMonth] = day.split("-").map(Number);
  return new Intl.DateTimeFormat(locale, { timeZone: "UTC", day: "numeric", month: "long" }).format(new Date(Date.UTC(year, mes - 1, dayOfMonth)));
}

export function accessibleName(post: Post, texts: PostTexts = POST_TEXTS_EN): string {
  const phase = post.fase === "aprovado" ? texts.aprovado : texts.rascunho;
  return `${post.titulo}. ${texts.tipo[post.tipo]}, ${phase}, ${formatDay(post.dia, texts.locale)}`;
}

function whatsappText(post: Post, texts: PostTexts = POST_TEXTS_EN): string {
  const rows = [
    `${texts.postGoogle} · ${texts.tipo[post.tipo]}`,
    formatDay(post.dia, texts.locale),
    "",
    post.titulo,
    "",
    post.texto,
  ];
  if (post.cta.tipo !== "nenhum") {
    rows.push("", `${texts.botao}: ${texts.cta[post.cta.tipo]}`);
    if (post.cta.tipo !== "ligar") rows.push(post.cta.url);
  }
  rows.push("", texts.rodape);
  return rows.join("\n");
}

export function linkWhatsapp(post: Post, phone: string, texts: PostTexts = POST_TEXTS_EN): Ok<{ url: string }> | PostError {
  if (post.fase !== "aprovado") return { ok: false, erro: "aprovarAntes" };
  const number = whatsappPhone(phone);
  if (!number) return { ok: false, erro: "telefone" };
  return { ok: true, valor: { url: `https://wa.me/${number.slice(1)}?text=${encodeURIComponent(whatsappText(post, texts))}` } };
}

export function postsDoMes(posts: readonly Post[], mes: string): Post[] {
  return posts
    .filter((post) => post.dia.startsWith(`${mes}-`))
    .slice()
    .sort((a, b) => a.dia.localeCompare(b.dia) || a.titulo.localeCompare(b.titulo, "en"));
}

export function gradeDoMes(mes: string): { empty: number; dias: Day[] } | null {
  if (!MES.test(mes)) return null;
  const [year, monthNumber] = mes.split("-").map(Number);
  const total = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const days: Day[] = [];
  for (let day = 1; day <= total; day += 1) {
    const value = dayOf(`${mes}-${String(day).padStart(2, "0")}`);
    if (value) days.push(value);
  }
  return { empty: new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay(), dias: days };
}

function requirePost(result: Ok<Post> | PostError): Post {
  if (!result.ok) throw new Error(result.erro);
  return result.valor;
}

export function fictionalPosts(today: Day, sample: PostSample = SAMPLE_POSTS_EN): Post[] {
  const mes = today.slice(0, 7);
  const news = requirePost(createDraft({
    id: "ex-banho",
    tipo: "novidade",
    ...sample.banho,
    dia: `${mes}-04`,
    cta: { tipo: "reservar", url: "https://petdoiguacu.example/bath" },
  }));
  const offer = approve(requirePost(createDraft({
    id: "ex-tosa",
    tipo: "oferta",
    ...sample.tosa,
    dia: `${mes}-10`,
    cta: { tipo: "reservar", url: "https://petdoiguacu.example/groom" },
  })), `${mes}-01T15:00:00.000Z`);
  const event = requirePost(createDraft({
    id: "ex-adocao",
    tipo: "evento",
    ...sample.adoption,
    dia: `${mes}-21`,
    cta: { tipo: "saber_mais", url: "https://petdoiguacu.example/adoption" },
  }));
  return [news, offer, event];
}

export function sampleSchedule(today: Day, sample: PostSample = SAMPLE_POSTS_EN): Agenda {
  return { telefone: SAMPLE_PHONE, posts: fictionalPosts(today, sample) };
}

function postDe(raw: unknown): Post | null {
  if (!isRecord(raw)) return null;
  if (typeof raw.id !== "string" || typeof raw.tipo !== "string" || typeof raw.titulo !== "string") return null;
  if (typeof raw.texto !== "string" || typeof raw.dia !== "string" || !isRecord(raw.cta) || typeof raw.cta.tipo !== "string") return null;
  const created = createDraft({
    id: raw.id,
    tipo: raw.tipo,
    titulo: raw.titulo,
    texto: raw.texto,
    dia: raw.dia,
    cta: { tipo: raw.cta.tipo, url: typeof raw.cta.url === "string" ? raw.cta.url : undefined },
    ...(isProfileId(raw.profileId) ? { profileId: raw.profileId } : {}),
    ...(typeof raw.imageUrl === "string" ? { imageUrl: raw.imageUrl } : {}),
  });
  if (!created.ok) return null;
  if (raw.fase === "rascunho" || raw.fase === undefined) return created.valor;
  if (raw.fase !== "aprovado" || typeof raw.aprovadoEm !== "string" || !HOUR.test(raw.aprovadoEm)) return null;
  return approve(created.valor, raw.aprovadoEm);
}

export function agendaDe(raw: unknown): Agenda | null {
  if (!isRecord(raw) || typeof raw.telefone !== "string" || !Array.isArray(raw.posts)) return null;
  const phone = raw.telefone === "" ? "" : whatsappPhone(raw.telefone);
  if (phone === null) return null;
  const posts: Post[] = [];
  for (const item of raw.posts) {
    const post = postDe(item);
    if (!post || posts.some((current) => current.id === post.id)) return null;
    posts.push(post);
  }
  return validTimeZone(raw.timeZone) ? { telefone: phone, posts, timeZone: raw.timeZone } : { telefone: phone, posts };
}

function swap(agenda: Agenda, id: string, post: Post): Agenda {
  return { ...agenda, posts: agenda.posts.map((current) => (current.id === id ? post : current)) };
}

function imageOf(command: Command, current: Post): { imageUrl?: string } {
  if (command.tipo === "editar" && command.imageUrl !== undefined) return command.imageUrl ? { imageUrl: command.imageUrl } : {};
  return current.imageUrl ? { imageUrl: current.imageUrl } : {};
}

export function apply(agenda: Agenda, command: Command): AgendaOk | PostError {
  if (command.tipo === "telefone") {
    const phone = whatsappPhone(command.telefone);
    if (!phone) return { ok: false, erro: "telefone" };
    return { ok: true, agenda: { ...agenda, telefone: phone } };
  }
  if (command.tipo === "fuso") {
    if (!validTimeZone(command.timeZone)) return { ok: false, erro: "fuso" };
    return { ok: true, agenda: { ...agenda, timeZone: command.timeZone } };
  }
  if (command.tipo === "criar") {
    if (agenda.posts.some((post) => post.id === command.id.trim())) return { ok: false, erro: "idRepetido" };
    const created = createDraft({ ...command, tipo: command.postType });
    if (!created.ok) return created;
    return { ok: true, agenda: { ...agenda, posts: [...agenda.posts, created.valor] } };
  }
  if (command.tipo === "apagar") {
    return { ok: true, agenda: { ...agenda, posts: agenda.posts.filter((post) => post.id !== command.id) } };
  }

  const current = agenda.posts.find((post) => post.id === command.id);
  if (!current) return { ok: false, erro: "fora" };

  if (command.tipo === "aprovar") {
    if (!HOUR.test(command.agora)) return { ok: false, erro: "hora" };
    return { ok: true, agenda: swap(agenda, current.id, approve(current, command.agora)) };
  }
  if (command.tipo === "reabrir") {
    return { ok: true, agenda: swap(agenda, current.id, reopen(current)) };
  }
  if (current.fase !== "rascunho") return { ok: false, erro: "reabrirAntes" };

  const input: PostInput = {
    id: current.id,
    tipo: command.tipo === "editar" && command.postType ? command.postType : current.tipo,
    titulo: command.tipo === "editar" && command.titulo !== undefined ? command.titulo : current.titulo,
    texto: command.tipo === "editar" && command.texto !== undefined ? command.texto : current.texto,
    dia: command.tipo === "mover" ? command.dia : command.tipo === "editar" && command.dia !== undefined ? command.dia : current.dia,
    cta: command.tipo === "editar" && command.cta ? command.cta : current.cta,
    ...(current.profileId ? { profileId: current.profileId } : {}),
    ...imageOf(command, current),
  };
  const edited = createDraft(input);
  if (!edited.ok) return edited;
  return { ok: true, agenda: swap(agenda, current.id, edited.valor) };
}
