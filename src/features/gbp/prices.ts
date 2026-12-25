import { activeDiscount, discounted, type Discount } from "@/platform/selling/discount";
import { isBillingOn } from "@/platform/credits/mode";
import { runsOnHosted } from "@/features/gbp/hosted-items";
import { credits, type Credits } from "@/features/gbp/money";
import { hostedState } from "@/platform/hosted/state";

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

type Rate = { credits: number; units: number };

const catalogRate = (item: PriceItem): Rate => ({ credits: CURRENT_PRICE[item], units: unitsPerPrice(item) });

function priceAt(rate: Rate, quantity: number): Credits {
  if (!Number.isInteger(quantity) || quantity < 1) throw new TypeError("quantidade");
  return credits(Math.ceil((rate.credits * quantity) / rate.units));
}

export function regularPrice(item: PriceItem, quantity = 1): Credits {
  return priceAt(catalogRate(item), quantity);
}

export function listPrice(item: PriceItem, quantity = 1, now: Date = new Date()): Credits {
  return credits(discounted(regularPrice(item, quantity), activeDiscount(now)));
}

export function rateInForce(item: PriceItem): Rate {
  if (isBillingOn()) return catalogRate(item);
  if (runsOnHosted(item)) return hostedState().rates[item] ?? catalogRate(item);
  return { credits: 0, units: unitsPerPrice(item) };
}

export function rateFor(item: PriceItem): number {
  return rateInForce(item).credits;
}

export function discountInForce(now: Date = new Date()): Discount | null {
  return isBillingOn() ? activeDiscount(now) : hostedState().discount;
}

export function regularQuote(item: PriceItem, quantity = 1): Credits {
  return priceAt(rateInForce(item), quantity);
}

export function quote(item: PriceItem, quantity = 1): Credits {
  return credits(discounted(regularQuote(item, quantity), discountInForce()));
}

export function packById(id: string): ApprovedPack | null {
  return APPROVED_PACKS.find((pack) => pack.id === id) ?? null;
}
