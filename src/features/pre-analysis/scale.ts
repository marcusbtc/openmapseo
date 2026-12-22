import { segmentOf } from "./segment";
import type { ItemAsk, ItemAskId, Level, Listing, Post, Readings, Review } from "./types";

export const NAME_MAX = 98;
export const DESCRIPTION_MIN = 50;
export const PHOTOS_MIN = 3;
export const REVIEWS_MIN = 3;
export const POST_DAYS_MAX = 30;

const POINTS: Record<Level, number> = { weak: 0, fair: 50, good: 100 };
const LEVEL_ORDER: readonly Level[] = ["weak", "fair", "good"];
const DAY_MS = 24 * 60 * 60 * 1000;
const TREND_RECENT = 10;
const TREND_MIN = 3;

type Judged = ItemAsk | null;

function item(id: ItemAskId, level: Level, values: Record<string, number> = {}): ItemAsk {
  return { id, level, estado: level === "good" ? "pronto" : "pendente", values };
}

function filled(value: string | null): boolean {
  return Boolean(value?.trim());
}

function present(id: ItemAskId, ready: boolean): ItemAsk {
  return item(id, ready ? "good" : "weak");
}

function known(id: ItemAskId, ready: boolean | undefined): Judged {
  return ready === undefined ? null : present(id, ready);
}

function atLeast(value: number, good: number, fair: number): Level {
  if (value >= good) return "good";
  return value >= fair ? "fair" : "weak";
}

function atMost(value: number, good: number, fair: number): Level {
  if (value <= good) return "good";
  return value <= fair ? "fair" : "weak";
}

function listingItems(listing: Listing): Judged[] {
  const name = [...listing.nome.trim()].length;
  const description = [...(listing.descricao?.trim() ?? "")].length;
  return [
    item("rating", atLeast(listing.nota ?? 0, 4, 3), { rating: listing.nota ?? 0 }),
    item("review-count", atLeast(listing.totalAvaliacoes, REVIEWS_MIN, 1), { n: listing.totalAvaliacoes, min: REVIEWS_MIN }),
    item("descricao", atLeast(description, DESCRIPTION_MIN, 1), { n: description, min: DESCRIPTION_MIN }),
    item("photos", atLeast(listing.totalFotos, PHOTOS_MIN, 1), { n: listing.totalFotos, min: PHOTOS_MIN }),
    known("cover", listing.hasCover),
    known("logo", listing.hasLogo),
    present("horario", Boolean(listing.horario?.length)),
    present("phone", filled(listing.telefone)),
    present("website", filled(listing.site)),
    filled(listing.site) ? present("faq-no-site", listing.faqNoSite) : null,
    item("name", name <= NAME_MAX ? "good" : "fair", { n: name, max: NAME_MAX }),
    listing.servicos.length > 0 ? present("servicos", true) : null,
    present("atributos", listing.atributos.length > 0),
    present("claimed", listing.reivindicado),
  ];
}

function percent(part: number, whole: number): number {
  return Math.round((part / whole) * 100);
}

function trend(reviews: Review[], overall: number | null): Judged {
  const recent = reviews.slice(0, TREND_RECENT);
  if (overall === null || recent.length < TREND_MIN) return null;
  const average = recent.reduce((sum, review) => sum + review.nota, 0) / recent.length;
  return item("review-trend", atMost(overall - average, 0.1, 0.3), { recent: average, overall, n: recent.length });
}

function reviewItems(reviews: Review[], overall: number | null): Judged[] {
  if (reviews.length === 0) return [];
  const read = reviews.length;
  const unanswered = reviews.filter((review) => !review.respondida).length;
  const uncommented = reviews.filter((review) => !review.texto).length;
  return [
    item("unanswered", atMost(percent(unanswered, read), 10, 30), { n: unanswered, read }),
    item("uncommented", atMost(percent(uncommented, read), 50, 75), { n: uncommented, read }),
    trend(reviews, overall),
  ];
}

function lastPost(posts: Post[], now: number): Judged {
  if (posts.length === 0) return item("last-post", "weak", { days: -1, max: POST_DAYS_MAX });
  const latest = Math.max(...posts.map((post) => (post.data ? Date.parse(post.data) : Number.NaN)).filter(Number.isFinite));
  if (!Number.isFinite(latest)) return null;
  const days = Math.max(0, Math.floor((now - latest) / DAY_MS));
  return item("last-post", atMost(days, POST_DAYS_MAX, POST_DAYS_MAX * 2), { days, max: POST_DAYS_MAX });
}

function segmentItems(readings: Readings): Judged[] {
  const segment = segmentOf(readings);
  if (!segment) return [];
  const { ownCount, average, analysed, ownPosition } = segment;
  return [
    item("segment-average", atLeast(ownCount, average, average / 2), { n: ownCount, average, analysed }),
    item("segment-top", atMost(ownPosition, 10, 20), { position: ownPosition, analysed }),
  ];
}

export function checklistDe(readings: Readings, now: Date = new Date()): ItemAsk[] {
  const read = readings.readAt ? Date.parse(readings.readAt) : now.getTime();
  return [
    ...listingItems(readings.ficha),
    ...reviewItems(readings.avaliacoes ?? [], readings.ficha.nota),
    readings.posts === null ? null : lastPost(readings.posts, read),
    ...segmentItems(readings),
  ]
    .filter((judged): judged is ItemAsk => judged !== null)
    .sort((a, b) => LEVEL_ORDER.indexOf(a.level) - LEVEL_ORDER.indexOf(b.level));
}

export function scoreOf(items: readonly ItemAsk[]): number {
  if (items.length === 0) return 0;
  return Math.floor(items.reduce((sum, { level }) => sum + POINTS[level], 0) / items.length);
}

export function scoreLevel(score: number): Level {
  return atLeast(score, 80, 60);
}

export function levelCounts(items: readonly ItemAsk[]): Record<Level, number> {
  const counts: Record<Level, number> = { weak: 0, fair: 0, good: 0 };
  for (const { level } of items) counts[level] += 1;
  return counts;
}
