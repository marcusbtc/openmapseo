import { acceptedKeywords } from "./dataforseo";
import { readGoogleAdsResult, type GoogleAdsMetric } from "./google-ads";
import { MAX_SEEDS, mentionsNearby, sharesWord } from "./online";
import { ideaIntent, mergeFolded, sort, termFields, volumesByFold, withBadge, type Candidate } from "./search";
import { foldKey, isOnline, spaces, type KeywordRequest, type SearchTerm } from "./types";

export const RELATED_MAX = 400;
export const RELATED_MIN = 20;
const SECOND_ROUND_CALLS = 2;

type AskIdeas = (seeds: readonly string[]) => unknown | Promise<unknown>;

const volumeOf = (metric: GoogleAdsMetric) => (metric.volume.tipo === "numero" ? metric.volume.valor : 0);
const byVolume = (a: GoogleAdsMetric, b: GoogleAdsMetric) => volumeOf(b) - volumeOf(a);

function distinct(texts: readonly string[], used: ReadonlySet<string> = new Set()): string[] {
  const seen = new Set(used);
  return acceptedKeywords(texts).filter((text) => {
    const key = foldKey(text);
    if (seen.has(key)) return false;
    seen.add(key);
    return true;
  });
}

function groups(items: readonly string[], size: number): string[][] {
  return Array.from({ length: Math.ceil(items.length / size) }, (_, index) => items.slice(index * size, (index + 1) * size));
}

export function namesOf(request: KeywordRequest): string[] {
  return [isOnline(request) ? request.product : request.service, ...request.synonyms].map(spaces).filter(Boolean);
}

export async function findRelated(request: KeywordRequest, known: readonly SearchTerm[], ask: AskIdeas): Promise<SearchTerm[]> {
  const names = namesOf(request);
  const sameSubject = sharesWord(names);
  const measured = async (seeds: readonly string[]) => readGoogleAdsResult(await ask(seeds)).filter((metric) => volumeOf(metric) > 0);

  const firstSeeds = distinct([...names, ...known.map((term) => term.texto)]).slice(0, MAX_SEEDS);
  const first = [...(await measured(firstSeeds))].sort(byVolume);
  const close = first.filter((metric) => sameSubject(metric.keyword));
  const nextSeeds = distinct(close.map((metric) => metric.keyword), new Set(firstSeeds.map(foldKey))).slice(0, MAX_SEEDS * SECOND_ROUND_CALLS);
  const second = (await Promise.all(groups(nextSeeds, MAX_SEEDS).map(measured))).flat().filter((metric) => sameSubject(metric.keyword));

  const ranked = [...[...close, ...second].sort(byVolume), ...first.filter((metric) => !sameSubject(metric.keyword))];
  const alreadyListed = new Set(known.map((term) => foldKey(term.texto)));
  const localIntent = (text: string) => (isOnline(request) ? mentionsNearby(text) : ideaIntent(text, request.perfil));
  const candidates = mergeFolded(
    ranked.filter((metric) => !alreadyListed.has(foldKey(metric.keyword))).map((metric): Candidate => ({ texto: spaces(metric.keyword), origem: "related", localIntent: localIntent(metric.keyword) })),
  ).slice(0, RELATED_MAX);
  const volumes = volumesByFold(ranked);
  return sort(
    candidates.map((candidate) => {
      const term = { ...candidate, ...termFields(candidate.texto, volumes) };
      return isOnline(request) ? { ...term, boaParaGrade: false } : withBadge(term);
    }),
  );
}
