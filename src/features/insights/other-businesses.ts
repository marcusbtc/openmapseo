export type NamedBusiness = { name: string; category: string | null; city: string | null };

const COMMON = new Set([
  "a", "an", "and", "at", "da", "das", "de", "del", "do", "dos", "e", "el", "en", "em", "in", "la", "las", "los", "o", "of", "the", "y",
  "agencia", "agency", "bar", "cafe", "center", "centre", "centro", "clinic", "clinica", "clinicas", "company", "consultorio", "doctor", "dr", "dra", "empresa", "estudio", "group", "grupo", "hospital", "hotel", "institute", "instituto", "loja", "medical", "medico", "medica", "restaurant", "restaurante", "service", "services", "servicios", "servicos", "shop", "store", "studio", "tienda",
  "inc", "llc", "ltd", "ltda", "sa", "srl",
]);

const SHORTEST_SINGLE_WORD = 4;

function words(text: string | null): string[] {
  return (text ?? "")
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .split(/[^\p{L}\p{N}]+/u)
    .filter(Boolean);
}

const brandPart = (name: string) => name.split(/\s[-–—|·:]\s|[|(,]/)[0] || name;

const telling = (text: string | null) => words(text).filter((word) => !COMMON.has(word));

function brandWords(other: NamedBusiness, own: NamedBusiness): string[] {
  const shared = new Set([other.city, own.name, own.category, own.city].flatMap(words));
  const category = new Set(words(other.category));
  const brand = telling(brandPart(other.name))
    .filter((word) => !shared.has(word))
    .slice(0, 2);
  const enough = brand.length > 1 || (brand[0]?.length ?? 0) >= SHORTEST_SINGLE_WORD;
  return enough && brand.some((word) => !category.has(word)) ? brand : [];
}

function includesPhrase(text: readonly string[], phrase: readonly string[]): boolean {
  return text.some((_, start) => phrase.every((word, index) => text[start + index] === word));
}

export function namesOtherBusiness(own: NamedBusiness, others: readonly NamedBusiness[]): (term: string) => boolean {
  const brands = others.map((other) => brandWords(other, own)).filter((brand) => brand.length > 0);
  return (term) => {
    const text = telling(term);
    return brands.some((brand) => includesPhrase(text, brand) || text.includes(brand.join("")));
  };
}
