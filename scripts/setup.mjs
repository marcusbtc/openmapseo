#!/usr/bin/env node
import { execSync } from "node:child_process";
import { randomBytes } from "node:crypto";
import { statSync } from "node:fs";
import path from "node:path";
import readline from "node:readline/promises";

import { databaseUrl, providerOf } from "../src/platform/db/database-url.mjs";
import { envValues, lineNaming, readEnvFile, replaceEnvFile, withEnvValues } from "./env-file.mjs";

const HEADER = "# Written by npm run setup. Do not commit this file.\n";
const SECRET_FILE = "dados/.segredo";
const OTHER_ENV_FILES = [".env.local", ".env.production.local", ".env.production", ".env.development.local", ".env.development"];

const root = path.resolve(path.dirname(new URL(import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, "$1")), "..");
process.chdir(root);

const prompt = readline.createInterface({ input: process.stdin, output: process.stdout });
const ask = async (question, fallback = "") => ((await prompt.question(`${question}${fallback ? ` [${fallback}]` : ""}: `)).trim() || fallback);
const randomSecret = () => randomBytes(24).toString("base64url");
const run = (command) => execSync(command, { stdio: "inherit", cwd: root, env: process.env });

function secretOutsideEnv() {
  if (process.env.APP_SECRET?.trim()) return "the APP_SECRET of this terminal";
  const file = OTHER_ENV_FILES.find((name) => envValues(readEnvFile(name) ?? "").APP_SECRET?.trim());
  if (file) return `the APP_SECRET in ${file}`;
  return statSync(SECRET_FILE, { throwIfNoEntry: false }) ? `the secret in ${SECRET_FILE}` : null;
}

async function secretFor(text) {
  if (envValues(text ?? "").APP_SECRET?.trim()) return { note: "Your APP_SECRET is the same." };
  const outside = secretOutsideEnv();
  if (outside) return { note: `The app keeps ${outside}, so there is no new APP_SECRET.` };
  if (text !== null) {
    const line = lineNaming(text, "APP_SECRET");
    if (line) throw new Error(`Line ${line} of .env names APP_SECRET, but the app reads no secret from the file. Leave one line with the secret in use, as APP_SECRET="...", or delete every line that names it, and run the setup again. A new secret could lock the keys that are already saved.`);
    const answer = await ask("  .env has no APP_SECRET. Does this app already run in Docker or on another server? (y/n)", "n");
    console.log("");
    if (/^y/i.test(answer)) return { note: "APP_SECRET stays empty, so the app keeps the secret that it has there. To copy it to .env: docker compose exec sistema cat dados/.segredo" };
  }
  return { APP_SECRET: randomSecret(), note: "It has a new APP_SECRET, which opens the keys saved in the app. Keep a copy." };
}

async function askDatabase(current = "") {
  const provider = providerOf(current.trim());
  const suggested = current ? { sqlite: "1", postgresql: "2" }[provider] : "1";
  console.log("  Database:");
  console.log("   1) Local file (SQLite). No configuration. Good for your computer or a VPS.");
  console.log("   2) Postgres / Supabase. Required on Vercel.\n");
  let choice = "";
  while (choice !== "1" && choice !== "2") choice = await ask("  Choose", suggested);
  if (choice === "1") return provider === "sqlite" ? current : databaseUrl({ env: {} });
  console.log("\n  Supabase: Project Settings → Database → Connection string → URI (port 5432, session pooler or direct).");
  const url = await ask("  DATABASE_URL", provider === "postgresql" ? current : "");
  if (providerOf(url.trim()) !== "postgresql") throw new Error("That does not look like a Postgres URL (postgresql://…). Run it again.");
  return url;
}

async function writeSettings() {
  const text = readEnvFile(".env");
  const current = envValues(text ?? "");
  const { note, ...secret } = await secretFor(text);
  const DATABASE_URL = await askDatabase(current.DATABASE_URL);
  const APP_URL = await ask("\n  Public address (where the app will live)", current.APP_URL || "http://localhost:3000");
  const next = withEnvValues(text ?? HEADER, { DATABASE_URL, ...secret, APP_URL });
  if (readEnvFile(".env") !== text) throw new Error(".env changed while the setup was open. Run it again.");
  replaceEnvFile(".env", next);
  console.log(`\n  ✓ .env written. ${note}`);
  return { DATABASE_URL, APP_URL };
}

console.log("\n   · setup\n");
const { DATABASE_URL, APP_URL } = await writeSettings().catch((error) => {
  console.error(`\n  ${error.message}\n  Nothing was written.\n`);
  process.exit(1);
});
prompt.close();

process.env.DATABASE_URL = DATABASE_URL;
run("node scripts/db.mjs");

console.log(`
  All set.

    npm run dev      starts the app

  Open ${APP_URL} and create your account.
`);
