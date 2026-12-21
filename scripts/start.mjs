#!/usr/bin/env node
import { spawn } from "node:child_process";
import { connect } from "node:net";
import { setTimeout as wait } from "node:timers/promises";

import nextEnv from "@next/env";

const USAGE = `Usage: node scripts/start.mjs [next start options]

Starts the public site (Astro, site/dist/server/entry.mjs) on 127.0.0.1:$SITE_PORT, waits until it
listens, then runs "next start" with the options given. Next forwards the public pages to the site.
When either process exits, the other is stopped and this script exits with the first exit code, so
the container restarts both.

  SITE_PORT   internal port of the site (default 4321), never published`;

const SITE_ENTRY = "site/dist/server/entry.mjs";
const NEXT_BIN = "node_modules/next/dist/bin/next";
const DEFAULT_SITE_PORT = "4321";
const LISTEN_TIMEOUT_MS = 30_000;

if (process.argv.includes("--help")) {
  console.log(USAGE);
  process.exit(0);
}

nextEnv.loadEnvConfig(process.cwd());
const env = { ...process.env, SITE_PORT: process.env.SITE_PORT?.trim() || DEFAULT_SITE_PORT };
const children = new Set();
let outcome = null;

function stop(code, signal = "SIGTERM") {
  outcome ??= code;
  for (const child of children) child.kill(signal);
  if (children.size === 0) process.exit(outcome);
}

function run(name, args, childEnv) {
  const child = spawn(process.execPath, args, { env: childEnv, stdio: "inherit" });
  children.add(child);
  child.on("exit", (code, signal) => {
    children.delete(child);
    if (outcome === null) console.error(`[start] ${name} exited (${signal ?? code}), stopping`);
    stop(code ?? 1);
  });
}

async function listening(port) {
  const deadline = Date.now() + LISTEN_TIMEOUT_MS;
  while (Date.now() < deadline && outcome === null) {
    const open = await new Promise((resolve) => {
      const socket = connect(Number(port), "127.0.0.1");
      socket.once("connect", () => {
        socket.destroy();
        resolve(true);
      });
      socket.once("error", () => resolve(false));
    });
    if (open) return true;
    await wait(100);
  }
  return false;
}

for (const signal of ["SIGINT", "SIGTERM"]) process.on(signal, () => stop(0, signal));

run("site", [SITE_ENTRY], { ...env, HOST: "127.0.0.1", PORT: env.SITE_PORT });
if (await listening(env.SITE_PORT)) run("next", [NEXT_BIN, "start", ...process.argv.slice(2)], env);
else if (outcome === null) {
  console.error(`[start] the site did not listen on 127.0.0.1:${env.SITE_PORT} within ${LISTEN_TIMEOUT_MS / 1000}s`);
  stop(1);
}
