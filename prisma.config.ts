import { defineConfig } from "prisma/config";

import { databaseUrl } from "./src/platform/db/database-url.mjs";

try { process.loadEnvFile(); } catch {}

export default defineConfig({
  schema: "prisma/schema.prisma",
  datasource: { url: databaseUrl() },
});
