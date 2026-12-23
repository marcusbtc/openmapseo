import { FIXTURE } from "./fixtures";
import type { SourceData, Source, PlaceId } from "./types";

export function readStub(source: Source, _placeId: PlaceId): SourceData {
  switch (source) {
    case "business-info":
      return { fonte: source, ficha: FIXTURE.ficha, readAt: FIXTURE.readAt };
    case "updates":
      return { fonte: source, posts: FIXTURE.posts };
    case "reviews":
      return { fonte: source, avaliacoes: FIXTURE.avaliacoes };
    case "listings":
      return { fonte: source, concorrentes: FIXTURE.concorrentes, segment: FIXTURE.segment };
    default: {
      const never: never = source;
      throw new Error(never);
    }
  }
}
