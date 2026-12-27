import "@/features/businesses/action-test/setup";

import { registerHooks } from "node:module";

const intl = new URL("./intl-stub.ts", import.meta.url).href;
const given = new URL("./given.ts", import.meta.url).href;
const APP_ROUTER_DYNAMIC = "next/dist/shared/lib/app-dynamic.js";

function resolved(specifier: string, parent = ""): string {
  if (specifier === "next-intl/server") return intl;
  if (specifier === "next/dynamic") return APP_ROUTER_DYNAMIC;
  return specifier === "react/jsx-runtime" && parent.split("?")[0] !== given ? given : specifier;
}

registerHooks({
  resolve: (specifier, context, nextResolve) => nextResolve(resolved(specifier, context.parentURL), context),
  load: (url, context, nextLoad) => (url.split("?")[0]!.endsWith(".css") ? { format: "module", source: "export default {};", shortCircuit: true } : nextLoad(url, context)),
});

const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
const { PrismaClient } = await import("@/generated/prisma/client");
const { recordReads } = await import("./reads");

const client = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: process.env.DATABASE_URL! }) });
(globalThis as unknown as { __db?: unknown }).__db = recordReads(client);
