#!/usr/bin/env node
import { execSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";

import { databaseUrl, providerOf, schemaProvider } from "../src/platform/db/database-url.mjs";
import { migrateStoredJson, STORED_JSON_SIGNATURE } from "./stored-json.mjs";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
process.chdir(root);
try { process.loadEnvFile(); } catch {}

const url = databaseUrl();
process.env.DATABASE_URL = url;

const provider = providerOf(url);
if (!provider) {
  console.error(`\nUnrecognized DATABASE_URL: use "file:./dados/app.db" or "postgresql://..." (Postgres/Supabase).\n`);
  process.exit(1);
}
if (provider === "sqlite" && process.env.VERCEL) {
  console.error("\nVercel wipes the disk on every deploy: use Postgres (Supabase, Neon). Set DATABASE_URL=postgresql://... in the project.\n");
  process.exit(1);
}
if (provider === "sqlite") mkdirSync(path.join(root, "dados"), { recursive: true });

const hasFlag = (flag) => process.argv.includes(flag);
const base = readFileSync("prisma/schema.base.prisma", "utf8");
let schema = base.replace(`provider = "__PROVIDER__"`, `provider = "${provider}"`);
if (provider === "sqlite") schema = schema.replace(/ @db\.\w+(\(\d+\))?/g, "");
const previousSchema = existsSync("prisma/schema.prisma") ? readFileSync("prisma/schema.prisma", "utf8") : "";
const builtProvider = schemaProvider(previousSchema);
if (process.env.NODE_ENV === "production" && !hasFlag("--generate") && builtProvider && builtProvider !== provider) {
  console.error(`\nThis build has a ${builtProvider} database client, but DATABASE_URL points to ${provider}. Rebuild the image with DATABASE_BUILD_URL set to a ${provider} URL.\n`);
  process.exit(1);
}
const markerFile = "dados/.schema-signature";
const lastSignature = existsSync(markerFile) ? readFileSync(markerFile, "utf8") : "";
const signature = `${provider}|${url}|${schema.length}|${hash(schema)}|${hash(STORED_JSON_SIGNATURE)}`;
const clientExists = existsSync("src/generated/prisma/client.ts");

if (schema !== previousSchema) writeFileSync("prisma/schema.prisma", schema);

const run = (command) => execSync(command, { stdio: "inherit", env: process.env });

if (hasFlag("--generate")) {
  if (schema !== previousSchema || !clientExists) run("npx prisma generate");
  process.exit(0);
}
if (hasFlag("--if-needed") && lastSignature === signature && clientExists) process.exit(0);

console.log(`\n▸ Database: ${provider === "sqlite" ? `local SQLite (${url.replace(/^file:\.\//, "").replace(/^file:/, "")})` : "Postgres"}`);
if (!hasFlag("--no-generate")) run("npx prisma generate");
run("npx prisma db push");
const rewritten = await migrateStoredJson({ url });
if (rewritten > 0) console.log(`Renamed the keys of ${rewritten} stored JSON value(s) to English.`);
mkdirSync("dados", { recursive: true });
writeFileSync(markerFile, signature);

function hash(text) {
  let value = 0;
  for (let i = 0; i < text.length; i++) value = (Math.imul(31, value) + text.charCodeAt(i)) | 0;
  return (value >>> 0).toString(36);
}
