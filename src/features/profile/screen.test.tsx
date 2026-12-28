import "@/features/businesses/page-test/setup";

import assert from "node:assert/strict";
import { after, afterEach, describe, it, snapshot } from "node:test";

import { removeTestDatabase } from "@/features/businesses/action-test/setup";
import type { PageModule } from "@/features/businesses/page-test/render";

process.env.APP_SECRET = "s".repeat(40);

const { db } = await import("@/platform/db/db");
const { twoBusinesses } = await import("@/features/businesses/action-test/fixtures");
const { outlineOf } = await import("@/features/businesses/page-test/outline");
const { openPage } = await import("@/features/businesses/page-test/render");
const { buildCard } = await import("@/features/gbp/card");
const { readPanel } = await import("@/features/gbp/record");
const { linkToGoogle } = await import("@/features/reviews/business-world");
const { businessStage } = await import("./board-data");
const { StoredBoard } = await import("./board-section");
const page = (await import("@/app/app/profile/page")) as unknown as PageModule;

snapshot.setDefaultSnapshotSerializers([(value) => value]);

const NAME = "Corner Bakery";
const DESCRIPTION = "Bread baked every morning with local flour, cakes made to order and coffee served all day long.";
const DAYS = ["MONDAY", "TUESDAY", "WEDNESDAY", "THURSDAY", "FRIDAY", "SATURDAY", "SUNDAY"];

const open = (day: string, from: number, to: number) => ({ openDay: day, openTime: { hours: from }, closeDay: day, closeTime: { hours: to } });
const services = (...names: string[]) => names.map((displayName) => ({ freeFormServiceItem: { label: { displayName } } }));
const album = (count: number, cover = true) => ({
  mediaItems: Array.from({ length: count }, (_, n) => ({ name: `photo-${n}`, mediaFormat: "PHOTO", googleUrl: `https://photos.example/${n}.jpg`, locationAssociation: { category: cover && n === 0 ? "COVER" : "ADDITIONAL" } })),
});

const LISTING = {
  profile: { description: DESCRIPTION },
  regularHours: { periods: DAYS.map((day) => open(day, 8, 18)) },
  serviceItems: services("Birthday cakes", "Coffee", "Bread subscription"),
};
const CONTACT = {
  title: NAME,
  phoneNumbers: { primaryPhone: "+1 512 555 0100" },
  websiteUri: "https://www.corner.example/",
  storefrontAddress: { regionCode: "US", locality: "Austin", addressLines: ["1 Sample St"] },
  categories: { primaryCategory: { name: "categories/gcid:bakery", displayName: "Bakery" } },
};
const ATTRIBUTES = { attributes: [{ name: "attributes/has_wi_fi", values: [true] }] };

const SAVED = { address: "9 Old Road, Austin", phone: "+1 512 555 0199", site: "https://old.corner.example", category: "Bakery", claimed: true, ratingHundredths: 460, reviewCount: 128 };
const READING = {
  placeId: "sample-place",
  name: NAME,
  claimed: true,
  primaryCategory: "Bakery",
  additionalCategories: [],
  description: "Bread and cakes.",
  phone: SAVED.phone,
  site: SAVED.site,
  daysWithHours: 4,
  fullAddress: true,
  photoCount: 6,
  hasCover: false,
  googleRating: 4.6,
  reviewCount: 128,
  attributes: ["has_wi_fi", "Outdoor seating"],
  services: ["Birthday cakes"],
};

type Answer = object | number;
type Google = { listing?: Answer; contact?: Answer; attributes?: Answer; photos?: Answer };
type State = {
  role?: "dono" | "leitor";
  connection?: "none" | "expired" | "unlinked";
  signIn?: boolean;
  writer?: boolean;
  saved?: Partial<Record<keyof typeof SAVED, string | number | boolean | null>> & { source?: string };
  reading?: typeof READING | null;
  google?: Google;
};

