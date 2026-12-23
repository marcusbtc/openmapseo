import { originalReviewText } from "@/platform/google-business/review-text";
import type { ParsedReview, Listing, Snapshot, Status } from "./rules";

const INFO_URL = "https://mybusinessbusinessinformation.googleapis.com/v1";
const CHECKS_URL = "https://mybusinessverifications.googleapis.com/v1";
const V4_URL = "https://mybusiness.googleapis.com/v4";

const READ_LISTING = ["title", "storefrontAddress", "phoneNumbers", "websiteUri", "categories", "profile", "regularHours", "openInfo", "metadata"].join(",");

export type Fetcher = (url: string, api: string) => Promise<unknown>;

const text = (v: unknown): string | null => (typeof v === "string" && v.trim() ? v.trim() : null);
const list = (v: unknown): unknown[] => (Array.isArray(v) ? v : []);
const field = (o: unknown, ...c: string[]): unknown => c.reduce<unknown>((a, k) => (a && typeof a === "object" ? (a as Record<string, unknown>)[k] : undefined), o);

function hour(v: unknown): string {
  const h = Number(field(v, "hours")) || 0;
  const m = Number(field(v, "minutes")) || 0;
  return `${String(h).padStart(2, "0")}:${String(m).padStart(2, "0")}`;
}

export function hoursAsText(regular: unknown): string | null {
  const days = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];
  const periods = list(field(regular, "periods"))
    .map((p) => {
      const day = text(field(p, "openDay")) ?? "";
      return { dia: day, ordem: days.indexOf(day), linha: `${day} ${hour(field(p, "openTime"))}-${hour(field(p, "closeTime"))}` };
    })
    .filter((p) => p.dia)
    .sort((a, b) => a.ordem - b.ordem || a.linha.localeCompare(b.linha));
  return periods.length ? periods.map((p) => p.linha).join("; ") : null;
}

function categoryId(c: unknown): string | null {
  return text(field(c, "name"))?.replace(/^categories\//, "") ?? null;
}

export function readListing(l: unknown): Listing {
  const end = field(l, "storefrontAddress");
  const address = [
    ...list(field(end, "addressLines")).filter((x): x is string => typeof x === "string" && x.trim().length > 0),
    text(field(end, "sublocality")),
    text(field(end, "locality")),
    text(field(end, "administrativeArea")),
    text(field(end, "postalCode")),
  ]
    .filter(Boolean)
    .join(", ");
  return {
    title: text(field(l, "title")),
    address: address || null,
    phone: text(field(l, "phoneNumbers", "primaryPhone")),
    site: text(field(l, "websiteUri")),
    category: text(field(l, "categories", "primaryCategory", "displayName")),
    categories: list(field(l, "categories", "additionalCategories"))
      .map((c) => text(field(c, "displayName")))
      .filter((x): x is string => !!x),
    description: text(field(l, "profile", "description")),
    hours: hoursAsText(field(l, "regularHours")),
    openStatus: text(field(l, "openInfo", "status")),
    googleEdited: field(l, "metadata", "hasGoogleUpdated") === true,
    categoryId: categoryId(field(l, "categories", "primaryCategory")),
    categoryIds: list(field(l, "categories", "additionalCategories"))
      .map(categoryId)
      .filter((x): x is string => !!x),
  };
}

export function readStatus(v: unknown): Status {
  if (!v || typeof v !== "object") return "desconhecida";
  const reason = text(field(v, "complyWithGuidelines", "recommendationReason"));
  if (field(v, "complyWithGuidelines") !== undefined) {
    if (reason === "BUSINESS_LOCATION_SUSPENDED") return "suspensa";
    if (reason === "BUSINESS_LOCATION_DISABLED") return "desativada";
    return "em_revisao";
  }
  if (field(v, "resolveOwnershipConflict") !== undefined) return "conflito";
  if (field(v, "verify") !== undefined) return "verificar";
  if (field(v, "waitForVoiceOfMerchant") !== undefined) return "em_revisao";
  if (field(v, "hasVoiceOfMerchant") === true) return "ok";
  return "desconhecida";
}

const STARS: Record<string, number> = { ONE: 1, TWO: 2, THREE: 3, FOUR: 4, FIVE: 5 };

export function readReviews(d: unknown): ParsedReview[] {
  const output: ParsedReview[] = [];
  for (const r of list(field(d, "reviews"))) {
    const id = text(field(r, "reviewId")) ?? text(field(r, "name"));
    if (!id) continue;
    output.push({
      id: id.slice(-200),
      author: (text(field(r, "reviewer", "displayName")) ?? "Cliente").slice(0, 80),
      rating: STARS[String(field(r, "starRating"))] ?? null,
      text: originalReviewText(text(field(r, "comment")) ?? "").slice(0, 600),
      date: text(field(r, "createTime")),
      answered: !!field(r, "reviewReply"),
    });
  }
  return output;
}

export type SnapshotReading = { snapshot: Snapshot; errors: string[] };

const message = (e: unknown) => (e instanceof Error ? e.message : String(e)).slice(0, 200);

export async function readSnapshot(ask: Fetcher, fullLocation: string, fatal: (e: unknown) => boolean = () => false): Promise<SnapshotReading> {
  const local = fullLocation.match(/(locations\/[\w-]+)$/)?.[1];
  if (!local) throw new Error("location without the business id");
  const hasAccount = /^accounts\/[\w-]+\/locations\/[\w-]+$/.test(fullLocation);
  const errors: string[] = [];
  let dropped: unknown = null;
  const annotate = (part: string, e: unknown) => {
    if (fatal(e)) dropped ??= e;
    errors.push(`${part}: ${message(e)}`);
  };
  const [listing, status, reviews] = await Promise.all([
    ask(`${INFO_URL}/${local}?readMask=${READ_LISTING}`, "My Business Business Information API").then(readListing, (e) => {
      annotate("ficha", e);
      return null;
    }),
    ask(`${CHECKS_URL}/${local}/VoiceOfMerchantState`, "My Business Verifications API").then(readStatus, (e) => {
      annotate("situação", e);
      return "desconhecida" as const;
    }),
    hasAccount
      ? ask(`${V4_URL}/${fullLocation}/reviews?pageSize=50&orderBy=${encodeURIComponent("updateTime desc")}`, "Google My Business API").then(readReviews, (e) => {
          annotate("avaliações", e);
          return null;
        })
      : Promise.resolve(null),
  ]);
  if (dropped) throw dropped;
  return { snapshot: { listing: listing, status: status, reviews: reviews }, errors };
}
