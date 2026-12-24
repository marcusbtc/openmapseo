#!/usr/bin/env node
import { spawnSync } from "node:child_process";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import path from "node:path";

import { buildMessages } from "./messages.mjs";

const root = path.resolve(import.meta.dirname, "..");
buildMessages(root);
const requested = process.argv.slice(2);
const scratch = mkdtempSync(path.join(tmpdir(), "openmapseo-test-"));
const env = { ...process.env, TMPDIR: scratch, TMP: scratch, TEMP: scratch };

function run(command, args) {
  return spawnSync(command, args, { cwd: root, env, stdio: "inherit", shell: process.platform === "win32" }).status ?? 1;
}

const suites = requested.length
  ? [["npx", ["tsx", "--test", ...requested]]]
  : [
      ["npx", ["tsx", "--test", "src/**/*.test.ts", "src/**/*.test.tsx"]],
      ["npm", ["test", "--prefix", "extension"]],
    ];

let status = 0;
try {
  for (const [command, args] of suites) {
    status = run(command, args);
    if (status !== 0) break;
  }
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
process.exitCode = status;
