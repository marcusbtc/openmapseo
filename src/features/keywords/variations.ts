import { termKey, containsPhrase, spaces, type ResearchRequest } from "./types";

type VariantId =
  | "servico-cidade"
  | "servico-em-cidade"
  | "melhor-cidade"
  | "servico-bairro"
  | "perto-de-mim"
  | "aberto-agora"
  | "vinte-quatro-horas"
  | "preco"
  | "sinonimo-cidade"
  | "sinonimo-perto";

export type Variation = {
  readonly id: VariantId;
  readonly texto: string;
  readonly localIntent: boolean;
};

export const MAX_NEIGHBORHOODS = 10;

const SUFFIXES = [
  { id: "perto-de-mim", sufixo: "perto de mim", intencaoLocal: true },
  { id: "aberto-agora", sufixo: "aberto agora", intencaoLocal: true },
  { id: "vinte-quatro-horas", sufixo: "24 horas", intencaoLocal: true },
  { id: "preco", sufixo: "preço", intencaoLocal: false },
] as const satisfies readonly { id: VariantId; sufixo: string; intencaoLocal: boolean }[];

function unique(items: readonly string[]): string[] {
  const seenItems = new Set<string>();
  const output: string[] = [];
  for (const item of items) {
    const text = spaces(item);
    if (!text) continue;
    const key = text.toLocaleLowerCase("pt-BR");
    if (seenItems.has(key)) continue;
    seenItems.add(key);
    output.push(text);
  }
  return output;
}

export function commaSeparatedList(text: string, max = 20): string[] {
  return unique(text.split(",")).slice(0, max);
}

export function addressNeighborhood(address: string | null | undefined, city: string): string | null {
  if (!address) return null;
  const parts = address.split(",").map((p) => p.trim());
  for (let i = 0; i < parts.length - 1; i += 1) {
    const cutoff = parts[i].lastIndexOf(" - ");
    if (cutoff < 0) continue;
    const neighborhood = spaces(parts[i].slice(cutoff + 3));
    const next = parts[i + 1] ?? "";
    if (!neighborhood || /^\d/.test(neighborhood)) continue;
    if (termKey(next).startsWith(termKey(city))) return neighborhood;
  }
  return null;
}

function ends(base: string, end: string): boolean {
  const b = termKey(base);
  const f = termKey(end);
  return b === f || b.endsWith(` ${f}`);
}

export function buildVariants(request: ResearchRequest): Variation[] {
  const service = spaces(request.service);
  if (!service) return [];
  const city = request.perfil.cidade;
  const alreadyHasCity = containsPhrase(service, city);
  const phrases: Variation[] = [];
  if (alreadyHasCity) {
    phrases.push({ id: "servico-cidade", texto: service, localIntent: true });
  } else {
    phrases.push({ id: "servico-cidade", texto: `${service} ${city}`, localIntent: true });
    phrases.push({ id: "servico-em-cidade", texto: `${service} em ${city}`, localIntent: true });
    phrases.push({ id: "melhor-cidade", texto: `melhor ${service} ${city}`, localIntent: true });
  }
  for (const neighborhood of unique(request.perfil.neighborhoods).slice(0, MAX_NEIGHBORHOODS)) {
    if (containsPhrase(service, neighborhood)) continue;
    phrases.push({ id: "servico-bairro", texto: `${service} ${neighborhood}`, localIntent: true });
  }
  for (const suffix of SUFFIXES) {
    if (ends(service, suffix.sufixo)) continue;
    phrases.push({ id: suffix.id, texto: `${service} ${suffix.sufixo}`, localIntent: suffix.intencaoLocal });
  }
  for (const synonym of unique(request.synonyms)) {
    if (termKey(synonym) === termKey(service)) continue;
    if (!containsPhrase(synonym, city)) phrases.push({ id: "sinonimo-cidade", texto: `${synonym} ${city}`, localIntent: true });
    else phrases.push({ id: "sinonimo-cidade", texto: synonym, localIntent: true });
    if (!ends(synonym, "perto de mim")) phrases.push({ id: "sinonimo-perto", texto: `${synonym} perto de mim`, localIntent: true });
  }
  const views = new Set<string>();
  return phrases.filter((phrase) => {
    const key = termKey(phrase.texto);
    if (views.has(key)) return false;
    views.add(key);
    return true;
  });
}
