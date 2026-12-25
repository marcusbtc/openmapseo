import { Prisma } from "@/generated/prisma/client";
import { signInAs } from "@/features/businesses/action-test/session-stub";
import { changeAccountSchedule, readAccountSchedule } from "@/features/posts/scheduling/schedule";
import type { TeamRole } from "@/features/team/roles";
import { db } from "@/platform/db/db";

export type Shape = {
  role: TeamRole;
  businesses: ReadonlyArray<{ active: boolean; granted: boolean }>;
  main: number;
  chosen: number;
};

type Seeded = { id: string; mark: string; campaign: string; list: string; grid: string; post: string; offer: string; rival: string };

export type Target = Seeded & { active: boolean; visible: boolean };
export type World = { accountId: string; targets: Target[] };

type Row = Record<string, unknown>;
type Touched = { model: string; accountId: unknown; business: unknown };

const SEES_EVERYTHING: readonly TeamRole[] = ["dono", "gerente"];
const PLACE = { latitude: 30.27, longitude: -97.74 };
const POINTS = JSON.stringify(Array.from({ length: 9 }, (_, i) => ({ row: Math.floor(i / 3), column: i % 3, ...PLACE, rank: 2 })));
let serial = 0;

async function seed(accountId: string, active: boolean, favorite: boolean): Promise<Seeded> {
  serial += 1;
  const mark = `bakery${serial}x`;
  const { id } = await db.googleProfile.create({
    data: { accountId, name: `Bakery ${mark}`, city: "Austin", category: `Trade ${mark}`, site: `https://${mark}.example.com`, placeId: `ChIJ-${mark}`, mapsLink: "https://www.google.com/maps/@30.27,-97.74,15z", source: "busca", active, favorite },
  });
  const rival = `rival-${mark}`;
  const offers = [{ id: `offer-${mark}`, name: `Cake ${mark}`, description: "", price: "", photos: 0, onGoogle: false }];
  const competitors = [{ placeId: rival, name: `Rival ${mark}`, address: null, category: null, rating: 4, reviewCount: 9, phone: null, site: `https://${rival}.example.com`, mapsLink: null, rank: 1, ...PLACE }];
  const reading = { version: 1, term: `Trade ${mark}`, city: "Austin", source: "dataforseo", searched: 1, you: { name: mark, rank: 2, rating: 4, reviewCount: 7, hasSite: true, latitude: null, longitude: null }, competitors };
  await db.businessOffers.create({ data: { accountId, profileId: id, products: offers, services: [] } });
  await db.competitorReading.create({ data: { accountId, profileId: id, reference: `concorrentes:seed-${mark}`, term: reading.term, city: "Austin", dataJson: JSON.stringify(reading), credits: 1 } });
  await db.aiVisibilitySchedule.create({ data: { accountId, profileId: id, searchesJson: JSON.stringify([mark]), enginesJson: JSON.stringify(["google"]), country: "US", frequency: "weekly", weekday: 1, hour: 9, timeZone: "UTC", nextAt: new Date("2027-01-04T12:00:00Z") } });
  const campaign = await db.gridCampaign.create({ data: { accountId, profileId: id, keywordsJson: JSON.stringify([mark]), size: 3, frequency: "weekly", weekday: 1, hour: 9, nextAt: new Date("2027-01-04T12:00:00Z") } });
  const list = await db.keywordList.create({ data: { accountId, profileId: id, name: mark, itemsJson: JSON.stringify([{ keyword: mark, volume: null, cpc: null }]) } });
  const grid = await db.gridReading.create({ data: { accountId, profileId: id, reference: `grade:seed-${mark}`, keyword: mark, size: 3, source: "real", ...PLACE, pointsJson: POINTS, competitorsJson: "[]", average: 2, nearAverage: 2, inTop3: 9, inTop20: 9, total: 9 } });
  const post = `post-${mark}`;
  const drafted = await changeAccountSchedule(accountId, { tipo: "criar", id: post, postType: "novidade", titulo: mark, texto: "Fresh bread every morning.", dia: "2027-03-10", cta: { tipo: "nenhum" }, profileId: id });
  if (!drafted.ok) throw new Error(`the post of ${mark} was not stored: ${drafted.error}`);
  return { id, mark, campaign: campaign.id, list: list.id, grid: grid.id, post, offer: offers[0]!.id, rival };
}

export async function worldOf(shape: Shape): Promise<World> {
  const [account, foreign] = await Promise.all([db.account.create({ data: { name: "Agency" } }), db.account.create({ data: { name: "Other agency" } })]);
  const own: Seeded[] = [];
  for (const [index, business] of shape.businesses.entries()) own.push(await seed(account.id, business.active, index === shape.main % shape.businesses.length));
  const outsider = await seed(foreign.id, true, true);
  const chosen = own[shape.chosen % own.length]!.id;
  const user = await db.user.create({ data: { accountId: account.id, name: "Ada", email: `ada-${account.id}@example.com`, passwordHash: "x", role: shape.role, chosenProfileId: chosen } });
  for (const [index, business] of shape.businesses.entries()) if (business.granted) await db.profileAccess.create({ data: { userId: user.id, profileId: own[index]!.id } });
  signInAs({ id: user.id, nome: "Ada", email: user.email, accountId: account.id });
  const sees = ({ granted, active }: Shape["businesses"][number]) => SEES_EVERYTHING.includes(shape.role) || (granted && active);
  return { accountId: account.id, targets: [...own.map((business, index) => ({ ...business, active: shape.businesses[index]!.active, visible: sees(shape.businesses[index]!) })), { ...outsider, active: true, visible: false }] };
}

const tables = Object.values(Prisma.ModelName).map((name) => ({ name, table: (db as unknown as Record<string, { findMany: () => Promise<Row[]> }>)[name.charAt(0).toLowerCase() + name.slice(1)]! }));

export async function storedRows(): Promise<Map<string, Touched>> {
  const found = new Map<string, Touched>();
  for (const { name, table } of tables) {
    for (const row of await table.findMany()) found.set(`${name} ${JSON.stringify(row)}`, { model: name, accountId: row.accountId, business: name === "GoogleProfile" ? row.id : row.profileId });
  }
  for (const { id } of await db.account.findMany({ select: { id: true } })) {
    const reading = await readAccountSchedule(id);
    for (const post of reading.ok ? reading.schedule.posts : []) found.set(`Post ${id} ${JSON.stringify(post)}`, { model: "Post", accountId: id, business: post.profileId });
  }
  return found;
}

export function touchedBetween(before: Map<string, Touched>, after: Map<string, Touched>): Touched[] {
  return [...[...before].filter(([row]) => !after.has(row)), ...[...after].filter(([row]) => !before.has(row))].map(([, touched]) => touched);
}
