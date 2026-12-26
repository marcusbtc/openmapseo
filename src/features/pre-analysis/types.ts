export const SOURCES = ["business-info", "updates", "reviews", "listings"] as const;
export type Source = (typeof SOURCES)[number];

const DEPTHS = ["rapida", "completa"] as const;
export type Depth = (typeof DEPTHS)[number];

export const SOURCES_BY_DEPTH = {
  rapida: ["business-info"],
  completa: ["business-info", "updates", "reviews", "listings"],
} as const satisfies Record<Depth, readonly Source[]>;

export type PlaceId = string & { readonly __brand: "PlaceId" };

export function isPlaceId(value: string): value is PlaceId {
  return /^[A-Za-z0-9_-]{8,200}$/.test(value);
}

export function isCid(value: string): boolean {
  return /^\d{8,20}$/.test(value);
}

export function placeOfAddress(value: string | null | undefined): string | null {
  if (!value) return null;
  if (value.startsWith("cid:")) return isCid(value.slice(4)) ? `https://www.google.com/maps?cid=${value.slice(4)}` : null;
  return isPlaceId(value) ? value : null;
}

type ItemState = "pronto" | "pendente";

export type Level = "weak" | "fair" | "good";

export type ItemAskId =
  | "descricao"
  | "servicos"
  | "atributos"
  | "horario"
  | "faq-no-site"
  | "rating"
  | "review-count"
  | "unanswered"
  | "uncommented"
  | "review-trend"
  | "last-post"
  | "segment-average"
  | "segment-top"
  | "claimed"
  | "name"
  | "phone"
  | "website"
  | "photos"
  | "cover"
  | "logo";

export type ItemAsk = {
  id: ItemAskId;
  state: ItemState;
  level: Level;
  values: Record<string, number>;
};

export type Weekday = 0 | 1 | 2 | 3 | 4 | 5 | 6;

export type HoursBand = { opens: number; closes: number };

export type DayHours = { day: Weekday; bands: HoursBand[] };

export type Charge =
  | { depth: "rapida"; credits: number; pendingIncrease: null }
  | { depth: "completa"; credits: number; pendingIncrease: { credits: 6; charged: false } };

export type Listing = {
  nome: string;
  endereco: string | null;
  telefone: string | null;
  site: string | null;
  categoria: string | null;
  reivindicado: boolean;
  descricao: string | null;
  servicos: string[];
  atributos: string[];
  horario: DayHours[] | null;
  faqNoSite: boolean;
  nota: number | null;
  totalAvaliacoes: number;
  totalFotos: number;
  hasCover?: boolean;
  hasLogo?: boolean;
};

export type Post = { data: string | null; tipo: string | null; texto: string | null };
export type Review = { data: string | null; nota: number; texto: string | null; respondida: boolean };
export type Competitor = { posicao: number; nome: string; categoria: string | null; nota: number | null };

export type Coordinate = { latitude: number; longitude: number };

type SegmentPlace = { name: string; rating: number | null; reviewCount: number; coordinate: Coordinate | null };

export type SegmentReading = { own: Coordinate | null; places: SegmentPlace[] };

export type SourceData =
  | { source: "business-info"; listing: Listing; readAt?: string }
  | { source: "updates"; posts: Post[] }
  | { source: "reviews"; reviews: Review[] }
  | { source: "listings"; competitors: Competitor[]; segment?: SegmentReading };

export type Readings = {
  listing: Listing;
  posts: Post[] | null;
  avaliacoes: Review[] | null;
  concorrentes: Competitor[] | null;
  segment?: SegmentReading | null;
  readAt?: string;
};

export type Request = {
  placeId: PlaceId;
  profundidade: Depth;
  esconderPendencias: boolean;
};

export type ParsedRequest = { ok: true; request: Request } | { ok: false; message: string };

export type ReadingOrigin = "real" | "exemplo";

export type Report = {
  request: Request;
  origin: ReadingOrigin;
  charge: Charge;
  readings: Readings;
  checklist: ItemAsk[];
  score: number;
};

export type ReadSource = (source: Source, placeId: PlaceId) => SourceData;
