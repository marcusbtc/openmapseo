import { englishTranslator, type Translate } from "@/platform/i18n/translator";

export type GridBusiness = {
  nome: string;
  principal: string;
  extras: readonly string[] | null;
};

export type GridPoint = { id: string; top3: readonly GridBusiness[] };

export type CategoriesProfile = { principal: string; extras: readonly string[] };

export type CategoryCount = {
  nome: string;
  vezesPrincipal: number;
  vezesAdicional: number;
  pontos: number;
};

type Tally = CategoryCount & { pontosPrincipal: number; pontosAdicional: number };

export const POINTS_THRESHOLD = 0.4;

type CategorySuggestion = {
  tipo: "trocar_principal" | "adicionar";
  categoria: string;
  titulo: string;
  why: string;
  passos: readonly string[];
};

export type CategoriesInput = {
  grade: readonly GridPoint[];
  perfil: CategoriesProfile;
  palavra: string;
  keywordPoint: GridPoint;
};

export type CategoryAnalysis = {
  winners: {
    pontos: number;
    frase: string;
    principal: CategoryCount | null;
    adicional: CategoryCount | null;
    counts: readonly CategoryCount[];
  };
  falta: { perfil: CategoriesProfile; differentPrimary: boolean; suggestions: readonly CategorySuggestion[] };
  palavra: { texto: string; counts: readonly CategoryCount[] };
  missingAdditional: boolean;
};

type Entry = { pontos: number; categorias: ReadonlyMap<string, Tally> };

export function isCommon(c: CategoryCount, gridPoints: number): boolean {
  return gridPoints > 0 && c.pontos / gridPoints >= POINTS_THRESHOLD;
}

export function analyzeCategories(input: CategoriesInput, t: Translate = englishTranslator("app.categoriasExemplo")): CategoryAnalysis {
  const grade = input.grade.map(normalizePoint);
  const profilePrimary = clear(input.perfil.principal);
  const profile = {
    principal: profilePrimary,
    extras: [...new Set(input.perfil.extras.map(clear).filter((a) => a && a !== profilePrimary))],
  };
  const keywordPoint = normalizePoint(input.keywordPoint);
  const entry = registrar(grade);
  const principal = leader(entry, "principal");
  const extra = leader(entry, "adicional");
  return {
    winners: {
      pontos: entry.pontos,
      frase: phrase(t, entry.pontos, principal, extra),
      principal: principal && publicItem(principal),
      adicional: extra && publicItem(extra),
      counts: sort(entry).map(publicItem),
    },
    falta: {
      perfil: profile,
      differentPrimary: principal !== null && profile.principal !== principal.nome,
      suggestions: suggest(t, entry, profile, principal),
    },
    palavra: { texto: input.palavra, counts: sort(registrar([keywordPoint])).map(publicItem) },
    missingAdditional: [...grade, keywordPoint].some((p) => p.top3.some((n) => n.extras === null)),
  };
}

const clear = (name: string) => name.trim().replace(/\s+/g, " ");

function normalizePoint(point: GridPoint): GridPoint {
  return {
    id: point.id,
    top3: point.top3.flatMap((n) => {
      const principal = clear(n.principal);
      if (!principal) return [];
      const extras = n.extras === null ? null : [...new Set(n.extras.map(clear).filter((a) => a && a !== principal))];
      return [{ nome: n.nome, principal, extras }];
    }),
  };
}

