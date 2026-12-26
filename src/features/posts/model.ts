declare const dayMark: unique symbol;
export type Day = string & { readonly [dayMark]: "Dia" };

const POST_KINDS = ["novidade", "oferta", "evento"] as const;
export type PostKind = (typeof POST_KINDS)[number];

export const POST_KIND_ATTR: Record<PostKind, string> = { novidade: "update", oferta: "offer", evento: "event" };

export const TITLE_LIMIT = 58;
export const TEXT_LIMIT = 1500;

type Cta =
  | { tipo: "nenhum" }
  | { tipo: "ligar" }
  | { tipo: "saber_mais"; url: string }
  | { tipo: "reservar"; url: string }
  | { tipo: "pedir"; url: string };

export type PostTexts = {
  locale: string;
  type: Record<PostKind, string>;
  cta: Record<Cta["tipo"], string>;
  approved: string;
  draft: string;
};

type SampleText = { titulo: string; texto: string };
export type PostSample = { bath: SampleText; grooming: SampleText; adoption: SampleText };

const SAMPLE_POSTS_EN: PostSample = {
  bath: {
    titulo: "Bath and groom hours",
    texto: "This week's bath and groom slots open Wednesday at 2pm and 4pm, and Thursday at 10am. The button books the time.",
  },
  grooming: {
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

export type PostSchedule = {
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
  | { tipo: "aprovar"; id: string; now: string }
  | { tipo: "reabrir"; id: string }
  | { tipo: "fuso"; timeZone: string }
  | { tipo: "apagar"; id: string };

export type Ok<T> = { ok: true; value: T };
export const POST_ERRORS = ["id", "tipo", "titulo", "texto", "dia", "cta", "aprovarAntes", "idRepetido", "fora", "hora", "reabrirAntes", "fuso", "image"] as const;
export type PostErrorCode = (typeof POST_ERRORS)[number];
export type PostError = { ok: false; error: PostErrorCode };
export type ScheduleOk = { ok: true; schedule: PostSchedule };

const DAY = /^\d{4}-(0[1-9]|1[0-2])-(0[1-9]|[12]\d|3[01])$/;
const MONTH = /^\d{4}-(0[1-9]|1[0-2])$/;
const ID = /^[a-z0-9][a-z0-9-]{1,39}$/;
const HOUR = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}\.\d{3}Z$/;
const URL = /^https:\/\/\S{3,300}$/;
const IMAGE_URL = /^https:\/\/\S{3,2000}$/;
const PROFILE_ID = /^[A-Za-z0-9_-]{1,64}$/;

function isProfileId(value: unknown): value is string {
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
  const [year, month, day] = value.split("-").map(Number);
  const data = new Date(Date.UTC(year, month - 1, day));
  return data.getUTCFullYear() === year && data.getUTCMonth() === month - 1 && data.getUTCDate() === day;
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

function ctaOf(raw: { tipo: string; url?: string }): Cta | null {
  if (raw.tipo === "nenhum" || raw.tipo === "ligar") return { tipo: raw.tipo };
  if (raw.tipo !== "saber_mais" && raw.tipo !== "reservar" && raw.tipo !== "pedir") return null;
  const url = (raw.url ?? "").trim();
  if (!URL.test(url)) return null;
  return { tipo: raw.tipo, url };
}

function bodyOf(input: PostInput): Ok<Body> | PostError {
  const id = input.id.trim();
  if (!ID.test(id)) return { ok: false, error: "id" };
  if (!isKind(input.tipo)) return { ok: false, error: "tipo" };
  const title = input.titulo.trim();
  const text = input.texto.trim();
  if (!title || title.length > TITLE_LIMIT) return { ok: false, error: "titulo" };
  if (!text || text.length > TEXT_LIMIT) return { ok: false, error: "texto" };
  const day = dayOf(input.dia);
  if (!day) return { ok: false, error: "dia" };
  const cta = ctaOf(input.cta);
  if (!cta) return { ok: false, error: "cta" };
  if (input.profileId !== undefined && !isProfileId(input.profileId)) return { ok: false, error: "id" };
  const imageUrl = input.imageUrl?.trim();
  if (imageUrl !== undefined && imageUrl !== "" && !isImageUrl(imageUrl)) return { ok: false, error: "image" };
  return { ok: true, value: { id, tipo: input.tipo, titulo: title, texto: text, dia: day, cta, ...(input.profileId ? { profileId: input.profileId } : {}), ...(imageUrl ? { imageUrl } : {}) } };
}

function isImageUrl(value: unknown): value is string {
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
  return { ok: true, value: { ...body.value, fase: "rascunho" } };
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

export function postsOfMonth(posts: readonly Post[], month: string): Post[] {
  return posts
    .filter((post) => post.dia.startsWith(`${month}-`))
    .slice()
    .sort((a, b) => a.dia.localeCompare(b.dia) || a.titulo.localeCompare(b.titulo, "en"));
}

export function monthGrid(month: string): { empty: number; days: Day[] } | null {
  if (!MONTH.test(month)) return null;
  const [year, monthNumber] = month.split("-").map(Number);
  const total = new Date(Date.UTC(year, monthNumber, 0)).getUTCDate();
  const days: Day[] = [];
  for (let day = 1; day <= total; day += 1) {
    const value = dayOf(`${month}-${String(day).padStart(2, "0")}`);
    if (value) days.push(value);
  }
  return { empty: new Date(Date.UTC(year, monthNumber - 1, 1)).getUTCDay(), days };
}

function requirePost(result: Ok<Post> | PostError): Post {
  if (!result.ok) throw new Error(result.error);
  return result.value;
}

export function fictionalPosts(today: Day, sample: PostSample = SAMPLE_POSTS_EN): Post[] {
  const month = today.slice(0, 7);
  const news = requirePost(createDraft({
    id: "ex-banho",
    tipo: "novidade",
    ...sample.bath,
    dia: `${month}-04`,
    cta: { tipo: "reservar", url: "https://petdoiguacu.example/bath" },
  }));
  const offer = approve(requirePost(createDraft({
    id: "ex-tosa",
    tipo: "oferta",
    ...sample.grooming,
    dia: `${month}-10`,
    cta: { tipo: "reservar", url: "https://petdoiguacu.example/groom" },
  })), `${month}-01T15:00:00.000Z`);
  const event = requirePost(createDraft({
    id: "ex-adocao",
    tipo: "evento",
    ...sample.adoption,
    dia: `${month}-21`,
    cta: { tipo: "saber_mais", url: "https://petdoiguacu.example/adoption" },
  }));
  return [news, offer, event];
}

export function sampleSchedule(today: Day, sample: PostSample = SAMPLE_POSTS_EN): PostSchedule {
  return { posts: fictionalPosts(today, sample) };
}

function postOf(raw: unknown): Post | null {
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
  if (raw.fase === "rascunho" || raw.fase === undefined) return created.value;
  if (raw.fase !== "aprovado" || typeof raw.aprovadoEm !== "string" || !HOUR.test(raw.aprovadoEm)) return null;
  return approve(created.value, raw.aprovadoEm);
}

export function scheduleOf(raw: unknown): PostSchedule | null {
  if (!isRecord(raw) || !Array.isArray(raw.posts)) return null;
  const posts: Post[] = [];
  for (const item of raw.posts) {
    const post = postOf(item);
    if (!post || posts.some((current) => current.id === post.id)) return null;
    posts.push(post);
  }
  return validTimeZone(raw.timeZone) ? { posts, timeZone: raw.timeZone } : { posts };
}

function swap(schedule: PostSchedule, id: string, post: Post): PostSchedule {
  return { ...schedule, posts: schedule.posts.map((current) => (current.id === id ? post : current)) };
}

function imageOf(command: Command, current: Post): { imageUrl?: string } {
  if (command.tipo === "editar" && command.imageUrl !== undefined) return command.imageUrl ? { imageUrl: command.imageUrl } : {};
  return current.imageUrl ? { imageUrl: current.imageUrl } : {};
}

export function apply(schedule: PostSchedule, command: Command): ScheduleOk | PostError {
  if (command.tipo === "fuso") {
    if (!validTimeZone(command.timeZone)) return { ok: false, error: "fuso" };
    return { ok: true, schedule: { ...schedule, timeZone: command.timeZone } };
  }
  if (command.tipo === "criar") {
    if (schedule.posts.some((post) => post.id === command.id.trim())) return { ok: false, error: "idRepetido" };
    const created = createDraft({ ...command, tipo: command.postType });
    if (!created.ok) return created;
    return { ok: true, schedule: { ...schedule, posts: [...schedule.posts, created.value] } };
  }
  if (command.tipo === "apagar") {
    return { ok: true, schedule: { ...schedule, posts: schedule.posts.filter((post) => post.id !== command.id) } };
  }

  const current = schedule.posts.find((post) => post.id === command.id);
  if (!current) return { ok: false, error: "fora" };

  if (command.tipo === "aprovar") {
    if (!HOUR.test(command.now)) return { ok: false, error: "hora" };
    return { ok: true, schedule: swap(schedule, current.id, approve(current, command.now)) };
  }
  if (command.tipo === "reabrir") {
    return { ok: true, schedule: swap(schedule, current.id, reopen(current)) };
  }
  if (current.fase !== "rascunho") return { ok: false, error: "reabrirAntes" };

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
  return { ok: true, schedule: swap(schedule, current.id, edited.value) };
}
