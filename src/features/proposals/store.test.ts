import assert from "node:assert/strict";
import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { after, describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const requestStub = new URL("../account-api/request-stub.ts", import.meta.url).href;

registerHooks({
  resolve: (specifier, context, nextResolve) => {
    if (specifier === "next/headers") return nextResolve(requestStub, context);
    return nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context);
  },
});

const root = fileURLToPath(new URL("../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "proposals-"));
process.env.DATABASE_URL = `file:${path.join(directory, "proposals.db")}`;
process.env.APP_URL = "https://maps.example";
for (const name of ["BILLING", "CREDIT_DISCOUNT_PERCENT", "CREDIT_DISCOUNT_UNTIL"]) delete process.env[name];
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, env: process.env, stdio: "ignore" });
process.chdir(directory);

const { db } = await import("@/platform/db/db");
const store = await import("./store");
const { findingsFromPreAnalysis, snapshotFromPreAnalysis } = await import("./model");
const { actionByName } = await import("@/features/account-api/tools");
const { runAccountAction } = await import("@/features/account-api/run");
const { AccountApiError } = await import("@/features/account-api/failures");

type Json = Record<string, unknown>;

after(async () => {
  await db.$disconnect();
  process.chdir(root);
  rmSync(directory, { recursive: true, force: true });
});

const PRE = {
  ficha: {
    nome: "Pão de Ouro",
    endereco: "Rua B, 20, Centro, Campinas - SP",
    telefone: null,
    site: null,
    categoria: "Bakery",
    reivindicado: false,
    descricao: null,
    servicos: [],
    atributos: [],
    horario: null,
    faqNoSite: false,
    nota: 3.9,
    totalAvaliacoes: 12,
    totalFotos: 0,
  },
  posts: null,
  avaliacoes: null,
  concorrentes: [{ posicao: 1, nome: "Pão Bom", categoria: "Bakery", nota: 4.7 }],
};

let serial = 0;

async function account() {
  serial += 1;
  const created = await db.account.create({ data: { name: `Agency ${serial}` } });
  await db.agencyBrand.create({ data: { accountId: created.id, name: "Agência Sol", color: "#FFD400" } }).catch(() => undefined);
  const profile = await db.googleProfile.create({ data: { accountId: created.id, name: "Padaria do Largo", city: "Campinas", category: "Bakery", source: "manual", favorite: true, ratingHundredths: 430, reviewCount: 128 } });
  await db.competitorReading.create({
    data: {
      accountId: created.id,
      profileId: profile.id,
      reference: `c-${serial}`,
      term: "padaria",
      city: "Campinas",
      dataJson: JSON.stringify({
        version: 1,
        term: "padaria",
        city: "Campinas",
        source: "dataforseo",
        searched: 20,
        you: { name: "Padaria do Largo", rank: 4, rating: 4.3, reviewCount: 128, hasSite: true, latitude: null, longitude: null },
        competitors: [
          { placeId: "p1", name: "Pão Bom", address: null, category: "Bakery", rating: 4.7, reviewCount: 640, site: null, phone: null, mapsLink: null, latitude: null, longitude: null, rank: 1 },
          { placeId: "p2", name: "Casa do Pão", address: null, category: "Bakery", rating: 4.1, reviewCount: 90, site: null, phone: null, mapsLink: null, latitude: null, longitude: null, rank: 2 },
        ],
      }),
    },
  });
  const owner = await db.user.create({ data: { accountId: created.id, name: "Ana", email: `ana-${serial}@example.com`, passwordHash: "x", role: "dono", emailNotifications: false } });
  const key = await db.accountApiKey.create({ data: { accountId: created.id, name: "key", prefix: "omk_test", hash: `hash-${serial}`, scopes: ["read", "write", "run"], createdById: owner.id } });
  return { accountId: created.id, profileId: profile.id, key };
}

async function call(ctx: Awaited<ReturnType<typeof account>>, name: string, args: Json = {}) {
  const action = actionByName(name);
  assert.ok(action, name);
  const data = await runAccountAction({ accountId: ctx.accountId, key: ctx.key, locked: false }, action, args);
  const parsed = action.output.safeParse(data);
  assert.ok(parsed.success, `${name} output: ${parsed.success ? "" : JSON.stringify(parsed.error.issues[0])}`);
  return data as Json;
}

async function failure(run: Promise<unknown>): Promise<string> {
  try {
    await run;
  } catch (e) {
    if (e instanceof AccountApiError) return `${e.status} ${e.code}`;
    throw e;
  }
  return "ok";
}

describe("proposals sent before the feature was removed", () => {
  it("still open from their link, and a link that was turned off stays closed", async () => {
    const ctx = await account();
    const snapshotId = await store.savePreAnalysisSnapshot(ctx.accountId, "ChIJ-example-ouro", "rapida", PRE);
    const findings = findingsFromPreAnalysis(snapshotFromPreAnalysis(PRE), "ChIJ-example-ouro", new Date("2026-12-15T10:00:00Z"));
    const sent = { accountId: ctx.accountId, preAnalysisId: snapshotId, prospectName: "Pão de Ouro", language: "pt-BR", findingsJson: JSON.stringify(findings), offerJson: JSON.stringify({ planName: "Plano Local", price: "R$ 890" }), brandJson: "{}" };
    const token = "t".repeat(32);
    await db.proposal.create({ data: { ...sent, shareToken: token } });
    await db.proposal.create({ data: { ...sent, shareToken: null, revokedAt: new Date() } });
    const shared = await store.proposalByToken(token);
    assert.equal(shared?.row.prospectName, "Pão de Ouro");
    assert.equal(shared?.offer.price, "R$ 890");
    assert.equal(shared?.language, "pt-BR");
    assert.equal(await store.proposalByToken("u".repeat(32)), null);
    assert.equal(await store.proposalByToken(""), null);
  });
});

describe("the review goal over the account API", () => {
  it("calculates the review goal from the stored rating and compares with stored competitors", async () => {
    const ctx = await account();
    const goal = await call(ctx, "calculate_review_goal", { profile_id: ctx.profileId, target_rating: 4.7 });
    assert.equal(goal.rating, 4.3);
    assert.equal(goal.reviewCount, 128);
    assert.equal(goal.fiveStarReviewsNeeded, 171);
    assert.deepEqual(goal.competitors, [
      { name: "Pão Bom", rating: 4.7, reviewCount: 640, fiveStarReviewsToMatchRating: 171, reviewsToPassCount: 513 },
      { name: "Casa do Pão", rating: 4.1, reviewCount: 90, fiveStarReviewsToMatchRating: 0, reviewsToPassCount: 0 },
    ]);
    const typed = await call(ctx, "calculate_review_goal", { rating: 4.9, review_count: 20, target_rating: 5 });
    assert.equal(typed.reachable, false);
    assert.equal(typed.fiveStarReviewsNeeded, null);
    assert.equal(await failure(call(ctx, "calculate_review_goal", { rating: 0.5, review_count: 20 })), "400 invalid_params");
  });
});
