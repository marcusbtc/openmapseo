import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { describe, it } from "node:test";

import { routePermission } from "./roles";

const root = new URL("../../../", import.meta.url);
const read = (c: string) => readFileSync(new URL(c, root), "utf8");

const FROM_MEMBER = ["reviews/all", "reviews/queue", "keyword-lists", "leads", "pre-analysis", "prospect-proposals"];

const FROM_CLIENT = [
  "profile",
  "insights",
  "reviews",
  "reviews/analyze",
  "review-card",
  "posts",
  "posts/analyze",
  "categories",
  "products",
  "services",
  "grid",
  "health",
  "keywords",
  "site-audit",
  "search-console",
  "ai-overview",
  "rankings",
  "competitors",
  "citations",
  "domain",
];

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
  "site-audit/actions.ts",
  "tracking/actions.ts",
];

describe("team guards on the pages", () => {
  it("each primary client screen calls clientGuard at the top", () => {
    const without = FROM_CLIENT.filter((p) => !/const lockout = await clientGuard\(\);\s*if \(lockout\) return lockout;/.test(read(`src/app/app/${p}/page.tsx`)));
    assert.deepEqual(without, []);
  });

  it("screens that filter by the member's businesses open even when the main business is not theirs", () => {
    const locked = FROM_MEMBER.filter((p) => /clientGuard/.test(read(`src/app/app/${p}/page.tsx`)));
    assert.deepEqual(locked, []);
  });

  it("controls a person may not use are not shown to them", () => {
    const profile = read("src/app/app/profile/page.tsx");
    assert.match(profile, /<GoogleListing accountId=\{user\.accountId\} business=\{onScreen\} podeEditar=\{canWrite\} \/>/);
    assert.match(profile, /\{canAdd \? <ProfileFormFields/);
    assert.match(read("src/features/tracking/blocks.tsx"), /role === "SUPER_ADMIN"\) && \(await hasPermission\("gerirConta"\)\)/);
    assert.match(read("src/features/reviews/inbox-screen.tsx"), /<AutoSyncPanel setting=\{autoSync\} canEdit=\{access\.canReply && access\.allowed === null\}/);
    for (const f of ["src/app/app/health/page.tsx", "src/app/app/citations/page.tsx"]) assert.match(read(f), /podeEditar=\{[^}]*can\(scope\.papel, "escrever"\)\}/, f);
    assert.match(read("src/app/app/site-audit/page.tsx"), /\{canRun \? \(\s*<RunAuditButton/);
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
    assert.match(read("src/features/reviews/actions.ts"), /requirePrimaryClient\(\)/);
    assert.match(read("src/features/posts/google-actions.ts"), /primaryInScope\(\)/);
    assert.match(read("src/features/domain/actions.ts"), /requirePrimaryClient\(\)/);
    for (const f of BUSINESS_ACTIONS) assert.match(read(`src/features/${f}`), /businessForAction\(/, f);
    for (const f of ["src/features/grid/actions.ts", "src/features/competitors/actions.ts", "src/features/sentiment/actions.ts"]) assert.match(read(f), /businessForAction\([^)]*, "escrever"\)/, f);
    assert.match(read("src/features/gbp/identity-actions.ts"), /requirePermission\("gerirConta"\)/);
    assert.match(read("src/features/pre-analysis/actions.ts"), /const \{ t \} = copy;\s*if \(!\(await hasPermission\("escrever"\)\)\)/);
    assert.match(read("src/features/profile/google-listing-actions.ts"), /businessForAction\(profileId, "escrever"\)/);
    assert.match(read("src/features/tracking/actions.ts"), /hasPermission\("gerirConta"\)/);
    assert.match(read("src/features/reports/actions.ts"), /canViewProfile\(profile\.id\)/);
  });
});
