type Obj = Record<string, unknown>;

const obj = (v: unknown): Obj => (v && typeof v === "object" && !Array.isArray(v) ? (v as Obj) : {});
const list = (v: unknown): Obj[] => (Array.isArray(v) ? v.map(obj) : []);
const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? v : null);
const str = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const day = 86_400_000;

function dateOf(v: unknown): Date | null {
  const t = str(v);
  if (!t) return null;
  const d = new Date(t.replace(" +00:00", "Z").replace(" ", "T"));
  return Number.isNaN(d.getTime()) ? null : d;
}

const monthOf = (d: Date) => d.toISOString().slice(0, 7);
const oneHouse = (n: number) => Math.round(n * 10) / 10;

function median(values: number[]): number | null {
  if (!values.length) return null;
  const v = [...values].sort((a, b) => a - b);
  const middle = Math.floor(v.length / 2);
  return v.length % 2 ? v[middle] : (v[middle - 1] + v[middle]) / 2;
}

const STOPS = new Set(
  "the and for with this that very they were have had from are was but not you our just all your their there what when been them will would also staff service place store great good nice really muito para com mais uma que por bem não nao foi tem pelo pela como está esta atendimento ótimo otimo bom boa muy para con los las una que por pero".split(" "),
);

export type ReviewsResult = ReturnType<typeof analyzeReviews>;

export function analyzeReviews(result: unknown) {
  const r = obj(result);
  const items = list(r.items).filter((i) => num(obj(i.rating).value) !== null);
  const byStar: Record<"1" | "2" | "3" | "4" | "5", number> = { "1": 0, "2": 0, "3": 0, "4": 0, "5": 0 };
  const months = new Map<string, { n: number; sum: number }>();
  const times: number[] = [];
  const count = new Map<string, number>();
  let answeredItems = 0;
  let withText = 0;
  let localGuides = 0;
  let withPhotos = 0;
  for (const i of items) {
    const rating = Math.min(5, Math.max(1, Math.round(num(obj(i.rating).value) ?? 0)));
    byStar[String(rating) as keyof typeof byStar] += 1;
    const when = dateOf(i.timestamp);
    if (when) {
      const m = months.get(monthOf(when)) ?? { n: 0, sum: 0 };
      m.n += 1;
      m.sum += rating;
      months.set(monthOf(when), m);
    }
    if (str(i.owner_answer)) {
      answeredItems += 1;
      const response = dateOf(i.owner_timestamp);
      if (when && response) times.push(Math.max(0, (response.getTime() - when.getTime()) / day));
    }
    const text = str(i.review_text) ?? str(i.original_review_text);
    if (text) {
      withText += 1;
      for (const keyword of text.toLowerCase().normalize("NFC").match(/\p{L}{4,}/gu) ?? []) {
        if (!STOPS.has(keyword)) count.set(keyword, (count.get(keyword) ?? 0) + 1);
      }
    }
    if (i.local_guide === true) localGuides += 1;
    if (Array.isArray(i.images) && i.images.length > 0) withPhotos += 1;
  }
  const perMonth = [...months]
    .sort(([a], [b]) => a.localeCompare(b))
    .slice(-12)
    .map(([m, v]) => ({ mes: m, n: v.n, media: oneHouse(v.sum / v.n) }));
  const medianDays = median(times);
  return {
    nome: str(r.title),
    nota: num(obj(r.rating).value),
    total: num(r.reviews_count) ?? num(obj(r.rating).votes_count) ?? items.length,
    coletadas: items.length,
    porEstrela: byStar,
    porMes: perMonth,
    respondidas: answeredItems,
    tempoRespostaDias: medianDays === null ? null : Math.round(medianDays),
    comTexto: withText,
    localGuides,
    comFotos: withPhotos,
    termos: [...count]
      .filter(([, n]) => n >= 2)
      .sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0]))
      .slice(0, 10)
      .map(([term, n]) => ({ termo: term, n })),
  };
}

export function safeUrl(v: unknown): string | null {
  const t = str(v);
  if (!t || t.length > 2000) return null;
  try {
    const u = new URL(t);
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null;
  } catch {
    return null;
  }
}

export type PostView = {
  data: string | null;
  texto: string;
  cta: string;
  ctaUrl: string | null;
  imagem: string | null;
  link: string | null;
};

export const POSTS_ON_SCREEN = 10;
const TEXT_MAX = 1500;

export type PostsResult = ReturnType<typeof analyzePosts>;

