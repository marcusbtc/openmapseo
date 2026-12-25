import assert from "node:assert/strict";
import { readFileSync, readdirSync } from "node:fs";
import path from "node:path";
import { describe, it } from "node:test";

const src = path.resolve(import.meta.dirname, "../..");

const GUARD_HOMES: Record<string, string> = {
  requireUser: "platform/auth/session.ts",
  auth: "platform/auth/auth.ts",
  getAppSession: "platform/auth/app-session.ts",
  writerAccount: "platform/auth/app-session.ts",
  context: "platform/app-context.ts",
  currentScope: "features/team/scope.ts",
  profilesFilter: "features/team/scope.ts",
  hasPermission: "features/team/scope.ts",
  canViewProfile: "features/team/scope.ts",
  requirePermission: "features/team/scope.ts",
  businessForAction: "features/businesses/scoped-business.ts",
  userIsAdmin: "features/admin/admin-access.ts",
  blockUnlessAdmin: "features/admin/admin-access.ts",
  requireAccountOwner: "features/connections/owner-guard.ts",
  sessionOwner: "features/connections/connect-route.ts",
  refusalOf: "features/hosted/sign-in-route.ts",
  googleOwner: "features/posts/owner.ts",
  businessToWriteFor: "features/posts/owner.ts",
};

const ROOT_GUARD = "sessionUser";
const GUARDS = [ROOT_GUARD, ...Object.keys(GUARD_HOMES)];

const OPEN_WHILE_LOCKED = [
  "features/access/actions.ts",
  "features/account-api/activate-actions.ts",
  "features/account/actions.ts",
  "features/billing/pricing-actions.ts",
  "features/mcp-auth/consent-actions.ts",
  "features/reports/shared-report/unlock-action.ts",
];

const MAY_READ_ANY_ACCOUNT = [
  "app/activate/account/page.tsx",
  "app/activate/page.tsx",
  "features/access/landing.ts",
  "features/account-api/activate-actions.ts",
  "features/account/actions.ts",
  "features/billing/pricing-actions.ts",
  "features/businesses/action-test/session-stub.ts",
  "features/mcp-auth/person.ts",
  "platform/auth/session.ts",
];

type Chunk = { name: string; exportedFunction: boolean; body: string };

function sourceFiles(directory: string): string[] {
  return readdirSync(path.join(src, directory), { recursive: true, encoding: "utf8" })
    .map((file) => path.posix.join(directory, file.split(path.sep).join("/")))
    .filter((file) => /\.tsx?$/.test(file) && !/\.test\.tsx?$/.test(file) && !file.startsWith("generated/"));
}

function read(file: string): string {
  return readFileSync(path.join(src, file), "utf8");
}

function calls(body: string, names: Iterable<string>): boolean {
  return [...names].some((name) => new RegExp(`\\b${name}\\(`).test(body));
}

function topLevel(source: string): Chunk[] {
  const lines = source.split("\n");
  const starts = lines.flatMap((line, index) => {
    const declared = /^(export\s+(?:default\s+)?)?(?:async\s+)?function\s+(\w+)/.exec(line) ?? /^(export\s+)?const\s+(\w+)\s*=/.exec(line);
    return declared ? [{ index, name: declared[2]!, exportedFunction: Boolean(declared[1]) && line.includes("function") }] : [];
  });
  return starts.map((start, position) => ({
    name: start.name,
    exportedFunction: start.exportedFunction,
    body: lines
      .slice(start.index, starts[position + 1]?.index ?? lines.length)
      .join("\n")
      .replace(new RegExp(`\\b${start.name}\\(`), ""),
  }));
}

function guardedNames(source: string): Set<string> {
  const chunks = topLevel(source);
  const guarded = new Set(chunks.filter((chunk) => calls(chunk.body, GUARDS)).map((chunk) => chunk.name));
  for (let grew = true; grew; ) {
    grew = false;
    for (const chunk of chunks) {
      if (guarded.has(chunk.name) || !calls(chunk.body, guarded)) continue;
      guarded.add(chunk.name);
      grew = true;
    }
  }
  return guarded;
}

function unguardedExports(file: string): string[] {
  const source = read(file);
  const guarded = guardedNames(source);
  return topLevel(source).filter((chunk) => chunk.exportedFunction && !guarded.has(chunk.name)).map((chunk) => chunk.name);
}

const everyFile = sourceFiles(".").map((file) => file.replace(/^\.\//, ""));

describe("the paywall guard sits where every signed-in read passes", () => {
  it("locks inside sessionUser, and session.ts is the only reader of the Better Auth session", () => {
    const session = read("platform/auth/session.ts");
    const guard = topLevel(session).find((chunk) => chunk.name === ROOT_GUARD);
    assert.ok(guard, "sessionUser");
    assert.match(guard.body, /accountLocked\(user\.accountId\)\)\) redirect\(PAYWALL_PATH\)/);
    assert.deepEqual(everyFile.filter((file) => /\.getSession\(/.test(read(file))), ["platform/auth/session.ts"]);
    assert.deepEqual(everyFile.filter((file) => read(file).includes("app_sessao")), ["features/access/cookies.ts"]);
  });

  it("every other way to learn who is signed in goes through sessionUser", () => {
    for (const [name, home] of Object.entries(GUARD_HOMES)) assert.ok(guardedNames(read(home)).has(name), `${name} in ${home}`);
  });

  it("only the screens a locked account may use read the user without the lock", () => {
    assert.deepEqual(everyFile.filter((file) => /\bsignedInUser\b/.test(read(file))).sort(), MAY_READ_ANY_ACCOUNT);
  });

  it("every server action checks the lock, except sign-in, the account settings, the checkout, the report password form, the agent consent and the activation key", () => {
    const actionFiles = everyFile.filter((file) => read(file).startsWith('"use server"'));
    assert.ok(actionFiles.length > 20);
    const open = actionFiles.filter((file) => unguardedExports(file).length > 0).sort();
    assert.deepEqual(open, OPEN_WHILE_LOCKED);
  });

  it("every route handler under /app and /api/app checks the lock", () => {
    const handlers = [...sourceFiles("app/app"), ...sourceFiles("app/api/app")].filter((file) => file.endsWith("/route.ts"));
    assert.ok(handlers.length >= 4);
    for (const file of handlers) assert.deepEqual(unguardedExports(file), [], file);
  });

  it("every /app page renders under the guarded layout and the first-run steps check the lock themselves", () => {
    assert.ok(guardedNames(read("app/app/layout.tsx")).has("Layout"));
    assert.deepEqual(unguardedExports("app/setup/[step]/page.tsx").filter((name) => name !== "generateMetadata"), []);
    const nestedLayouts = sourceFiles("app/app").filter((file) => file.endsWith("/layout.tsx") && file !== "app/app/layout.tsx");
    assert.deepEqual(nestedLayouts, []);
  });
});
