import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { registerHooks } from "node:module";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

registerHooks({
  resolve: (specifier, context, nextResolve) =>
    nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context),
});

const { ACCOUNT_ACTIONS } = await import("./tools");
const { APP_ONLY_SERVER_ACTIONS, APP_ONLY_LIMIT, SERVER_ACTION_TOOLS } = await import("./coverage");
const { routePermission } = await import("@/platform/auth/roles");

const SRC = fileURLToPath(new URL("../../", import.meta.url));
const USE_SERVER = /^\s*["']use server["'];?\s*$/m;
const OWNER_ONLY = /\b(?:requirePermission|hasPermission)\("gerirEquipe"\)/;

function sourceFiles(directory: string): string[] {
  return readdirSync(directory).flatMap((name) => {
    const full = path.join(directory, name);
    if (statSync(full).isDirectory()) return sourceFiles(full);
    return /\.(ts|tsx)$/.test(name) && !/\.test\.tsx?$/.test(name) ? [full] : [];
  });
}

function serverActions(allowed: RegExp = USE_SERVER): string[] {
  return sourceFiles(SRC)
    .filter((file) => [USE_SERVER, allowed].every((rule) => rule.test(readFileSync(file, "utf8"))))
    .flatMap((file) => {
      const text = readFileSync(file, "utf8");
      const modulePath = path.relative(SRC, file).replace(/\\/g, "/").replace(/\.tsx?$/, "");
      const names = [...text.matchAll(/^export (?:async )?function (\w+)/gm), ...text.matchAll(/^export const (\w+)\s*=/gm)].map((match) => match[1]!);
      return names.map((name) => `${modulePath}#${name}`);
    })
    .sort();
}

describe("account API coverage of server actions", () => {
  const actions = serverActions();
  const tools = new Set(ACCOUNT_ACTIONS.map((action) => action.name));

  it("finds the server actions of the app", () => {
    assert.ok(actions.length > 100, `only ${actions.length} server actions found`);
  });

  it("every exported server action has an account API tool, or a reviewed reason to stay in the app", () => {
    const missing = actions.filter((name) => !(name in SERVER_ACTION_TOOLS) && !(name in APP_ONLY_SERVER_ACTIONS));
    assert.deepEqual(missing, [], `Add an account API tool for each of these and map it in coverage.ts, or list it in APP_ONLY_SERVER_ACTIONS with the reason: ${missing.join(", ")}`);
  });

  it("no server action is both mapped to a tool and kept in the app", () => {
    const both = Object.keys(SERVER_ACTION_TOOLS).filter((name) => name in APP_ONLY_SERVER_ACTIONS);
    assert.deepEqual(both, []);
  });

  it("every mapped tool exists", () => {
    const unknown = Object.entries(SERVER_ACTION_TOOLS).flatMap(([action, names]) => names.filter((name) => !tools.has(name)).map((name) => `${action} -> ${name}`));
    assert.deepEqual(unknown, []);
    for (const [action, names] of Object.entries(SERVER_ACTION_TOOLS)) assert.ok(names.length > 0, action);
  });

  it("a tool asks for an owner when its server action or its screen does", () => {
    const byServerAction = serverActions(OWNER_ONLY).flatMap((name) => SERVER_ACTION_TOOLS[name] ?? []);
    const byScreen = ACCOUNT_ACTIONS.filter((action) => routePermission(`/app${action.path}`) === "gerirEquipe").map((action) => action.name);
    assert.ok(byServerAction.length > 0 && byScreen.length > 0);
    const ownerTools = new Set([...byServerAction, ...byScreen]);
    const open = ACCOUNT_ACTIONS.filter((action) => ownerTools.has(action.name) && action.permission !== "gerirEquipe").map((action) => action.name);
    assert.deepEqual(open, [], `Declare permission: "gerirEquipe" in each of these: ${open.join(", ")}`);
  });

  it("no entry names a server action that no longer exists", () => {
    const present = new Set(actions);
    const stale = [...Object.keys(SERVER_ACTION_TOOLS), ...Object.keys(APP_ONLY_SERVER_ACTIONS)].filter((name) => !present.has(name));
    assert.deepEqual(stale, []);
  });

  it("the app-only list stays short and says why", () => {
    const entries = Object.entries(APP_ONLY_SERVER_ACTIONS);
    assert.ok(entries.length <= APP_ONLY_LIMIT, `${entries.length} app-only server actions; the limit is ${APP_ONLY_LIMIT}`);
    for (const [name, reason] of entries) assert.ok(reason.length >= 30 && reason.endsWith("."), `${name} needs a full-sentence reason`);
  });
});
