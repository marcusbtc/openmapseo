import type { Country } from "@/features/citations/directories";
import { knownCountry } from "@/features/citations/nap";
import { writingLanguageOf, type WritingLanguage } from "@/features/posts/ai-writer";

export type BusinessPlace = { phone: string | null; address: string | null };

const LANGUAGE_OF: Record<Country, WritingLanguage> = { BR: "pt-BR", PT: "pt-BR", US: "en", PY: "es", AR: "es", UY: "es", CL: "es", MX: "es", CO: "es", ES: "es" };

export function knownBusinessCountry(place: BusinessPlace): Country | null {
  return knownCountry(place.phone, place.address);
}

export function businessLanguage(place: BusinessPlace | null, screenLocale: string): WritingLanguage {
  const country = place ? knownBusinessCountry(place) : null;
  return country ? LANGUAGE_OF[country] : writingLanguageOf(screenLocale);
}
