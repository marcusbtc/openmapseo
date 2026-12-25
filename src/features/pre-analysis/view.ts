import { formatDate } from "@/platform/i18n/dates";

import { preAnalysisCopy, presentChecklist, ratingNumber, type PreAnalysisCopy } from "./copy";
import { levelCounts, scoreLevel } from "./scale";
import { segmentView, type SegmentView } from "./segment-view";
import { factsOf, type Fact } from "./facts";
import type { Review, Competitor, Level, Post, Report } from "./types";

type ChecklistItemView = {
  label: string;
  state: "pronto" | "pendente";
  level: Level;
  levelText: string;
  why: string;
  detail: string;
  noPdf: boolean;
};

export type PreAnalysisView = {
  nome: string;
  category: string;
  address: string;
  rating: string;
  reivindicado: string;
  claimed: boolean;
  charge: string;
  priceNotice: string | null;
  sampleNotice: string | null;
  readAt: string | null;
  profileOnly: boolean;
  score: { value: number; level: Level; text: string; counts: string; levels: Record<Level, number> };
  facts: Fact[];
  checklist: ChecklistItemView[];
  postsSummary: string | null;
  reviewsSummary: string | null;
  competitorsSummary: string | null;
  segment: SegmentView | null;
  fileName: string;
  depth: Report["request"]["profundidade"];
};

export type GenerationResult =
  | { ok: true; view: PreAnalysisView; pdfBase64: string; snapshotId?: string }
  | { ok: false; message: string };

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
  const slug = report.readings.listing.nome
    .normalize("NFD")
    .replace(/\p{M}/gu, "")
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-|-$/g, "");
  const kind = report.request.profundidade === "rapida" ? "quick" : "full";
  const part = slug || report.request.placeId.toLowerCase().replace(/[^a-z0-9]+/g, "-");
  return `pre-analysis-${kind}-${part}.pdf`;
}

function readAtText(readAt: string | undefined, copy: PreAnalysisCopy): string | null {
  return readAt ? formatDate(readAt, copy.locale, { dateStyle: "medium", timeStyle: "short" }) : null;
}

export function viewOf(report: Report, copy: PreAnalysisCopy = preAnalysisCopy(), profileOnly = false): PreAnalysisView {
  const { listing, posts, avaliacoes: reviews, concorrentes: competitors } = report.readings;
  const hide = report.request.esconderPendencias;
  const levels = levelCounts(report.checklist);
  return {
    nome: listing.nome,
    category: listing.categoria ?? copy.t("report.noCategory"),
    address: listing.endereco ?? copy.t("report.noAddress"),
    rating: screenRating(listing.nota, copy),
    reivindicado: listing.reivindicado ? copy.t("report.claimed") : copy.t("report.notClaimed"),
    claimed: listing.reivindicado,
    charge: copy.t("credits", { n: report.charge.credits }),
    priceNotice: null,
    sampleNotice: report.origin === "exemplo" ? copy.t("report.sampleNotice") : null,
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
      noPdf: hide && item.state === "pendente",
    })),
    postsSummary: posts === null ? null : postsSummary(posts, copy),
    reviewsSummary: reviews === null ? null : reviewsSummary(reviews, listing.totalAvaliacoes, copy),
    competitorsSummary: competitors === null ? null : competitorsSummary(competitors, copy),
    segment: segmentView(report.readings, copy),
    fileName: fileName(report),
    depth: report.request.profundidade,
  };
}
