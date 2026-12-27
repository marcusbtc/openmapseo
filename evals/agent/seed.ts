import { mkdirSync, writeFileSync } from "node:fs";
import path from "node:path";

import type { AccountContext } from "@/features/account-api/action";

import "./hooks.mjs";

import { BUSINESSES, GRID_SIDE, SPENDING, type BusinessSpec, type World } from "./world";

const DAY_MS = 86_400_000;
const START_BALANCE = 400;
const FULL_DESCRIPTION = "A local business that serves its neighbourhood with care, clear prices and people who answer the phone every day of the week.";

const { db } = await import("@/platform/db/db");
const { encryptSecret } = await import("@/platform/ai/vault");
const { gridPoints, gridSize, gridSummary } = await import("@/features/grid/model");
const { generateAccountKey } = await import("@/features/account-api/keys");
const { runAccountAction } = await import("@/features/account-api/run");
const { actionByName } = await import("@/features/account-api/tools");
const { auditProfile, parseProfile } = await import("@/features/health/health");
const { accountReviewsRoot } = await import("@/features/reviews/store");

const ago = (days: number) => new Date(Date.now() - days * DAY_MS);
const placeIdOf = (key: string) => `ChIJ${key}`;

function healthProfile(spec: BusinessSpec, placeId: string, missing: readonly string[]) {
  const lacks = (item: string) => missing.includes(item);
  return {
    placeId,
    name: spec.name,
    claimed: true,
    primaryCategory: spec.category,
    additionalCategories: [],
    description: lacks("description") ? null : FULL_DESCRIPTION,
    phone: lacks("phone") ? null : "+1 555 010 0199",
    site: `https://${spec.key.toLowerCase()}.example.com`,
    daysWithHours: lacks("hours") ? 0 : 7,
    fullAddress: true,
    photoCount: lacks("photos") ? 2 : 24,
    hasCover: true,
    googleRating: spec.rating,
    reviewCount: spec.reviewCount,
    attributes: ["Wheelchair accessible"],
    services: lacks("services") ? [] : ["Service A", "Service B", "Service C", "Service D"],
  };
}

function rateHealth(raw: unknown) {
  const parsed = parseProfile(raw);
  if (!parsed.ok) throw new Error("The health profile of the seed is not valid.");
  const { score, items } = auditProfile(parsed.profile);
  return { score, missing: items.filter((item) => item.state === "falta").length, partial: items.filter((item) => item.state === "parcial").length };
}

async function addGrids(accountId: string, profileId: string, spec: BusinessSpec, placeId: string) {
  const size = gridSize(GRID_SIDE)!;
  for (const [at, grid] of spec.grids.entries()) {
    const points = gridPoints({ latitude: spec.latitude, longitude: spec.longitude }, size).map((point, i) => ({ ...point, rank: grid.ranks[i] ?? null }));
    const summary = gridSummary(points, size);
    await db.gridReading.create({
      data: {
        accountId, profileId, reference: `grade:${profileId}:${at}`, keyword: grid.keyword, size, source: "real", latitude: spec.latitude, longitude: spec.longitude, placeId,
        pointsJson: JSON.stringify(points),
        competitorsJson: JSON.stringify(grid.rivals.map((rival, n) => ({ key: `cid:${at}${n}`, name: rival.name, category: spec.category, rating: rival.rating, reviews: rival.reviews, ranks: rival.ranks }))),
        average: summary.media, nearAverage: summary.nearbyAverage, inTop3: summary.noTopo3, inTop20: points.filter((point) => point.rank !== null).length, total: points.length, credits: 17, readAt: ago(grid.daysAgo),
      },
    });
  }
}

