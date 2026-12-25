import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

import { fillOwnRating, ownRating } from "./own-rating";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "own-rating-"));
process.env.DATABASE_URL = `file:${path.join(directory, "rating.db")}`;
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const { readCompetitorsState } = await import("@/features/competitors/store");
const { buildReading } = await import("@/features/competitors/model");
const { buildReport } = await import("@/features/reports/monthly/monthly-store");
const { readData } = await import("@/features/reports/report-data");

after(async () => {
  await db.$disconnect();
  rmSync(directory, { recursive: true, force: true });
});

const STORED_AT = new Date("2026-12-01T12:00:00Z");
const READ_AT = new Date("2026-12-16T23:46:00Z");

const HEALTH_PROFILE = {
  placeId: "ChIJfetalcenter0001",
  name: "Fetal Clinic",
  claimed: true,
  primaryCategory: "Medical clinic",
  additionalCategories: [],
  description: "Fetal ultrasound.",
  phone: "+55 62 3224-5276",
  site: "fetal.example",
  daysWithHours: 6,
  fullAddress: true,
  photoCount: 20,
  hasCover: true,
  googleRating: 4.2,
  reviewCount: 66,
  attributes: [],
  services: [],
};

describe("own rating: which rating and review count to show", () => {
  it("uses the profile health reading when the stored profile has no rating", () => {
    assert.deepEqual(ownRating({ ratingHundredths: null, reviewCount: null, updatedAt: STORED_AT }, { readAt: READ_AT, googleRating: 4.2, reviewCount: 66 }), { rating: 4.2, reviewCount: 66 });
  });

  it("prefers the newer of the stored profile and the latest reading", () => {
    const stored = { ratingHundredths: 460, reviewCount: 128, updatedAt: STORED_AT };
    assert.deepEqual(ownRating(stored, { readAt: READ_AT, googleRating: 4.7, reviewCount: 130 }), { rating: 4.7, reviewCount: 130 });
    assert.deepEqual(ownRating(stored, { readAt: new Date("2026-11-01T00:00:00Z"), googleRating: 4.1, reviewCount: 90 }), { rating: 4.6, reviewCount: 128 });
    assert.deepEqual(ownRating(stored, null), { rating: 4.6, reviewCount: 128 });
  });

  it("stays empty only when nothing is known", () => {
    assert.deepEqual(ownRating({ ratingHundredths: null, reviewCount: null, updatedAt: STORED_AT }, { readAt: READ_AT, googleRating: null, reviewCount: 0 }), { rating: null, reviewCount: null });
  });

  it("fills only what a competitor reading left empty", () => {
    assert.deepEqual(fillOwnRating({ rating: null, reviewCount: null, rank: 3 }, { rating: 4.2, reviewCount: 66 }), { rating: 4.2, reviewCount: 66, rank: 3 });
    assert.deepEqual(fillOwnRating({ rating: 4.5, reviewCount: 70 }, { rating: 4.2, reviewCount: 66 }), { rating: 4.5, reviewCount: 70 });
  });
});

describe("own rating: competitors and the client report read the known rating", async () => {
  const account = await db.account.create({ data: { name: "Fetal clinic account" } });
  const profile = await db.googleProfile.create({
    data: { accountId: account.id, name: "Fetal Clinic", city: "Goiania", category: "Medical clinic", placeId: "ChIJfetalcenter0001", source: "google_empresa", favorite: true },
  });
  await db.healthReading.create({
    data: { accountId: account.id, profileId: profile.id, reference: "health-1", score: 92, missing: 1, partial: 0, profileJson: JSON.stringify(HEALTH_PROFILE), readAt: READ_AT },
  });

  it("shows 4.2 and 66 reviews in a competitor reading that was saved without them", async () => {
    const saved = buildReading({
      profile: { nome: profile.name, placeId: profile.placeId, linkMaps: null, nota: null, totalAvaliacoes: null, site: null },
      term: "fetal ultrasound",
      city: "Goiania",
      source: "dataforseo",
      places: [],
    });
    assert.equal(saved.you.rating, null);
    await db.competitorReading.create({
      data: { accountId: account.id, profileId: profile.id, reference: "competitors-1", term: "fetal ultrasound", city: "Goiania", dataJson: JSON.stringify(saved), readAt: new Date("2026-12-16T23:52:00Z") },
    });
    const state = await readCompetitorsState(account.id, profile.id);
    assert.equal(state.target?.nota, 4.2);
    assert.equal(state.target?.totalAvaliacoes, 66);
    assert.equal(state.latest?.reading.you.rating, 4.2);
    assert.equal(state.latest?.reading.you.reviewCount, 66);
  });

  it("shows 4.2 and 66 reviews on the Locations row and in its CSV", async () => {
    const { readAccountLocations } = await import("@/features/agency/locations-store");
    const { locationsCsv } = await import("@/features/agency/locations");
    const rows = await readAccountLocations(account.id, false, {});
    const row = rows.find((r) => r.id === profile.id);
    assert.equal(row?.nota, 4.2);
    assert.equal(row?.avaliacoes, 66);
    const line = locationsCsv(rows, ["name"]).trim().split("\n")[1] ?? "";
    assert.match(line, /,4\.2,66,/);
  });

  it("shows 4.2 and 66 reviews on the Home business list", async () => {
    const { readAccountHome } = await import("@/features/home/data");
    const home = await readAccountHome(account.id, {});
    const row = home.profiles.find((p) => p.id === profile.id);
    assert.equal(row?.rating, 4.2);
    assert.equal(row?.reviewCount, 66);
  });

  it("keeps a report built before the reading as built, and puts 4.2 and 66 reviews in a rebuilt one", async () => {
    const { reportByToken } = await import("@/features/reports/shared-report/load-shared");
    const early = await buildReport({ accountId: account.id, perfilId: profile.id, periodo: "2026-12", language: "en", agora: new Date("2026-12-10T12:00:00Z") });
    assert.ok(early);
    assert.equal((await reportByToken(early.token))?.dados.reviews, null);
    const report = await buildReport({ accountId: account.id, perfilId: profile.id, periodo: "2026-12", language: "en", agora: new Date("2026-12-16T23:53:00Z") });
    assert.ok(report);
    assert.equal(report.token, early.token);
    const data = readData(report.dataJson);
    assert.equal(data?.reviews?.rating, 4.2);
    assert.equal(data?.reviews?.total, 66);
    assert.equal((await reportByToken(report.token))?.dados.reviews?.rating, 4.2);
  });
});
