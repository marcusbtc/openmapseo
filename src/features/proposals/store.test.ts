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

describe("proposals", () => {
  it("builds one from a stored pre-analysis and one from a profile, shares both and turns a link off", async () => {
    const ctx = await account();
    const snapshotId = await store.savePreAnalysisSnapshot(ctx.accountId, "ChIJ-example-ouro", "rapida", PRE);
    const fromPre = await store.createProposal(ctx.accountId, { preAnalysisId: snapshotId, language: "pt-BR", offer: { planName: "Plano Local", price: "R$ 890", includes: "Posts\nRespostas" } });
    assert.ok(fromPre.ok);
    assert.equal(fromPre.proposal.prospectName, "Pão de Ouro");
    assert.equal(fromPre.proposal.source, "pre_analysis");
    assert.match(fromPre.proposal.pdfPath ?? "", /^\/proposal\/[\w-]{20,}\/pdf$/);

    const fromProfile = await store.createProposal(ctx.accountId, { profileId: ctx.profileId, prospectName: "Largo Bakery", language: "en", offer: {} });
    assert.ok(fromProfile.ok);
    const shared = await store.proposalByToken(fromProfile.proposal.pagePath!.split("/")[2]!);
    assert.ok(shared);
    assert.deepEqual(shared.findings.competitors.map((c) => c.name), ["Pão Bom", "Casa do Pão"]);
    assert.equal(shared.findings.reviews?.rating, 4.3);

    const token = fromPre.proposal.pagePath!.split("/")[2]!;
    const revoked = await store.revokeProposalLink(ctx.accountId, fromPre.proposal.id);
    assert.equal(revoked?.pagePath, null);
    assert.ok(revoked?.revokedAt);
    assert.equal(await store.proposalByToken(token), null);
    assert.ok(await store.ownProposal(ctx.accountId, fromPre.proposal.id));
    assert.deepEqual((await store.listProposals(ctx.accountId)).map((p) => p.prospectName), ["Largo Bakery", "Pão de Ouro"]);

    const other = await account();
    assert.equal(await store.ownProposal(other.accountId, fromPre.proposal.id), null);
    assert.equal(await store.revokeProposalLink(other.accountId, fromProfile.proposal.id), null);
    assert.deepEqual(await store.createProposal(other.accountId, { preAnalysisId: snapshotId, language: "en", offer: {} }), { ok: false, code: "no_pre_analysis" });
    assert.deepEqual(await store.createProposal(ctx.accountId, { profileId: ctx.profileId, language: "en", offer: { price: "x".repeat(50) } }), { ok: false, code: "offer_price" });
  });

  it("creates, lists and revokes through the account API with absolute links", async () => {
    const ctx = await account();
    const made = await call(ctx, "create_proposal", { profile_id: ctx.profileId, language: "es", plan_name: "Plan local", price: "$ 490", includes: ["Publicaciones"], idempotency_key: "proposal-001" });
    assert.match(String(made.pdfUrl), /^https:\/\/maps\.example\/proposal\/[\w-]+\/pdf$/);
    assert.equal(made.shared, true);
    const listed = (await call(ctx, "list_proposals")).proposals as Json[];
    assert.deepEqual(listed.map((p) => p.id), [made.id]);
    const off = await call(ctx, "revoke_proposal_link", { id: made.id });
    assert.equal(off.shared, false);
    assert.equal(off.pageUrl, null);
    assert.equal(await failure(call(ctx, "revoke_proposal_link", { id: "missing" })), "404 not_found");
    assert.equal(await failure(call(ctx, "create_proposal", { pre_analysis_id: "missing", idempotency_key: "proposal-002" })), "404 not_found");
  });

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
