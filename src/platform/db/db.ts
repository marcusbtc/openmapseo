import "server-only";

import { PrismaBetterSqlite3 } from "@prisma/adapter-better-sqlite3";
import { PrismaPg } from "@prisma/adapter-pg";

import { PrismaClient } from "@/generated/prisma/client";
import { databaseUrl } from "@/platform/db/database-url.mjs";

function create() {
  const url = databaseUrl();
  if (url.startsWith("file:")) {
    return new PrismaClient({ adapter: new PrismaBetterSqlite3({ url }) });
  }
  return new PrismaClient({ adapter: new PrismaPg({ connectionString: url }) });
}

const global = globalThis as unknown as { __db?: PrismaClient };
export const db = global.__db ?? create();
if (process.env.NODE_ENV !== "production") global.__db = db;

export const isSqlite = () => databaseUrl().startsWith("file:");