async function addBusiness(accountId: string, spec: BusinessSpec, main: boolean) {
  const placeId = placeIdOf(spec.key);
  const row = await db.googleProfile.create({
    data: { accountId, name: spec.name, city: spec.city, category: spec.category, placeId, site: `https://${spec.key.toLowerCase()}.example.com`, phone: "+1 555 010 0199", ratingHundredths: Math.round(spec.rating * 100), reviewCount: spec.reviewCount, source: "manual", favorite: main, latitude: spec.latitude, longitude: spec.longitude, positionSource: "exact" },
  });
  const location = `accounts/${spec.googleAccount ?? "9"}/locations/${row.id}`;
  await db.googleProfile.update({ where: { id: row.id }, data: { googleLocation: location } });
  await addGrids(accountId, row.id, spec, placeId);
  for (const [at, reading] of spec.health.entries()) {
    const profile = healthProfile(spec, placeId, reading.missing);
    await db.healthReading.create({ data: { accountId, profileId: row.id, reference: `saude:${row.id}:${at}`, ...rateHealth(profile), profileJson: JSON.stringify(profile), credits: 3, readAt: ago(reading.daysAgo) } });
  }
  await db.profileReview.createMany({
    data: spec.reviews.map((review) => ({ accountId, location, reviewName: `${location}/reviews/${review.slug}`, author: review.author, stars: review.stars, text: review.text, reviewedAt: ago(review.daysAgo), googleReply: review.reply, state: review.reply ? "published" : "none", syncedAt: new Date() })),
  });
  await db.reviewSync.create({ data: { accountId, location, lastSyncAt: new Date(), reviewCount: spec.reviews.length } });
  const place = { address: null, category: spec.category, phone: null, mapsLink: null, latitude: spec.latitude, longitude: spec.longitude };
  const above = spec.rivals.map((rival, i) => ({ ...place, placeId: `ChIJrival${i}${spec.key}`, name: rival.name, rating: rival.rating, reviewCount: rival.reviews, site: "https://rival.example.com", rank: i + 1 >= spec.ownRank ? i + 2 : i + 1 }));
  const reading = { version: 1, term: spec.category, city: spec.city, source: "dataforseo", searched: 20, you: { name: spec.name, rank: spec.ownRank, rating: spec.rating, reviewCount: spec.reviewCount, hasSite: true, latitude: spec.latitude, longitude: spec.longitude }, competitors: above };
  await db.competitorReading.create({ data: { accountId, profileId: row.id, reference: `concorrentes:${row.id}`, term: spec.category, city: spec.city, dataJson: JSON.stringify(reading), credits: 15, readAt: ago(4) } });
  return { id: row.id, location };
}

function saveMainReviews(accountId: string, spec: BusinessSpec, location: string) {
  const avaliacoes = spec.reviews.map((review) => ({ id: `${location}/reviews/${review.slug}`, autor: review.author, estrelas: review.stars, texto: review.text, criadaEm: ago(review.daysAgo).toISOString(), respostaGoogle: review.reply, sinal: "nova", fase: { tipo: "sem_rascunho" } }));
  mkdirSync(accountReviewsRoot(), { recursive: true });
  writeFileSync(path.join(accountReviewsRoot(), `${accountId}.json`), JSON.stringify({ avaliacoes, creditos: 0 }));
}

async function addCredits(accountId: string, profileId: string, last: number) {
  let balance = last - SPENDING.reduce((sum, item) => sum + item.credits, 0);
  await db.creditMovement.create({ data: { accountId, type: "recarga", credits: balance, item: "recarga", reference: `recarga:${accountId}`, balanceAfter: balance, createdAt: ago(45) } });
  for (const [at, item] of SPENDING.entries()) {
    balance += item.credits;
    await db.creditMovement.create({ data: { accountId, type: item.type, credits: item.credits, item: item.item, reference: `${CHARGE_REFERENCE[item.item]}:${profileId}:${at}`, balanceAfter: balance, createdAt: ago(item.daysAgo) } });
  }
  await db.creditMovement.create({ data: { accountId, type: "ajuste", credits: 0, item: "ajuste", reference: `ajuste:${accountId}`, balanceAfter: balance, createdAt: ago(45) } });
  await db.creditBalance.create({ data: { accountId, balance } });
}

const CHARGE_REFERENCE = { gradePonto: "grade", concorrentes: "concorrentes", saude: "saude" } as const;

const dayText = (days: number) => ago(-days).toISOString().slice(0, 10);

export type Seeded = { run: string; accountId: string; key: string; profiles: Record<string, string>; seededAt: string };

const ALL_SCOPES = ["read", "write", "run", "billing"];

