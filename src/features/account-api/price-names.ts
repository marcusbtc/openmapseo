import { PAYG_ITEM, planById } from "@/features/billing/offer";
import { REVERSAL_ITEMS, REVERSAL_MOVEMENT } from "@/features/billing/stripe/reversal";
import { packById, PRICE_ITEMS, rateInForce, type PriceItem } from "@/features/gbp/prices";

export const PRICE_NAMES = {
  conectar: "connectProfile",
  saude: "health",
  gradePonto: "gridPoint",
  gradePontoPremium: "gridPointPremium",
  gradePontoUltra: "gridPointUltra",
  categoriasGradeReserva: "categoriesGridFallback",
  categoriasPalavra: "categoriesAnalysis",
  completarCategorias: "categoriesCompletion",
  palavrasLocal: "localKeywords",
  palavrasLocalAoVivo: "localKeywordsLive",
  palavrasVolume: "keywordVolume",
  monitorMes: "monitoringMonth",
  protecaoMes: "protectionMonth",
  rascunhoIaNossa: "reviewDraft",
  rascunhoIaCliente: "reviewDraftOwnAiKey",
  preAnaliseRapida: "preAnalysisQuick",
  preAnaliseCompleta: "preAnalysisFull",
  concorrentes: "competitors",
  lacunaPalavras: "keywordGap",
  avaliacoesPor100: "reviewsAnalysisPer100",
  posts: "postsAnalysis",
  leads: "leadSearch",
  cardFora: "reviewCardOtherBusiness",
  cardProprio: "reviewCard",
  tendenciaStandard: "trendStandard",
  tendenciaLive: "trendLive",
  hotelAvaliacoes: "hotelReviewsAnalysis",
  visaoIaBusca: "aiOverviewCheck",
  citacoes: "citations",
  dominioVisao: "domainOverview",
  dominioBacklinks: "domainBacklinks",
  posicaoOrganica: "rankingKeyword",
  competitorReviewThemes: "competitorReviewThemes",
  businessSearch: "businessSearch",
  postImage: "postImage",
  aiAnswerClaude: "aiAnswerClaude",
  aiAnswerPerplexity: "aiAnswerPerplexity",
  moreKeywords: "moreKeywords",
  alertEmail: "alertEmail",
} as const satisfies Record<PriceItem, string>;

export type PriceName = (typeof PRICE_NAMES)[PriceItem];

export const PRICE_NAME_LIST = PRICE_ITEMS.map((item) => PRICE_NAMES[item]) as [PriceName, ...PriceName[]];

const ANALYSIS_ITEMS: Record<string, string> = {
  "motor:avaliacoes": "reviewsAnalysis",
  "motor:postagens": "postsAnalysis",
  "motor:hotel": "hotelReviewsAnalysis",
  "motor:categorias-palavra": "categoriesAnalysis",
  "motor:categorias-perfil": "categoriesAnalysis",
};

const MOVEMENT_TYPES: Record<string, MovementType> = { gasto: "spend", reembolso: "refund", recarga: "top_up", ajuste: "adjustment", [REVERSAL_MOVEMENT]: "payment_reversal" };

export const MOVEMENT_TYPE_LIST = ["spend", "refund", "top_up", "adjustment", "payment_reversal", "other"] as const;
export type MovementType = (typeof MOVEMENT_TYPE_LIST)[number];

function isPriceItem(item: string): item is PriceItem {
  return Object.hasOwn(PRICE_NAMES, item);
}

export function movementItemName(type: string, item: string): string {
  if (isPriceItem(item)) return PRICE_NAMES[item];
  if (Object.hasOwn(ANALYSIS_ITEMS, item)) return ANALYSIS_ITEMS[item]!;
  if (type === "recarga") return packById(item)?.id ?? planById(item)?.id ?? (item === PAYG_ITEM ? PAYG_ITEM : "creditPack");
  if (type === "ajuste") return "adjustment";
  if (type === REVERSAL_MOVEMENT && Object.values<string>(REVERSAL_ITEMS).includes(item)) return item;
  return "other";
}

export function movementTypeName(type: string): MovementType {
  return MOVEMENT_TYPES[type] ?? "other";
}

export function priceList(quote: (item: PriceItem, quantity: number) => number): Record<PriceName, number> {
  return Object.fromEntries(PRICE_ITEMS.map((item) => [PRICE_NAMES[item], quote(item, rateInForce(item).units)])) as Record<PriceName, number>;
}

export function priceUnitList(): Record<PriceName, number> {
  return Object.fromEntries(PRICE_ITEMS.map((item) => [PRICE_NAMES[item], rateInForce(item).units])) as Record<PriceName, number>;
}
