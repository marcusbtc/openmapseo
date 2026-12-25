import { FIXTURE } from "./fixtures";
import type { SourceData, Source, PlaceId } from "./types";

export function readStub(source: Source, _placeId: PlaceId): SourceData {
  switch (source) {
    case "business-info":
      return { source: source, listing: FIXTURE.listing, readAt: FIXTURE.readAt };
    case "updates":
      return { source: source, posts: FIXTURE.posts };
    case "reviews":
      return { source: source, reviews: FIXTURE.reviews };
    case "listings":
      return { source: source, competitors: FIXTURE.competitors, segment: FIXTURE.segment };
    default: {
      const never: never = source;
      throw new Error(never);
    }
  }
}
