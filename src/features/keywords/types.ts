import type { SearchIntent } from "./intent";

export type City = string & { readonly __brand: "Cidade" };

function isCity(value: string): value is City {
  return value.length > 0 && value === value.trim();
}

export function cityOf(value: string): City | null {
  const clean = value.trim();
  return isCity(clean) ? clean : null;
}

export type MonthlyVolume =
  | { readonly tipo: "numero"; readonly valor: number }
  | { readonly tipo: "pouca_busca" };

export type AdCompetition = "baixa" | "media" | "alta" | "sem_dado";

export type TrendDirection = "sobe" | "cai" | "estavel";

export type Serie12 = readonly [
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
  number,
];

export type YearTrend =
  | {
      readonly tipo: "serie";
      readonly meses: Serie12;
      readonly heading: TrendDirection;
      readonly variationPct: number | null;
      readonly peakMonth: number;
    }
  | { readonly tipo: "sem_tendencia" };

type TermOrigin = "variacao" | "ideia_google" | "related";

export type SearchTerm = {
  readonly texto: string;
  readonly origem: TermOrigin;
  readonly localIntent: boolean;
  readonly volume: MonthlyVolume;
  readonly tendencia: YearTrend;
  readonly concorrencia: AdCompetition;
  readonly cpc: number | null;
  readonly intent: SearchIntent;
  readonly boaParaGrade: boolean;
};

export type LocalProfile = {
  readonly cidade: City;
  readonly neighborhoods: readonly string[];
};

export type ResearchRequest = {
  readonly service: string;
  readonly perfil: LocalProfile;
  readonly synonyms: readonly string[];
};

export const SEARCH_MARKETS = ["local", "online"] as const;
export type SearchMarket = (typeof SEARCH_MARKETS)[number];

export type OnlineRequest = {
  readonly product: string;
  readonly country: string;
  readonly synonyms: readonly string[];
};

export type KeywordRequest = ResearchRequest | OnlineRequest;

export function isOnline(request: KeywordRequest): request is OnlineRequest {
  return "product" in request;
}

export type ResearchReady = {
  readonly ok: true;
  readonly service: string;
  readonly cidade: City | null;
  readonly termos: readonly SearchTerm[];
};

type ResearchRejected = {
  readonly ok: false;
  readonly motivo: "servico_vazio";
};

export type KeywordResearch = ResearchReady | ResearchRejected;

export type RelatedKeywords = {
  readonly terms: readonly SearchTerm[];
  readonly refunded: boolean;
};

export type GoogleAdsSource = {
  volume(input: { readonly palavras: readonly string[]; readonly cidade: City; readonly neighborhoods?: readonly string[] }): unknown | Promise<unknown>;
  ideas(input: { readonly service: string; readonly cidade: City }): unknown | Promise<unknown>;
};

export function spaces(text: string): string {
  return text.trim().replace(/\s+/g, " ");
}

export function termKey(text: string): string {
  return spaces(text).toLocaleLowerCase("pt-BR");
}

export function foldKey(text: string): string {
  return termKey(text).normalize("NFD").replace(/\p{M}/gu, "");
}

function tokens(text: string): string[] {
  return text.split(/[^\p{L}\p{N}]+/u).filter((part) => part.length > 0);
}

export function containsPhrase(text: string, phrase: string): boolean {
  const whole = tokens(termKey(text));
  const target = tokens(termKey(phrase));
  if (target.length === 0 || target.length > whole.length) return false;
  for (let i = 0; i <= whole.length - target.length; i += 1) {
    let equal = true;
    for (let j = 0; j < target.length; j += 1) {
      if (whole[i + j] !== target[j]) {
        equal = false;
        break;
      }
    }
    if (equal) return true;
  }
  return false;
}
