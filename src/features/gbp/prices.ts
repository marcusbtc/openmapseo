import { activeDiscount, discounted } from "@/features/billing/discount";
import { isBillingOn } from "@/features/billing/mode";
import { credits, type Credits } from "@/features/gbp/money";

export const PRICE_ITEMS = [
  "conectar",
  "saude",
  "gradePonto",
  "gradePontoPremium",
  "gradePontoUltra",
  "categoriasGradeReserva",
  "categoriasPalavra",
  "completarCategorias",
  "palavrasLocal",
  "palavrasLocalAoVivo",
  "palavrasVolume",
  "monitorMes",
  "protecaoMes",
  "rascunhoIaNossa",
  "rascunhoIaCliente",
  "preAnaliseRapida",
  "preAnaliseCompleta",
  "concorrentes",
  "lacunaPalavras",
  "avaliacoesPor100",
  "posts",
  "leads",
  "cardFora",
  "cardProprio",
  "tendenciaStandard",
  "tendenciaLive",
  "hotelAvaliacoes",
  "visaoIaBusca",
  "citacoes",
  "dominioVisao",
  "dominioBacklinks",
  "posicaoOrganica",
  "competitorReviewThemes",
  "businessSearch",
  "postImage",
  "aiAnswerClaude",
  "aiAnswerPerplexity",
  "moreKeywords",
  "alertEmail",
] as const;

export type PriceItem = (typeof PRICE_ITEMS)[number];

export const CURRENT_PRICE: Record<PriceItem, Credits> = {
  conectar: credits(0),
  saude: credits(3),
  gradePonto: credits(1),
  gradePontoPremium: credits(2),
  gradePontoUltra: credits(4),
  categoriasGradeReserva: credits(3),
  categoriasPalavra: credits(5),
  completarCategorias: credits(1),
  palavrasLocal: credits(72),
  palavrasLocalAoVivo: credits(50),
  palavrasVolume: credits(18),
  monitorMes: credits(10),
  protecaoMes: credits(12),
  rascunhoIaNossa: credits(1),
  rascunhoIaCliente: credits(0),
  preAnaliseRapida: credits(2),
  preAnaliseCompleta: credits(5),
  concorrentes: credits(15),
  lacunaPalavras: credits(5),
  avaliacoesPor100: credits(2),
  posts: credits(5),
  leads: credits(25),
  cardFora: credits(2),
  cardProprio: credits(0),
  tendenciaStandard: credits(1),
  tendenciaLive: credits(3),
  hotelAvaliacoes: credits(3),
  visaoIaBusca: credits(2),
  citacoes: credits(8),
  dominioVisao: credits(7),
  dominioBacklinks: credits(15),
  posicaoOrganica: credits(3),
  competitorReviewThemes: credits(6),
  businessSearch: credits(1),
  postImage: credits(19),
  aiAnswerClaude: credits(8),
  aiAnswerPerplexity: credits(3),
  moreKeywords: credits(150),
  alertEmail: credits(1),
};

export const PENDING_INCREASES = [
  { item: "preAnaliseCompleta", atual: 5, proposto: 6 },
  { item: "avaliacoesPor100", atual: 2, proposto: 3 },
  { item: "categoriasPalavra", atual: 5, proposto: 8 },
  { item: "categoriasGradeReserva", atual: 3, proposto: 6 },
] as const satisfies ReadonlyArray<{ item: PriceItem; atual: number; proposto: number }>;

export const APPROVED_PACKS = [
  { id: "opengbp_credits_350", usdCents: 700, credits: credits(350) },
  { id: "opengbp_credits_1250", usdCents: 2000, credits: credits(1250) },
  { id: "opengbp_credits_4000", usdCents: 5000, credits: credits(4000) },
  { id: "opengbp_credits_10000", usdCents: 10000, credits: credits(10000) },
] as const;

export type ApprovedPack = (typeof APPROVED_PACKS)[number];

export const PENDING_CLOUD_PROPOSAL = {
  monthlyCents: 900,
  extraLocationCents: 300,
  agencyMonthlyCents: 4900,
  cobra: false,
} as const;

export const PRICE_UNITS: Partial<Record<PriceItem, number>> = { gradePonto: 3 };

export function unitsPerPrice(item: PriceItem): number {
  return PRICE_UNITS[item] ?? 1;
}

export function regularPrice(item: PriceItem, quantity = 1): Credits {
  if (!Number.isInteger(quantity) || quantity < 1) throw new TypeError("quantidade");
  return credits(Math.ceil((CURRENT_PRICE[item] * quantity) / unitsPerPrice(item)));
}

export function listPrice(item: PriceItem, quantity = 1, now: Date = new Date()): Credits {
  return credits(discounted(regularPrice(item, quantity), activeDiscount(now)));
}

export function rateFor(item: PriceItem): number {
  return isBillingOn() ? CURRENT_PRICE[item] : 0;
}

export function quote(item: PriceItem, quantity = 1): Credits {
  const price = listPrice(item, quantity);
  return isBillingOn() ? price : credits(0);
}

export function packById(id: string): ApprovedPack | null {
  return APPROVED_PACKS.find((pack) => pack.id === id) ?? null;
}
