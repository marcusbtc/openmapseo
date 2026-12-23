import { execFileSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { registerHooks } from "node:module";
import { tmpdir } from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

const stubs: Record<string, string> = {
  "next/cache": new URL("./cache-stub.ts", import.meta.url).href,
  "@/platform/auth/session": new URL("./session-stub.ts", import.meta.url).href,
  "next/headers": new URL("../../account-api/request-stub.ts", import.meta.url).href,
};

registerHooks({
  resolve: (specifier, context, nextResolve) => {
    const stub = stubs[specifier];
    if (stub) return nextResolve(stub, context);
    return nextResolve(specifier, specifier === "server-only" ? { ...context, conditions: [...context.conditions, "react-server"] } : context);
  },
});

const root = fileURLToPath(new URL("../../../../", import.meta.url));
const directory = mkdtempSync(path.join(tmpdir(), "page-business-"));
process.env.DATABASE_URL = `file:${path.join(directory, "app.db")}`;
delete process.env.DATAFORSEO_LOGIN;
delete process.env.DATAFORSEO_PASSWORD;
delete process.env.STRIPE_SECRET_KEY;
delete process.env.OPENMAPSEO_ADMINS;
delete process.env.ANTHROPIC_API_KEY;
globalThis.fetch = () => Promise.reject(new Error("The network is off in tests."));
execFileSync(path.join(root, "node_modules/.bin/prisma"), ["db", "push"], { cwd: root, stdio: "ignore" });

export function removeTestDatabase(): void {
  rmSync(directory, { recursive: true, force: true });
}
