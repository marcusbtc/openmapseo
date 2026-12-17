export type OwnRating = { rating: number | null; reviewCount: number | null };

export type StoredRating = { ratingHundredths: number | null; reviewCount: number | null; updatedAt: Date };

export type ReadRating = { readAt: Date; googleRating: number | null; reviewCount: number };

const tenths = (value: number) => Math.round(value * 10) / 10;

export function ownRating(stored: StoredRating, read: ReadRating | null): OwnRating {
  const fromStored = stored.ratingHundredths === null ? null : { rating: tenths(stored.ratingHundredths / 100), reviewCount: stored.reviewCount };
  const fromRead = read && read.googleRating !== null ? { rating: tenths(read.googleRating), reviewCount: read.reviewCount } : null;
  const readIsNewer = read !== null && read.readAt.getTime() > stored.updatedAt.getTime();
  if (fromRead && (readIsNewer || !fromStored)) return fromRead;
  if (fromStored) return fromStored;
  return { rating: null, reviewCount: stored.reviewCount };
}

export function fillOwnRating<T extends { rating: number | null; reviewCount: number | null }>(you: T, known: OwnRating): T {
  return {
    ...you,
    rating: you.rating ?? known.rating,
    reviewCount: you.reviewCount ?? known.reviewCount,
  };
}
