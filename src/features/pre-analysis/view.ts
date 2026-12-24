import { formatDate } from "@/platform/i18n/dates";

import { preAnalysisCopy, presentChecklist, ratingNumber, type PreAnalysisCopy } from "./copy";
import { levelCounts, scoreLevel } from "./scale";
import { segmentVista, type SegmentVista } from "./segment-view";
import { factsOf, type Fact } from "./facts";
import type { Review, Competitor, Level, Post, Report } from "./types";

type ItemVista = {
  rotulo: string;
  estado: "pronto" | "pendente";
  level: Level;
  levelText: string;
  why: string;
  detalhe: string;
  noPdf: boolean;
};

export type Vista = {
  nome: string;
  categoria: string;
  endereco: string;
  nota: string;
  reivindicado: string;
  claimed: boolean;
  cobranca: string;
  priceNotice: string | null;
  sampleNotice: string | null;
  readAt: string | null;
  profileOnly: boolean;
  score: { value: number; level: Level; text: string; counts: string; levels: Record<Level, number> };
  facts: Fact[];
  checklist: ItemVista[];
  postsSummary: string | null;
  reviewsSummary: string | null;
  competitorsSummary: string | null;
  segment: SegmentVista | null;
  fileName: string;
  profundidade: Report["pedido"]["profundidade"];
};

export type GenerationResult =
  | { ok: true; vista: Vista; pdfBase64: string; snapshotId?: string }
  | { ok: false; mensagem: string };

function screenRating(rating: number | null, copy: PreAnalysisCopy): string {
  if (rating === null) return copy.t("report.noRating");
  return copy.t("report.rating", { rating: ratingNumber(rating, copy) });
}

function postsSummary(posts: Post[], copy: PreAnalysisCopy): string {
  return copy.t("report.postsSummary", { n: posts.length });
}

function reviewsSummary(reviews: Review[], total: number, copy: PreAnalysisCopy): string {
  if (reviews.length === 0) return copy.t("report.reviewsNone");
  const unanswered = reviews.filter((item) => !item.respondida).length;
  return copy.t("report.reviewsSummary", { read: reviews.length, total: Math.max(total, reviews.length), unanswered });
}

function competitorsSummary(list: Competitor[], copy: PreAnalysisCopy): string {
  if (list.length === 0) return copy.t("report.competitorsNone");
  const first = [...list].sort((a, b) => a.posicao - b.posicao)[0];
  return copy.t("report.competitorsSummary", { n: list.length, name: first.nome });
}

function fileName(report: Report): string {
  const slug = report.readings.ficha.nome
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const kind = report.pedido.profundidade === "rapida" ? "quick" : "full";
  const part = slug || report.pedido.placeId.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return `pre-analysis-${kind}-${part}.pdf`;
}

function readAtText(readAt: string | undefined, copy: PreAnalysisCopy): string | null {
  return readAt ? formatDate(readAt, copy.locale, { dateStyle: "medium", timeStyle: "short" }) : null;
}

export function vistaDe(report: Report, copy: PreAnalysisCopy = preAnalysisCopy(), profileOnly = false): Vista {
  const { ficha, posts, avaliacoes, concorrentes } = report.readings;
  const hide = report.pedido.esconderPendencias;
  const levels = levelCounts(report.checklist);
  return {
    nome: ficha.nome,
    categoria: ficha.categoria ?? copy.t("report.noCategory"),
    endereco: ficha.endereco ?? copy.t("report.noAddress"),
    nota: screenRating(ficha.nota, copy),
    reivindicado: ficha.reivindicado ? copy.t("report.claimed") : copy.t("report.notClaimed"),
    claimed: ficha.reivindicado,
    cobranca: copy.t("credits", { n: report.cobranca.creditos }),
    priceNotice: null,
    sampleNotice: report.origem === "exemplo" ? copy.t("report.sampleNotice") : null,
    readAt: readAtText(report.readings.readAt, copy),
    profileOnly,
    score: {
      value: report.score,
      level: scoreLevel(report.score),
      text: copy.t("report.scoreOf", { score: report.score }),
      counts: copy.t("report.levelCounts", levels),
      levels,
    },
    facts: factsOf(report, copy),
    checklist: presentChecklist(report, copy).map(({ id: _id, ...item }) => ({
      ...item,
      noPdf: hide && item.estado === "pendente",
    })),
    postsSummary: posts === null ? null : postsSummary(posts, copy),
    reviewsSummary: avaliacoes === null ? null : reviewsSummary(avaliacoes, ficha.totalAvaliacoes, copy),
    competitorsSummary: concorrentes === null ? null : competitorsSummary(concorrentes, copy),
    segment: segmentVista(report.readings, copy),
    fileName: fileName(report),
    profundidade: report.pedido.profundidade,
  };
}
