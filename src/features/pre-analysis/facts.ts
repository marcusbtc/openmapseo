import { ratingNumber, type PreAnalysisCopy } from "./copy";
import { POST_DAYS_MAX } from "./scale";
import { segmentOf } from "./segment";
import type { ItemAskId, Level, Report, Review } from "./types";

type FactId = "rating" | "reviews" | "photos" | "replies" | "post" | "region";

export type Fact = { id: FactId; label: string; value: string; note: string | null; level: Level | null };

const JUDGED_BY: Record<FactId, ItemAskId> = {
  rating: "rating",
  reviews: "review-count",
  photos: "photos",
  replies: "unanswered",
  post: "last-post",
  region: "segment-top",
};

type FactText = { value: string; note: string | null };

function repliesText(reviews: Review[], { t, locale }: PreAnalysisCopy): FactText {
  const answered = reviews.filter((review) => review.respondida).length;
  return {
    value: new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(answered / reviews.length),
    note: t("report.facts.repliesNote", { answered, read: reviews.length }),
  };
}

export function factsOf(report: Report, copy: PreAnalysisCopy): Fact[] {
  const { t, locale } = copy;
  const { listing, avaliacoes: reviews } = report.readings;
  const count = (value: number) => new Intl.NumberFormat(locale).format(value);
  const judged = new Map(report.checklist.map((item) => [item.id, item]));
  const segment = segmentOf(report.readings);
  const days = judged.get("last-post")?.values.days;
  const texts: Partial<Record<FactId, FactText>> = {
    rating: { value: listing.nota === null ? "–" : ratingNumber(listing.nota, copy), note: listing.nota === null ? t("report.noRating") : t("report.facts.ratingNote") },
    reviews: { value: count(listing.totalAvaliacoes), note: segment ? t("report.segment.average", { n: segment.average }) : null },
    photos: { value: count(listing.totalFotos), note: null },
    ...(reviews?.length ? { replies: repliesText(reviews, copy) } : {}),
    ...(days === undefined ? {} : { post: { value: t("report.facts.postValue", { days }), note: t("report.facts.postNote", { max: POST_DAYS_MAX }) } }),
    ...(segment ? { region: { value: t("report.facts.regionValue", { position: segment.ownPosition, total: segment.ranked.length }), note: t("report.facts.regionNote") } } : {}),
  };
  return (Object.keys(JUDGED_BY) as FactId[]).flatMap((id) => {
    const text = texts[id];
    return text ? [{ id, label: t(`report.facts.${id}`), ...text, level: judged.get(JUDGED_BY[id])?.level ?? null }] : [];
  });
}