function registrar(grade: readonly GridPoint[]): Entry {
  const categories = new Map<string, Tally>();
  const count = (name: string) => {
    const c = categories.get(name) ?? { nome: name, vezesPrincipal: 0, vezesAdicional: 0, pontos: 0, pontosPrincipal: 0, pontosAdicional: 0 };
    categories.set(name, c);
    return c;
  };
  for (const point of grade) {
    const atPoint = new Set<string>();
    const asPrimary = new Set<string>();
    const asExtra = new Set<string>();
    for (const n of point.top3) {
      if (!n.principal) continue;
      count(n.principal).vezesPrincipal++;
      atPoint.add(n.principal);
      asPrimary.add(n.principal);
      for (const a of n.extras ?? []) {
        if (!a) continue;
        count(a).vezesAdicional++;
        atPoint.add(a);
        asExtra.add(a);
      }
    }
    for (const name of atPoint) count(name).pontos++;
    for (const categoryName of asPrimary) count(categoryName).pontosPrincipal++;
    for (const categoryName of asExtra) count(categoryName).pontosAdicional++;
  }
  return { pontos: grade.length, categorias: categories };
}

function publicItem(c: Tally): CategoryCount {
  return { nome: c.nome, vezesPrincipal: c.vezesPrincipal, vezesAdicional: c.vezesAdicional, pontos: c.pontos };
}

const byName = (a: CategoryCount, b: CategoryCount) => a.nome.localeCompare(b.nome, "pt-BR");

function sort(r: Entry): Tally[] {
  return [...r.categorias.values()].sort(
    (a, b) => b.pontos - a.pontos || b.vezesPrincipal - a.vezesPrincipal || b.vezesAdicional - a.vezesAdicional || byName(a, b),
  );
}

function leader(r: Entry, role: "principal" | "adicional"): Tally | null {
  const times = role === "principal" ? "vezesPrincipal" : "vezesAdicional";
  const paperPoints = role === "principal" ? "pontosPrincipal" : "pontosAdicional";
  const candidates = [...r.categorias.values()].filter((c) => c[times] > 0);
  return candidates.sort((a, b) => b[times] - a[times] || b[paperPoints] - a[paperPoints] || byName(a, b))[0] ?? null;
}

const onPoints = (t: Translate, part: number, total: number) => (total === 1 ? t("onOnePoint") : t("onPoints", { part, total }));

function phrase(t: Translate, points: number, principal: Tally | null, extra: Tally | null): string {
  if (!principal) return t("sentenceEmpty", { points: points });
  const start = t("sentenceStart", { points: points, name: principal.nome, times: principal.vezesPrincipal });
  return extra ? t("sentenceWithAdditional", { start, name: extra.nome, times: extra.vezesAdicional }) : t("sentenceEnd", { start });
}

function suggest(t: Translate, r: Entry, profile: CategoriesProfile, principal: Tally | null): CategorySuggestion[] {
  const FIRST_STEPS = [t("stepOpen"), t("stepEdit")];
  const onProfile = new Set([profile.principal, ...profile.extras]);
  const old = profile.principal ? r.categorias.get(profile.principal) : undefined;
  const keepOld =
    old && principal && old.nome !== principal.nome && isCommon(old, r.pontos)
      ? t("stepKeepOld", { name: old.nome, where: onPoints(t, old.pontos, r.pontos) })
      : null;
  return sort(r)
    .filter((c) => isCommon(c, r.pontos))
    .flatMap((c): CategorySuggestion[] => {
      if (principal && c.nome === principal.nome && c.nome !== profile.principal) {
        const steps = [...FIRST_STEPS, t("stepSetPrimary", { name: c.nome })];
        if (keepOld) steps.push(keepOld);
        return [{
          tipo: "trocar_principal",
          categoria: c.nome,
          titulo: t("switchTitle", { name: c.nome }),
          why: t("switchWhy", { n: c.vezesPrincipal, name: c.nome, where: onPoints(t, c.pontosPrincipal, r.pontos) }),
          passos: steps,
        }];
      }
      if (onProfile.has(c.nome)) return [];
      return [{
        tipo: "adicionar",
        categoria: c.nome,
        titulo: t("addTitle", { name: c.nome }),
        why: t("addWhy", { where: onPoints(t, c.pontos, r.pontos) }),
        passos: [...FIRST_STEPS, t("stepAdd", { name: c.nome })],
      }];
    })
    .sort((a, b) => Number(b.tipo === "trocar_principal") - Number(a.tipo === "trocar_principal"));
}
