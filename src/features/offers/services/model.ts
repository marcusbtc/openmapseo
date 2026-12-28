import { cleanKeyword } from "@/features/campaigns/keywords";
import { pickSuggestions, type SearchTermTotal } from "@/features/keyword-suggestions/model";
import { foldKey } from "@/features/keywords/types";
import { filter, type OfferItem } from "@/features/offers/model";
import { isOnGoogle } from "@/platform/google-business/listing";

import type { GoogleOffers } from "../use-google-services";

export type GoogleStatus = "sample" | "disconnected" | "dropped" | "unlinked" | "connected";

const STATUS = { desconectado: "disconnected", caiu: "dropped", sem_vinculo: "unlinked", conectado: "connected" } as const;

export function googleStatus(google: GoogleOffers, sample: boolean): GoogleStatus {
  if (sample || !google) return "sample";
  return STATUS[google.type];
}

export type ServiceStep = "read" | "connect" | "reconnect" | "link" | "send" | "describe" | "add";

export function nextServiceStep(items: readonly OfferItem[], status: GoogleStatus, mayConnect = true): ServiceStep {
  if (status === "connected") {
    if (!items.length) return "read";
    if (items.some((i) => !i.onGoogle)) return "send";
    return items.some((i) => !i.description) ? "describe" : "add";
  }
  if (!items.length || status === "sample" || !mayConnect) return "add";
  return status === "disconnected" ? "connect" : status === "dropped" ? "reconnect" : "link";
}

export const SERVICE_VIEWS = ["all", "onlyHere", "noDescription"] as const;
export type ServiceView = (typeof SERVICE_VIEWS)[number];

const IN_VIEW: Record<ServiceView, (item: OfferItem) => boolean> = {
  all: () => true,
  onlyHere: (item) => !item.onGoogle,
  noDescription: (item) => !item.description,
};

export function servicesIn(items: readonly OfferItem[], view: ServiceView, search = ""): OfferItem[] {
  return filter(items.filter(IN_VIEW[view]), search);
}

export type ServiceIdea = { name: string; source: "profile" } | { name: string; source: "searches"; searches: number | null; below: number | null };

export type IdeaFacts = {
  businessName: string;
  city: string | null;
  primaryCategory: string | null;
  additionalCategories: readonly string[];
  profileServices: readonly string[];
  searchTerms: readonly SearchTermTotal[];
  listed: readonly string[];
};

export const IDEAS_SHOWN = 6;
const TERMS_READ = 60;
const FILLER = new Set(["a", "o", "e", "as", "os", "de", "da", "do", "das", "dos", "em", "no", "na", "para", "por", "com", "the", "and", "of", "for", "in", "el", "la", "los", "las", "y", "del", "en", "con"]);
const NEARBY = new Set(["perto", "mim", "proximo", "proxima", "aqui", "near", "me", "nearby", "cerca", "mi", "aberto", "aberta", "agora", "open", "now", "abierto", "ahora"]);

const words = (text: string) =>
  foldKey(text)
    .split(/[^\p{L}\p{N}]+/u)
    .filter((word) => word && !FILLER.has(word));

const titled = (text: string) => text.replace(/^\p{L}/u, (letter) => letter.toLocaleUpperCase());

export function serviceIdeas(facts: IdeaFacts): ServiceIdea[] {
  const covered = facts.listed.map((name) => new Set(words(name)));
  const generic = new Set([facts.city ?? "", facts.primaryCategory ?? "", ...facts.additionalCategories].flatMap(words));
  const isCovered = (asked: readonly string[]) => covered.some((name) => asked.every((word) => name.has(word)));
  const ideas: ServiceIdea[] = [];
  for (const raw of facts.profileServices) {
    const name = cleanKeyword(raw);
    if (!name || isOnGoogle(name, [...facts.listed, ...ideas.map((i) => i.name)].map((listed) => ({ name: listed, description: "" })))) continue;
    ideas.push({ name, source: "profile" });
    covered.push(new Set(words(name)));
  }
  const terms = pickSuggestions({ businessName: facts.businessName, city: facts.city, primaryCategory: facts.primaryCategory, additionalCategories: facts.additionalCategories, searchTerms: facts.searchTerms, services: [], products: [], tracked: [] }, TERMS_READ);
  for (const term of terms) {
    if (term.source !== "searchTerm") continue;
    const asked = words(term.keyword).filter((word) => !NEARBY.has(word));
    const specific = asked.some((word) => !generic.has(word));
    if (!specific || isCovered(asked)) continue;
    ideas.push({ name: titled(term.keyword), source: "searches", searches: term.searches, below: term.below });
    covered.push(new Set(asked));
  }
  return ideas.slice(0, IDEAS_SHOWN);
}