export function analyzePosts(result: unknown, now: Date) {
  const r = obj(result);
  const items = list(r.items).filter((i) => i.type === undefined || i.type === "google_business_post");
  const dates: Date[] = [];
  const history: Array<{ day: string; image: boolean; button: boolean }> = [];
  const months = new Map<string, number>();
  const ctas = new Map<string, number>();
  let withImage = 0;
  const views: Array<PostView & { when: number }> = [];
  for (const i of items) {
    const when = dateOf(i.timestamp);
    if (when) {
      dates.push(when);
      months.set(monthOf(when), (months.get(monthOf(when)) ?? 0) + 1);
    }
    const button = list(i.links)[0];
    const cta = str(button?.title) ?? "none";
    ctas.set(cta, (ctas.get(cta) ?? 0) + 1);
    if (str(i.images_url)) withImage += 1;
    if (when) history.push({ day: when.toISOString().slice(0, 10), image: Boolean(str(i.images_url)), button: cta !== "none" });
    const text = str(i.post_text) ?? str(i.snippet) ?? "";
    views.push({
      when: when?.getTime() ?? -Infinity,
      data: when ? when.toISOString().slice(0, 10) : null,
      texto: text.length > TEXT_MAX ? `${text.slice(0, TEXT_MAX - 1)}…` : text,
      cta,
      ctaUrl: cta === "none" ? null : safeUrl(button?.url),
      imagem: safeUrl(i.images_url),
      link: safeUrl(i.url),
    });
  }
  dates.sort((a, b) => a.getTime() - b.getTime());
  const intervals = dates.slice(1).map((d, n) => (d.getTime() - dates[n].getTime()) / day);
  const latest = dates.at(-1);
  const latestItems: PostView[] = views
    .sort((a, b) => b.when - a.when)
    .slice(0, POSTS_ON_SCREEN)
    .map(({ when: _when, ...v }) => v);
  return {
    nome: str(list(r.items)[0]?.author),
    total: items.length,
    porMes: [...months].sort(([a], [b]) => a.localeCompare(b)).slice(-12).map(([m, n]) => ({ mes: m, n })),
    ctas: [...ctas].sort((a, b) => b[1] - a[1]).map(([kind, n]) => ({ tipo: kind, n })),
    withImage,
    diasSemPostar: latest ? Math.max(0, Math.floor((now.getTime() - latest.getTime()) / day)) : -1,
    intervaloMedioDias: intervals.length ? Math.round(intervals.reduce((a, b) => a + b, 0) / intervals.length) : null,
    ultimas: latestItems,
    history,
  };
}

export type HotelResult = ReturnType<typeof readHotel>;

export function readHotel(result: unknown) {
  const r = obj(result);
  const rev = obj(r.reviews);
  const dist = obj(rev.rating_distribution);
  return {
    nome: str(r.title),
    estrelas: num(r.stars),
    nota: num(rev.value),
    avaliacoes: num(rev.votes_count),
    distribution: (["1", "2", "3", "4", "5"] as const).map((k) => ({ estrelas: Number(k), parte: num(dist[k]) ?? 0 })),
    aspects: list(rev.mentions)
      .map((m) => ({ titulo: str(m.title) ?? "", positivas: num(m.positive_count) ?? 0, negativas: num(m.negative_count) ?? 0, total: num(m.total_count) ?? 0 }))
      .filter((m) => m.titulo && m.total > 0)
      .sort((a, b) => b.total - a.total)
      .slice(0, 12),
    otherSites: list(rev.other_sites_reviews)
      .map((o) => ({ site: str(o.title) ?? "", nota: num(obj(o.rating).value), votes: num(obj(o.rating).votes_count) }))
      .filter((o) => o.site)
      .map((o) => ({ ...o, nota: o.nota === null ? null : oneHouse(o.nota) })),
  };
}

export type CategoriesProfile = { nome: string | null; principal: string | null; extras: string[]; cid: string | null };

export function readProfile(result: unknown): CategoriesProfile | null {
  const item = list(obj(result).items)[0];
  if (!item) return null;
  return {
    nome: str(item.title),
    principal: str(item.category),
    extras: (Array.isArray(item.additional_categories) ? item.additional_categories : []).filter((c): c is string => typeof c === "string"),
    cid: str(item.cid),
  };
}

const MISSING_THRESHOLD = 0.3;

export type CategoriesResult = ReturnType<typeof aggregateCategories>;

export function aggregateCategories(rawItems: unknown, profile: CategoriesProfile | null, keyword: string | null) {
  const items = list(rawItems).filter((i) => (i.type === undefined || i.type === "maps_search") && (!profile?.cid || str(i.cid) !== profile.cid));
  const map = new Map<string, { principal: number; adicional: number }>();
  for (const i of items) {
    const principal = str(i.category);
    if (principal) map.set(principal, { ...(map.get(principal) ?? { principal: 0, adicional: 0 }), principal: (map.get(principal)?.principal ?? 0) + 1 });
    for (const extra of Array.isArray(i.additional_categories) ? i.additional_categories : []) {
      if (typeof extra !== "string" || !extra.trim()) continue;
      const current = map.get(extra) ?? { principal: 0, adicional: 0 };
      map.set(extra, { ...current, adicional: current.adicional + 1 });
    }
  }
  const counts = [...map]
    .map(([category, v]) => ({ categoria: category, ...v, total: v.principal + v.adicional }))
    .sort((a, b) => b.total - a.total || b.principal - a.principal || a.categoria.localeCompare(b.categoria));
  const ofProfile = new Set([profile?.principal, ...(profile?.extras ?? [])].filter(Boolean).map((c) => String(c).toLowerCase()));
  return {
    palavra: keyword,
    total: items.length,
    counts: counts.slice(0, 15),
    perfil: profile,
    faltam: profile ? counts.filter((c) => items.length && c.total / items.length >= MISSING_THRESHOLD && !ofProfile.has(c.categoria.toLowerCase())).map((c) => c.categoria) : [],
    concorrentes: items.slice(0, 10).map((i, n) => ({
      posicao: num(i.rank_absolute) ?? n + 1,
      nome: str(i.title) ?? "",
      categoria: str(i.category),
      nota: num(obj(i.rating).value),
    })),
  };
}
