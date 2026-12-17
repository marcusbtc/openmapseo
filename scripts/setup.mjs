#!/usr/bin/env node
import { execSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";

import { databaseUrl } from "../src/platform/db/database-url.mjs";

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
process.chdir(root);

const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = async (question, fallback = "") => ((await prompt.question(`${question}${fallback ? ` [${fallback}]` : ""}: `)).trim() || fallback);
const randomSecret = () => randomBytes(24).toString("base64url");
const run = (command) => execSync(command, { stdio: "inherit", cwd: root, env: process.env });

function readEnvFile(file) {
  const values = {};
  if (!existsSync(file)) return values;
  for (const line of readFileSync(file, "utf8").split(/\r?\n/)) {
    const match = line.match(/^\s*([A-Z0-9_]+)\s*=\s*"?(.*?)"?\s*$/);
    if (match) values[match[1]] = match[2];
  }
  return values;
}

function writeEnvFile(file, values, header = "") {
  const lines = Object.entries(values).map(([key, value]) => `${key}="${String(value).replace(/"/g, '\\"')}"`);
  writeFileSync(file, `${header}${lines.join("\n")}\n`);
}

console.log("\n   · setup\n");

const current = readEnvFile(".env");
const currentPostgres = current.DATABASE_URL?.startsWith("postgres") ? current.DATABASE_URL : "";

console.log("  Database:");
console.log("   1) Local file (SQLite). No configuration. Good for your computer or a VPS.");
console.log("   2) Postgres / Supabase. Required on Vercel.\n");
const choice = await ask("  Choose", currentPostgres ? "2" : "1");
let DATABASE_URL = databaseUrl({ env: {} });
if (choice === "2") {
  console.log("\n  Supabase: Project Settings → Database → Connection string → URI (port 5432, session pooler or direct).");
  DATABASE_URL = await ask("  DATABASE_URL", currentPostgres);
  if (!/^postgres(ql)?:\/\//.test(DATABASE_URL)) {
    console.error("\n  That does not look like a Postgres URL (postgresql://…). Run it again.\n");
    process.exit(1);
  }
}

const APP_URL = await ask("\n  Public address (where the app will live)", current.APP_URL || "http://localhost:3000");
const env = {
  DATABASE_URL,
  APP_SECRET: current.APP_SECRET || randomSecret(),
  APP_URL,
};
writeEnvFile(".env", env, "# Written by npm run setup. Do not commit this file.\n");
console.log("\n  ✓ .env written");
prompt.close();

process.env.DATABASE_URL = DATABASE_URL;
run("node scripts/db.mjs");

console.log(`
  All set.

    npm run dev      starts the app

  Open ${APP_URL} and create your account.
`);
