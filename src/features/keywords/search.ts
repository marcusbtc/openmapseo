import { readGoogleAdsResult, type GoogleAdsMetric } from "./google-ads";
import { searchIntent } from "./intent";
import { foldKey, termKey, containsPhrase, spaces, type GoogleAdsSource, type ResearchRequest, type KeywordResearch, type LocalProfile, type SearchTerm } from "./types";
import { buildVariants } from "./variations";

const LOCAL_BRANDS = ["perto de mim", "aberto agora", "24 horas"] as const;

export type Candidate = Pick<SearchTerm, "texto" | "origem" | "localIntent">;

type Measures = Pick<SearchTerm, "volume" | "tendencia" | "concorrencia" | "cpc">;

function measures(metric: GoogleAdsMetric | undefined): Measures {
  if (!metric) return { volume: { tipo: "pouca_busca" }, tendencia: { tipo: "sem_tendencia" }, concorrencia: "sem_dado", cpc: null };
  return { volume: metric.volume, tendencia: metric.tendencia, concorrencia: metric.concorrencia, cpc: metric.cpc };
}

export function withBadge(term: Omit<SearchTerm, "boaParaGrade">): SearchTerm {
  return { ...term, boaParaGrade: term.volume.tipo === "numero" && term.localIntent };
}

export function ideaIntent(text: string, profile: LocalProfile): boolean {
  if (containsPhrase(text, profile.cidade)) return true;
  for (const neighborhood of profile.neighborhoods) {
    if (containsPhrase(text, neighborhood)) return true;
  }
  return LOCAL_BRANDS.some((brand) => containsPhrase(text, brand));
}

const metricVolume = (metric: GoogleAdsMetric) => (metric.volume.tipo === "numero" ? metric.volume.valor : -1);

function strongest(metrics: readonly GoogleAdsMetric[]): GoogleAdsMetric | undefined {
  return metrics.reduce<GoogleAdsMetric | undefined>((best, metric) => (!best || metricVolume(metric) > metricVolume(best) ? metric : best), undefined);
}

export function volumesByFold(metrics: readonly GoogleAdsMetric[]): Map<string, GoogleAdsMetric[]> {
  const map = new Map<string, GoogleAdsMetric[]>();
  for (const metric of metrics) {
    const key = foldKey(metric.keyword);
    map.set(key, [...(map.get(key) ?? []), metric]);
  }
  return map;
}

export function termFields(text: string, volumes: ReadonlyMap<string, readonly GoogleAdsMetric[]>): Measures & Pick<SearchTerm, "intent"> {
  return { ...measures(strongest(volumes.get(foldKey(text)) ?? [])), intent: searchIntent(text) };
}

function marks(text: string): number {
  return text.normalize("NFD").match(/\p{M}/gu)?.length ?? 0;
}

function capitals(text: string): number {
  return text.match(/\p{Lu}/gu)?.length ?? 0;
}

function betterFormed(a: Candidate, b: Candidate): boolean {
  if (marks(a.texto) !== marks(b.texto)) return marks(a.texto) > marks(b.texto);
  if (a.origem !== b.origem) return a.origem === "variacao";
  return capitals(a.texto) > capitals(b.texto);
}

export function mergeFolded(candidates: readonly Candidate[]): Candidate[] {
  const groups = new Map<string, Candidate>();
  for (const candidate of candidates) {
    const key = foldKey(candidate.texto);
    const current = groups.get(key);
    if (!current) {
      groups.set(key, candidate);
      continue;
    }
    const kept = betterFormed(candidate, current) ? candidate : current;
    groups.set(key, { ...kept, localIntent: current.localIntent || candidate.localIntent });
  }
  return [...groups.values()];
}

export function volumeLookups(texts: readonly string[]): string[] {
  const seen = new Set<string>();
  const output: string[] = [];
  for (const text of [...texts, ...texts.map(foldKey)]) {
    const key = termKey(text);
    if (!key || seen.has(key)) continue;
    seen.add(key);
    output.push(spaces(text));
  }
  return output;
}

const valueOf = (term: SearchTerm) => (term.volume.tipo === "numero" ? term.volume.valor : -1);

export function sort(terms: readonly SearchTerm[]): SearchTerm[] {
  return [...terms].sort(
    (a, b) =>
      valueOf(b) - valueOf(a) ||
      Number(b.localIntent) - Number(a.localIntent) ||
      a.texto.localeCompare(b.texto, "pt-BR"),
  );
}

export async function runResearch(request: ResearchRequest, source: GoogleAdsSource): Promise<KeywordResearch> {
  const service = spaces(request.service);
  if (!service) return { ok: false, motivo: "servico_vazio" };

  const profile = request.perfil;
  const variations = buildVariants({ ...request, service });
  const ideas = readGoogleAdsResult(await source.ideas({ service, cidade: profile.cidade }));
  const phrases = mergeFolded([
    ...variations.map((variation): Candidate => ({ texto: variation.texto, origem: "variacao", localIntent: variation.localIntent })),
    ...ideas.map((idea): Candidate => ({ texto: spaces(idea.keyword), origem: "ideia_google", localIntent: ideaIntent(idea.keyword, profile) })),
  ]);
  const lookups = volumeLookups([...variations.map((variation) => variation.texto), ...ideas.map((idea) => idea.keyword)]);
  const volumes = volumesByFold(readGoogleAdsResult(await source.volume({ palavras: lookups, cidade: profile.cidade, neighborhoods: profile.neighborhoods })));

  const terms = sort(
    phrases.map((phrase) => withBadge({ ...phrase, ...termFields(phrase.texto, volumes) })),
  );

  return { ok: true, service, cidade: profile.cidade, termos: terms };
}
