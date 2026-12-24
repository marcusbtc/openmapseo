import { containsPhrase, foldKey } from "./types";

export const SEARCH_INTENTS = ["buy", "compare", "learn", "broad"] as const;
export type SearchIntent = (typeof SEARCH_INTENTS)[number];

const PHRASES: Record<Exclude<SearchIntent, "broad">, readonly string[]> = {
  learn: [
    "o que", "como", "para que serve", "por que", "ideias", "dicas", "significado", "tabela de medidas",
    "what", "how", "how to", "why", "ideas", "tips", "meaning", "size chart", "size guide",
    "que es", "para que sirve", "consejos", "guia de tallas",
  ],
  buy: [
    "comprar", "compra", "preco", "precos", "barato", "barata", "baratos", "baratas", "promocao", "oferta", "ofertas", "desconto", "cupom", "frete gratis", "loja", "lojas", "online", "atacado", "usado", "usada", "quanto custa", "valor", "a venda",
    "buy", "price", "prices", "cheap", "cheapest", "sale", "deal", "deals", "discount", "coupon", "free shipping", "store", "stores", "shop", "wholesale", "used", "for sale", "how much", "cost",
    "precio", "precios", "descuento", "cupon", "envio gratis", "tienda", "tiendas", "mayorista", "cuanto cuesta", "en venta",
  ],
  compare: ["melhor", "melhores", "best", "mejor", "mejores", "vs", "versus", "ou", "or", "qual", "which", "cual", "review", "reviews", "resenha", "resena", "opiniones", "avaliacao", "comparativo", "alternative", "alternatives", "alternativa"],
};

const ORDER = ["buy", "learn", "compare"] as const;

export function searchIntent(keyword: string): SearchIntent {
  const text = foldKey(keyword);
  return ORDER.find((intent) => PHRASES[intent].some((phrase) => containsPhrase(text, phrase))) ?? "broad";
}
