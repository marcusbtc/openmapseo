import "@/features/businesses/action-test/setup";

import { registerHooks } from "node:module";

const intl = new URL("./intl-stub.ts", import.meta.url).href;

registerHooks({
  resolve: (specifier, context, nextResolve) => nextResolve(specifier === "next-intl/server" ? intl : specifier, context),
  load: (url, context, nextLoad) => (url.split("?")[0]!.endsWith(".css") ? { format: "module", source: "export default {};", shortCircuit: true } : nextLoad(url, context)),
});

const { PrismaBetterSqlite3 } = await import("@prisma/adapter-better-sqlite3");
const { PrismaClient } = await import("@/generated/prisma/client");
const { recordReads } = await import("./reads");

const client = new PrismaClient({ adapter: new PrismaBetterSqlite3({ url: process.env.DATABASE_URL! }) });
(globalThis as unknown as { __db?: unknown }).__db = recordReads(client);
