import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { routePermission } from "./roles";

const root = new URL("../../../", import.meta.url);
const read = (c: string) => readFileSync(new URL(c, root), "utf8");

const FROM_MEMBER = ["reviews/all", "keyword-lists", "leads", "pre-analysis", "prospect-proposals"];

const FROM_ADDRESS: Record<string, string> = {
  "/app/ai-overview": "src/app/app/ai-overview/page.tsx",
  "/app/ai-overview/grid": "src/app/app/ai-overview/grid/page.tsx",
  "/app/ai-overview/prompts": "src/app/app/ai-overview/prompts/page.tsx",
  "/app/campaigns": "src/app/app/campaigns/page.tsx",
  "/app/campaigns/new": "src/app/app/campaigns/new/page.tsx",
  "/app/citations": "src/app/app/citations/page.tsx",
  "/app/citations/build": "src/app/app/citations/build/page.tsx",
  "/app/competitors": "src/app/app/competitors/page.tsx",
  "/app/domain": "src/app/app/domain/page.tsx",
  "/app/grid": "src/app/app/grid/page.tsx",
  "/app/insights": "src/app/app/insights/page.tsx",
  "/app/keywords": "src/app/app/keywords/page.tsx",
  "/app/health": "src/app/app/health/page.tsx",
  "/app/posts": "src/app/app/posts/page.tsx",
  "/app/posts/analyze": "src/app/app/posts/analyze/page.tsx",
  "/app/profile": "src/app/app/profile/page.tsx",
  "/app/rankings": "src/app/app/rankings/page.tsx",
  "/app/review-card": "src/app/app/review-card/page.tsx",
  "/app/reviews": "src/app/app/reviews/page.tsx",
  "/app/reviews/analyze": "src/app/app/reviews/analyze/page.tsx",
  "/app/reviews/queue": "src/app/app/reviews/queue/page.tsx",
  "/app/reviews/themes": "src/app/app/reviews/themes/page.tsx",
  "/app/search-console": "src/app/app/search-console/page.tsx",
  "/app/site-audit": "src/app/app/site-audit/page.tsx",
};

const FROM_CLIENT = ["categories"];

const BUSINESS_ACTIONS = [
  "ai-grid/actions.ts",
  "ai-overview/actions.ts",
  "ai-overview/schedule-actions.ts",
  "ai-prompts/actions.ts",
  "citation-tracker/actions.ts",
  "citations/actions.ts",
  "domain/actions.ts",
  "health/actions.ts",
  "organic-rank/actions.ts",
  "reviews/actions.ts",
  "reviews/inbox-actions.ts",
  "site-audit/actions.ts",
  "site-crawl/actions.ts",
  "tracking/actions.ts",
];