function googleAnswers({ listing = LISTING, contact = CONTACT, attributes = ATTRIBUTES, photos = album(12) }: Google): void {
  const answer = (value: Answer) => (typeof value === "number" ? new Response("{}", { status: value }) : Response.json(value));
  globalThis.fetch = (async (input: string | URL | Request) => {
    const url = new URL(String(input instanceof Request ? input.url : input));
    if (url.pathname.endsWith("/media")) return answer(photos);
    if (url.pathname.endsWith("/attributes")) return answer(attributes);
    return answer(url.searchParams.get("readMask")?.includes("serviceItems") ? listing : contact);
  }) as typeof fetch;
}

async function bakeryIn({ role = "dono", connection, signIn, writer, saved, reading = READING, google = {} }: State) {
  const world = await twoBusinesses(role, "second");
  const { accountId, second: id } = world;
  await linkToGoogle(world);
  await db.googleProfile.update({ where: { id }, data: { name: NAME, ...SAVED, ...saved, ...(connection === "unlinked" ? { googleLocation: null } : {}) } as never });
  if (connection === "none") await db.connectedAccount.deleteMany({ where: { accountId } });
  if (connection === "expired") await db.connectedAccount.updateMany({ where: { accountId }, data: { validatedAt: null } });
  if (reading) await db.healthReading.create({ data: { accountId, profileId: id, reference: "sample", score: 0, missing: 0, partial: 0, profileJson: JSON.stringify(reading), readAt: new Date("2026-12-01T12:00:00Z") } });
  if (signIn) Object.assign(process.env, { GOOGLE_OAUTH_CLIENT_ID: "sample", GOOGLE_OAUTH_CLIENT_SECRET: "sample" });
  if (writer) process.env.ANTHROPIC_API_KEY = "sample";
  googleAnswers(google);
  return { accountId, id };
}