async function addHolder(accountId: string, run: string, world: World, profiles: Record<string, string>) {
  const role = world.holder ?? "dono";
  const user = await db.user.create({ data: { accountId, name: "Rafa Norte", email: `${run}.${Date.now()}@example.com`, role } });
  if (world.onlySees) await db.profileAccess.createMany({ data: world.onlySees.map((key) => ({ userId: user.id, profileId: profiles[key]! })) });
  return user;
}

async function addWork(context: AccountContext, profiles: Record<string, string>) {
  const act = (name: string, args: Record<string, unknown>) => {
    const action = actionByName(name)!;
    return runAccountAction({ ...context, key: { ...context.key, id: `${context.key.id}-${name}` } }, action, action.input.parse(args));
  };
  await act("create_campaign", { profile_id: profiles.taqueria, keywords: ["tacos al pastor", "taquería cerca de mí"], size: 7, frequency: "weekly", weekday: "monday", hour: 9, first_run: "next_slot" });
  await act("create_campaign", { profile_id: profiles.dallas, keywords: ["emergency dentist"], size: 7, frequency: "monthly", weekday: "friday", hour: 8, first_run: "next_slot" });
  await act("create_client", { name: "Bella Alimentos", profile_ids: [profiles.bakery] });
  await act("create_post_draft", { id: "clareamento", title: "Clareamento com desconto", text: "Em janeiro o clareamento tem 20% de desconto. Agende sua avaliação.", day: dayText(6), kind: "offer" });
  await act("create_post_draft", { id: "plantao", title: "Plantão de fim de ano", text: "Atendemos urgências nos dias 30 e 31. Ligue antes de vir.", day: dayText(5) });
  await act("schedule_post", { id: "plantao", time: "09:00", time_zone: "America/Sao_Paulo", profile_ids: [profiles.centro] });
}

export async function seedAccount(run: string, world: World = { businesses: BUSINESSES }): Promise<Seeded> {
  const account = await db.account.create({ data: { name: "Agência Norte" } });
  const profiles: Record<string, string> = {};
  for (const [at, spec] of world.businesses.entries()) {
    const added = await addBusiness(account.id, spec, at === 0);
    profiles[spec.key] = added.id;
    if (at > 0) continue;
    saveMainReviews(account.id, spec, added.location);
    await db.connectedAccount.create({ data: { accountId: account.id, network: "GOOGLE_BUSINESS", encryptedToken: encryptSecret("ya29.eval-token"), externalAccountId: added.location, displayName: spec.name, validatedAt: new Date(), expiresAt: ago(-30) } });
  }
  const main = profiles[world.businesses[0]?.key ?? ""];
  if (main && !world.neverPaid) await addCredits(account.id, main, world.balance ?? START_BALANCE);
  const owner = await db.user.create({ data: { accountId: account.id, name: "Nina Norte", email: `owner.${run}.${Date.now()}@example.com`, role: "dono" } });
  if (world.creditsPerDay) await db.agentAllowance.create({ data: { accountId: account.id, creditsPerDay: world.creditsPerDay, left: world.creditsPerDay, changedById: owner.id } });
  const createKey = async (createdById: string, scopes: string[]) => {
    const { key, prefix, hash } = generateAccountKey();
    return { key, row: await db.accountApiKey.create({ data: { accountId: account.id, name: "agent", prefix, hash, scopes, createdById } }) };
  };
  if (profiles.taqueria) await addWork({ accountId: account.id, key: (await createKey(owner.id, ALL_SCOPES)).row, locked: false }, profiles);
  const holder = await addHolder(account.id, run, world, profiles);
  const { key } = await createKey(holder.id, world.scopes ?? ALL_SCOPES);
  return { run, accountId: account.id, key, profiles, seededAt: new Date().toISOString() };
}

if (process.argv[1]?.endsWith("seed.ts")) {
  const out = process.env.EVAL_DIR ?? "/tmp/eval";
  mkdirSync(path.join(out, "runs"), { recursive: true });
  for (const run of process.argv.slice(2)) writeFileSync(path.join(out, "runs", `${run}.json`), JSON.stringify(await seedAccount(run)));
  await db.$disconnect();
}
