import type { PriceItem } from "@/features/gbp/prices";

type Recovery = "stored-result" | "open-run" | "charged-last" | "retried" | "unknowable";

export const RECOVERY = {
  grade: "stored-result",
  saude: "stored-result",
  citacoes: "stored-result",
  dominio: "stored-result",
  posicao: "stored-result",
  "visao-ia": "stored-result",
  "ai-grid": "stored-result",
  concorrentes: "stored-result",
  lacuna: "stored-result",
  motor: "stored-result",
  sentiment: "stored-result",
  questions: "stored-result",
  keywords: "open-run",
  "keywords-more": "open-run",
  "keyword-volume": "open-run",
  "keyword-ideas": "open-run",
  "keyword-clusters": "open-run",
  "ai-prompts": "open-run",
  recommendations: "open-run",
  "description-draft": "open-run",
  "post-draft": "open-run",
  "post-image": "open-run",
  "post-month": "open-run",
  "post-month-image": "open-run",
  rascunho: "open-run",
  "review-bulk": "open-run",
  "review-auto": "retried",
  leads: "charged-last",
  "business-search": "charged-last",
  "pre-analise": "charged-last",
  protection: "charged-last",
  conectar: "charged-last",
  "alert-email": "unknowable",
} as const satisfies Record<string, Recovery>;

export type ChargeKind = keyof typeof RECOVERY;

type KindsWith<R extends Recovery> = { [K in ChargeKind]: (typeof RECOVERY)[K] extends R ? K : never }[ChargeKind];

export type StoredKind = KindsWith<"stored-result">;
export type RunKind = KindsWith<"open-run">;

export const CHARGED_AS = {
  conectar: ["conectar"],
  saude: ["saude"],
  gradePonto: ["grade"],
  gradePontoPremium: ["grade"],
  gradePontoUltra: ["grade"],
  categoriasGradeReserva: [],
  categoriasPalavra: ["motor"],
  completarCategorias: [],
  palavrasLocal: ["keywords"],
  palavrasLocalAoVivo: [],
  palavrasVolume: ["keyword-volume"],
  monitorMes: ["protection"],
  protecaoMes: ["protection"],
  rascunhoIaNossa: ["ai-prompts", "description-draft", "keyword-clusters", "keyword-ideas", "post-draft", "post-month", "rascunho", "recommendations", "review-auto", "review-bulk", "sentiment"],
  rascunhoIaCliente: [],
  preAnaliseRapida: ["pre-analise"],
  preAnaliseCompleta: ["pre-analise"],
  concorrentes: ["concorrentes"],
  lacunaPalavras: ["lacuna"],
  avaliacoesPor100: ["motor"],
  posts: ["motor"],
  leads: ["leads"],
  cardFora: [],
  cardProprio: [],
  tendenciaStandard: [],
  tendenciaLive: [],
  hotelAvaliacoes: ["motor"],
  visaoIaBusca: ["visao-ia", "ai-grid"],
  citacoes: ["citacoes"],
  dominioVisao: ["dominio"],
  dominioBacklinks: ["dominio"],
  posicaoOrganica: ["posicao"],
  competitorReviewThemes: ["sentiment"],
  businessSearch: ["business-search"],
  postImage: ["post-image", "post-month-image"],
  aiAnswerClaude: ["visao-ia", "ai-grid"],
  aiAnswerPerplexity: ["visao-ia", "ai-grid"],
  moreKeywords: ["keywords-more"],
  alertEmail: ["alert-email"],
  questionSearch: ["questions"],
} as const satisfies Record<PriceItem, readonly ChargeKind[]>;

type KindsOf<I extends PriceItem> = (typeof CHARGED_AS)[I][number];

export type ChargeReference<I extends PriceItem = PriceItem> = `${KindsOf<I>}:${string}`;
export type DirectReference<I extends PriceItem = PriceItem> = `${Exclude<KindsOf<I>, RunKind>}:${string}`;

export function kindOf(reference: string): ChargeKind | null {
  const kind = reference.split(":")[0] ?? "";
  return Object.hasOwn(RECOVERY, kind) ? (kind as ChargeKind) : null;
}

export function leavesOpenRun(reference: string): boolean {
  const kind = kindOf(reference);
  return kind !== null && RECOVERY[kind] === "open-run";
}
