#!/usr/bin/env node
import { spawn } from "node:child_process";
import { connect } from "node:net";
import { setTimeout as wait } from "node:timers/promises";

import nextEnv from "@next/env";

const USAGE = `Usage: node scripts/start.mjs [--dev] [next options]

Starts the public site (Astro, site/dist/server/entry.mjs) on 127.0.0.1:$SITE_PORT, waits until it
listens, then runs "next start", or "next dev" with --dev, with the options given. Next forwards the public pages to the site.
When the site exits, only the site is started again and the app keeps running. When Next exits, or
the site never listens on the first start, everything is stopped and this script exits with that
code, so the container restarts both.

  SITE_PORT   internal port of the site (default 4321), never published`;

const SITE_ENTRY = "site/dist/server/entry.mjs";
const NEXT_BIN = "node_modules/next/dist/bin/next";
const DEFAULT_SITE_PORT = "4321";
const LISTEN_TIMEOUT_MS = 30_000;
const FIRST_RESTART_MS = 100;
const LAST_RESTART_MS = 10_000;
const STABLE_AFTER_MS = 30_000;

if (process.argv.includes("--help")) {
  console.log(USAGE);
  process.exit(0);
}

const DEV_FLAG = "--dev";
const dev = process.argv.includes(DEV_FLAG);
const nextArgs = [dev ? "dev" : "start", ...process.argv.slice(2).filter((option) => option !== DEV_FLAG)];

nextEnv.loadEnvConfig(process.cwd(), dev);
const env = { ...process.env, SITE_PORT: process.env.SITE_PORT?.trim() || DEFAULT_SITE_PORT };
const children = new Set();
let outcome = null;
let restartDelay = FIRST_RESTART_MS;
let nextStarted = false;

function stop(code, signal = "SIGTERM") {
  outcome ??= code;
  for (const child of children) child.kill(signal);
  if (children.size === 0) process.exit(outcome);
}

function run(name, args, childEnv, onExit) {
  const child = spawn(process.execPath, args, { env: childEnv, stdio: "inherit" });
  children.add(child);
  child.on("exit", (code, signal) => {
    children.delete(child);
    if (outcome !== null) return stop(code ?? 1);
    onExit(code, `[start] ${name} exited (${signal ?? code})`);
  });
}

function stopEverything(code, reason) {
  console.error(`${reason}, stopping`);
  stop(code ?? 1);
}

function runSite() {
  const startedAt = Date.now();
  run("site", [SITE_ENTRY], { ...env, HOST: "127.0.0.1", PORT: env.SITE_PORT }, (code, reason) => {
    if (!nextStarted) return stopEverything(code, reason);
    if (Date.now() - startedAt >= STABLE_AFTER_MS) restartDelay = FIRST_RESTART_MS;
    console.error(`${reason}, starting it again in ${restartDelay} ms`);
    setTimeout(() => {
      if (outcome === null) runSite();
    }, restartDelay);
    restartDelay = Math.min(restartDelay * 2, LAST_RESTART_MS);
  });
}

function runNext() {
  nextStarted = true;
  run("next", [NEXT_BIN, ...nextArgs], env, stopEverything);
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

runSite();
if (await listening(env.SITE_PORT)) runNext();
else if (outcome === null) {
  console.error(`[start] the site did not listen on 127.0.0.1:${env.SITE_PORT} within ${LISTEN_TIMEOUT_MS / 1000}s`);
  stop(1);
}