async function boardIn(state: State): Promise<string> {
  const { id } = await bakeryIn(state);
  const html = await openPage(page, `/app/profile?business=${id}`, []);
  const [, board] = html.split(/(?=<div class="bp" data-profile="board" data-link="(?!reading))/);
  assert.ok(board, "the board is not on the page");
  return board.split(/<script|<section [^>]*id="categories"/)[0]!;
}

async function readingBoardIn(state: State): Promise<string> {
  const { accountId, id } = await bakeryIn(state);
  const { profile } = await readPanel(accountId, id);
  const source = { business: { id, name: NAME, googleLocation: null } as never, card: buildCard(profile!, null), reading: (state.reading === null ? null : READING) as never, stage: await businessStage(accountId, id), canEdit: true };
  return openPage({ default: () => StoredBoard(source) }, "/app/profile", []);
}

const offline = globalThis.fetch;
afterEach(() => {
  globalThis.fetch = offline;
  for (const name of ["GOOGLE_OAUTH_CLIENT_ID", "GOOGLE_OAUTH_CLIENT_SECRET", "ANTHROPIC_API_KEY"]) delete process.env[name];
});
after(removeTestDatabase);

const NEVER_READ = { address: null, phone: null, site: null, category: null, claimed: null, ratingHundredths: null, reviewCount: null, source: "manual" };

const STATES: Record<string, State> = {
  "not connected, with the Google sign-in set up": { connection: "none", signIn: true },
  "not connected, without the Google sign-in, and nothing read yet": { connection: "none", saved: NEVER_READ, reading: null },
  "connection expired": { connection: "expired", signIn: true },
  "connection expired, for a person who only reads": { connection: "expired", role: "leitor" },
  "account connected, business without a Google profile": { connection: "unlinked" },
  "Google does not answer": { google: { listing: 429, contact: 429, attributes: 429, photos: 429 } },
  "Google sends the contact and the photos, but not the listing": { google: { listing: 503, photos: album(3) } },
  "connected, with something to fix here": {
    google: { listing: { ...LISTING, regularHours: { periods: [open("MONDAY", 8, 12), open("MONDAY", 14, 20), { openDay: "TUESDAY", openTime: {}, closeDay: "WEDNESDAY", closeTime: {} }] } } },
  },
  "connected and complete, with the AI writer on": { writer: true, google: { listing: { ...LISTING, serviceItems: services(...Array.from({ length: 14 }, (_, n) => `Service ${n + 1}`)) } } },
  "connected, with photos that nobody read": { reading: null, google: { photos: 503 } },
  "connected, for a person who only reads": { role: "leitor", writer: true, google: { photos: album(3) } },
  "connected, but Google does not send the contact": { writer: true, reading: null, google: { contact: 503 } },
  "connected, with services that Google locks": { google: { listing: { ...LISTING, serviceItems: [], metadata: { canModifyServiceList: false } } } },
  "connected, with services only from Google's own list": { google: { listing: { ...LISTING, serviceItems: ["a", "b", "c"].map((id) => ({ structuredServiceItem: { serviceTypeId: `job_type_id:${id}` } })) } } },
  "connected, and empty on Google": { reading: null, google: { listing: {}, contact: { title: NAME }, attributes: {}, photos: {} } },
  "connected, a business that goes to the customer": { google: { contact: { ...CONTACT, storefrontAddress: undefined, serviceArea: { businessType: "CUSTOMER_LOCATION_ONLY", places: { placeInfos: [{ placeName: "Austin", placeId: "a" }, { placeName: "Round Rock", placeId: "b" }] } } } } },
};

const ONLY_GAP: Record<string, State> = {
  claimed: { saved: { claimed: false }, google: { contact: 503 } },
  category: { google: { contact: { ...CONTACT, categories: undefined } } },
  description: { google: { listing: { ...LISTING, profile: undefined } } },
  phone: { google: { contact: { ...CONTACT, phoneNumbers: undefined } } },
  website: { google: { contact: { ...CONTACT, websiteUri: undefined } } },
  hours: { google: { listing: { ...LISTING, regularHours: undefined } } },
  address: { google: { contact: { ...CONTACT, storefrontAddress: undefined } } },
  cover: { google: { photos: album(12, false) } },
  photos: { google: { photos: album(3) } },
  services: { google: { listing: { ...LISTING, serviceItems: services("Coffee") } } },
  attributes: { google: { attributes: {} } },
};

describe("business profile screen: what each state shows", () => {
  it("while Google answers", async (t) => t.assert.snapshot(outlineOf(await readingBoardIn({}))));
  it("while Google answers, with nothing read before", async (t) => t.assert.snapshot(outlineOf(await readingBoardIn({ saved: NEVER_READ, reading: null }))));

  for (const [name, state] of Object.entries(STATES)) it(name, async (t) => t.assert.snapshot(outlineOf(await boardIn(state))));

  it("the next step when only one field is missing", async (t) => {
    const steps: string[] = [];
    for (const [field, state] of Object.entries(ONLY_GAP)) {
      const [step] = /<div class="bp-next">[\s\S]*?<\/div>/.exec(await boardIn({ reading: null, ...state })) ?? ["none"];
      steps.push(`${field}\n${outlineOf(step)}`);
    }
    t.assert.snapshot(steps.join("\n\n"));
  });

  it("one link to the photos on Google: in the next step, or in the card of the photos", async () => {
    for (const field of ["photos", "hours"]) {
      const links = (await boardIn({ reading: null, ...ONLY_GAP[field] })).match(/href="https:\/\/business\.google\.com\/" target="_blank" rel="noopener noreferrer"/g);
      assert.equal(links?.length, 1, field);
    }
  });

  it("no stars for a rating of zero", async () => {
    const board = await boardIn({ saved: { ratingHundredths: 0, reviewCount: 0 } });
    assert.match(board, /<p class="bp-rating"><span>No Google rating yet<\/span>/);
  });
});
