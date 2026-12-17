import type { City, GoogleAdsSource } from "./types";
import { termKey, spaces } from "./types";

type Model = {
  readonly search_volume: number | null;
  readonly competition: "LOW" | "MEDIUM" | "HIGH" | null;
  readonly meses: readonly number[] | null;
};

const RISES = [80, 90, 100, 110, 120, 140, 160, 180, 200, 240, 300, 420] as const;
const STABLE = [140, 142, 138, 141, 139, 140, 143, 137, 140, 141, 139, 142] as const;
const DROPS = [400, 380, 360, 340, 320, 300, 280, 260, 240, 220, 200, 180] as const;

const CITY: Model = { search_volume: 880, competition: "MEDIUM", meses: RISES };
const NEIGHBORHOOD: Model = { search_volume: 140, competition: "LOW", meses: STABLE };
const NEAR: Model = { search_volume: 320, competition: "LOW", meses: STABLE };
const HOURS: Model = { search_volume: 50, competition: "LOW", meses: STABLE };
const PRICE: Model = { search_volume: 210, competition: "HIGH", meses: DROPS };
const SYNONYM: Model = { search_volume: 1200, competition: "HIGH", meses: RISES };
const TOSA: Model = { search_volume: 90, competition: "LOW", meses: STABLE };
const LOOSE: Model = { search_volume: 5000, competition: "MEDIUM", meses: STABLE };
const LOW: Model = { search_volume: null, competition: null, meses: null };
const OPEN: Model = LOW;

function raw(keyword: string, model: Model) {
  return {
    keyword,
    search_volume: model.search_volume,
    competition: model.competition,
    monthly_searches: model.meses
      ? model.meses.map((search_volume, index) => ({ year: 2025, month: index + 1, search_volume }))
      : null,
  };
}

function choose(keyword: string, city: string, neighborhoods: readonly string[] = []): Model {
  const text = termKey(keyword);
  const local = termKey(city);
  if (text.endsWith(" preço")) return PRICE;
  if (text.endsWith(" perto de mim")) return NEAR;
  if (text.endsWith(" aberto agora")) return OPEN;
  if (text.endsWith(" 24 horas")) return HOURS;
  if (text === termKey(`tosa em ${city}`)) return TOSA;
  if (text.endsWith(` ${local}`)) {
    if (text.startsWith("pet shop ")) return SYNONYM;
    return CITY;
  }
  if (text.endsWith(" centro") || neighborhoods.some((b) => text.endsWith(` ${termKey(b)}`))) return NEIGHBORHOOD;
  if (text === "banho e tosa") return LOOSE;
  return LOW;
}

export function googleAdsSourceStub(): GoogleAdsSource {
  return {
    volume(input: { palavras: readonly string[]; cidade: City; neighborhoods?: readonly string[] }) {
      return input.palavras.map((keyword) => raw(keyword, choose(keyword, input.cidade, input.neighborhoods)));
    },
    ideas(input: { service: string; cidade: City }) {
      const service = spaces(input.service);
      const local = `tosa em ${input.cidade}`;
      const generica = `${service} em ${input.cidade}`;
      const localIdea = termKey(service) === "banho e tosa" ? local : generica;
      return [
        raw(localIdea, termKey(service) === "banho e tosa" ? TOSA : CITY),
        raw(service, LOOSE),
        raw(`${service} ${input.cidade}`, CITY),
      ];
    },
  };
}
