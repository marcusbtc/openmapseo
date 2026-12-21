import { listPrice, regularPrice, type PriceItem } from "@/features/gbp/prices";

export type PriceRow = { id: string; items: readonly PriceItem[] };

export const PRICE_TABLE = [
  { id: "quick", items: ["preAnaliseRapida"] },
  { id: "full", items: ["preAnaliseCompleta"] },
  { id: "businessSearch", items: ["businessSearch"] },
  { id: "leads", items: ["leads"] },
  { id: "categories", items: ["categoriasPalavra"] },
  { id: "reviews", items: ["avaliacoesPor100"] },
  { id: "point", items: ["gradePonto"] },
  { id: "pointPremium", items: ["gradePontoPremium"] },
  { id: "pointUltra", items: ["gradePontoUltra"] },
  { id: "health", items: ["saude"] },
  { id: "protection", items: ["monitorMes"] },
  { id: "protectionAuto", items: ["protecaoMes"] },
  { id: "competitors", items: ["concorrentes"] },
  { id: "gap", items: ["lacunaPalavras"] },
  { id: "citations", items: ["citacoes"] },
  { id: "domain", items: ["dominioVisao", "dominioBacklinks"] },
  { id: "organic", items: ["posicaoOrganica"] },
  { id: "aiOverview", items: ["visaoIaBusca"] },
  { id: "aiClaude", items: ["aiAnswerClaude"] },
  { id: "aiPerplexity", items: ["aiAnswerPerplexity"] },
  { id: "aiPrompts", items: ["rascunhoIaNossa"] },
  { id: "keywords", items: ["palavrasLocal"] },
  { id: "keywordVolume", items: ["palavrasVolume"] },
  { id: "keywordIdeas", items: ["rascunhoIaNossa"] },
  { id: "posts", items: ["posts"] },
  { id: "hotel", items: ["hotelAvaliacoes"] },
  { id: "draftOurs", items: ["rascunhoIaNossa"] },
  { id: "postDraft", items: ["rascunhoIaNossa"] },
  { id: "postImage", items: ["postImage"] },
  { id: "reviewThemes", items: ["rascunhoIaNossa"] },
  { id: "competitorThemes", items: ["competitorReviewThemes"] },
  { id: "connect", items: ["conectar"] },
  { id: "card", items: ["cardProprio"] },
] as const satisfies ReadonlyArray<PriceRow>;

export type PriceRowId = (typeof PRICE_TABLE)[number]["id"];

export function rowPrice(row: PriceRow, now: Date = new Date()): { list: number; regular: number } {
  return {
    list: row.items.reduce((sum, item) => sum + listPrice(item, 1, now), 0),
    regular: row.items.reduce((sum, item) => sum + regularPrice(item), 0),
  };
}