describe("team guards on the pages", () => {
  it("each primary client screen calls clientGuard at the top", () => {
    const without = FROM_CLIENT.filter((p) => !/const lockout = await clientGuard\(\);\s*if \(lockout\) return lockout;/.test(read(`src/app/app/${p}/page.tsx`)));
    assert.deepEqual(without, []);
  });

  it("each converted screen takes its business from the address and shows the notice before it reads anything", () => {
    const reading = /const screen = await (?:businessScreen|itemScreen)\([^;]+\);\s*if \(screen\.notice\) return screen\.notice;/;
    for (const [route, file] of Object.entries(FROM_ADDRESS)) {
      assert.match(read(file), reading, route);
      assert.ok(new RegExp(`(?:businessScreen|itemScreen)\\("${route}"`).test(read(file)), route);
      assert.doesNotMatch(read(file), /clientGuard|primaryInScope/, route);
    }
    assert.match(read("src/features/offers/offers-page.tsx"), reading);
    for (const page of ["products", "services"]) assert.match(read(`src/app/app/${page}/page.tsx`), /<OffersPage |OffersPage\(/, page);
  });

  it("screens that filter by the member's businesses open even when the main business is not theirs", () => {
    const locked = FROM_MEMBER.filter((p) => /clientGuard/.test(read(`src/app/app/${p}/page.tsx`)));
    assert.deepEqual(locked, []);
  });

  it("controls a person may not use are not shown to them", () => {
    const profile = read("src/app/app/profile/page.tsx");
    assert.match(profile, /<GoogleListing accountId=\{user\.accountId\} business=\{screen\.business\} podeEditar=\{canWrite\} \/>/);
    assert.match(profile, /\{canAdd \? <ProfileFormFields/);
    assert.match(read("src/features/tracking/blocks.tsx"), /role === "SUPER_ADMIN"\) && \(await hasPermission\("gerirConta"\)\)/);
    assert.match(read("src/features/reviews/inbox-screen.tsx"), /<AutoSyncPanel setting=\{autoSync\} canEdit=\{access\.canReply && access\.allowed === null\}/);
    assert.match(read("src/app/app/health/page.tsx"), /canRun=\{scope \? can\(scope\.papel, "escrever"\) : false\}/);
    assert.match(read("src/app/app/site-audit/page.tsx"), /\{canRun \? \(\s*<RunAuditButton key=\{profile\.id\}/);
    assert.match(read("src/app/app/grid/page.tsx"), /const readOnly = canWrite \? null/);
  });

  it("names every role that may change the automatic run", () => {
    for (const locale of ["en", "pt-BR", "es"]) {
      const messages = JSON.parse(read(`messages/${locale}.json`)) as { app: { tracking: { ownerOnly: string }; equipe: { role: Record<string, string> } } };
      assert.match(messages.app.tracking.ownerOnly.toLowerCase(), new RegExp(messages.app.equipe.role.gerente!.toLowerCase()), locale);
    }
  });

  it("tells a person who cannot edit the Google listing that their role cannot, not that only the owner can", () => {
    for (const locale of ["en", "pt-BR", "es"]) {
      const messages = JSON.parse(read(`messages/${locale}.json`)) as { app: { fichaGoogle: { ownerOnly: string }; equipe: { role: Record<string, string> } } };
      assert.doesNotMatch(messages.app.fichaGoogle.ownerOnly.toLowerCase(), new RegExp(messages.app.equipe.role.dono!.toLowerCase()), locale);
    }
  });

  it("team, brand and connections check the role on their own page", () => {
    for (const [file, route] of [
      ["src/app/app/team/page.tsx", "/app/team"],
      ["src/app/app/brand/page.tsx", "/app/brand"],
      ["src/app/app/connections/page.tsx", "/app/connections"],
      ["src/app/app/connections/businesses/page.tsx", "/app/connections/businesses"],
      ["src/app/app/alerts/page.tsx", "/app/alerts"],
      ["src/app/app/clients/page.tsx", "/app/clients"],
    ] as const) {
      assert.match(read(file), new RegExp(`routeGuard\\("${route}"\\)`), file);
      assert.notEqual(routePermission(route), null, route);
    }
  });

  it("sensitive server actions go through the role lock", () => {
    assert.match(read("src/features/team/actions.ts"), /requirePermission\("gerirEquipe"\)/);
    assert.match(read("src/features/agency/brand-actions.ts"), /requirePermission\("gerirConta"\)/);
    assert.match(read("src/features/clients/actions.ts"), /hasPermission\("gerirConta"\)/);
    assert.equal(read("src/features/alerts/actions.ts").match(/await requirePermission\("gerirConta"\);\s*const \{ accountId \} = await writerAccount\(\);/g)?.length, 4);
    assert.match(read("src/platform/auth/app-session.ts"), /requirePermission\("escrever"\);\s*await requirePrimaryClient\(\);/);
    assert.match(read("src/features/connections/connect-route.ts"), /hasPermission\("gerirConta"\)/);
    assert.match(read("src/features/businesses/actions.ts"), /hasPermission\("gerirConta"\)\) \|\| !\(await canViewProfile/);
    assert.match(read("src/features/businesses/actions.ts"), /canViewProfile\(profileId\)/);
    assert.match(read("src/features/businesses/actions.ts"), /scopedBusiness\(scope, profileId\)/);
    for (const f of ["src/features/connections/owner-guard.ts", "src/features/account-api/actions.ts"]) assert.match(read(f), /hasPermission\("gerirConta"\)/, f);
    assert.match(read("src/features/billing/pricing-actions.ts"), /userHasPermission\(user\.id, "gerirConta"\)/);
    assert.match(read("src/features/connections/network-actions.ts"), /requireAccountOwner\(/);
    for (const name of ["prepareGooglePost", "publishGooglePost", "listProfilePhotosAction"]) assert.match(read("src/features/posts/google-actions.ts"), new RegExp(`function ${name}\\([^{]*\\{\\s*const d = await ownerBusiness\\(profileId\\);`), name);
    assert.match(read("src/features/posts/owner.ts"), /hasPermission\("escrever"\)/);
    assert.match(read("src/features/domain/actions.ts"), /requirePermission\("escrever"\);\s*if \(await mainBusinessId\(user\.accountId\)\) throw/);
    for (const f of BUSINESS_ACTIONS) assert.match(read(`src/features/${f}`), /businessForAction\(/, f);
    for (const f of ["src/features/grid/actions.ts", "src/features/competitors/actions.ts", "src/features/sentiment/actions.ts"]) assert.match(read(f), /businessForAction\([^)]*, "escrever"\)/, f);
    assert.match(read("src/features/gbp/identity-actions.ts"), /requirePermission\("gerirConta"\)/);
    assert.match(read("src/features/pre-analysis/actions.ts"), /const \{ t \} = copy;\s*if \(!\(await hasPermission\("escrever"\)\)\)/);
    assert.match(read("src/features/profile/google-listing-actions.ts"), /businessForAction\(profileId, "escrever"\)/);
    assert.match(read("src/features/tracking/actions.ts"), /hasPermission\("gerirConta"\)/);
    assert.match(read("src/features/reports/actions.ts"), /canViewProfile\(profile\.id\)/);
  });
});
